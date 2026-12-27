// TİHEK Kurul kararları: kayıtlı uyarlayıcı (`adaptorler/tihek.ts`) gerçek manifestle, sahte `fetch`le. Ucun formu ve yanıtın alanları 25 Aralık 2026'da kaydedilenlerinkidir; içerik, numaralar ve dosya
// adları uydurmadır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import "../../../src/kaynak/adaptorler/index";
import { tihekEki, tihekEkiKur, tihekMetni } from "../../../src/kaynak/adaptorler/tihek";
import { tihekKunyesiniSuz } from "../../../src/kaynak/tihek-karari";
import { listeBelgeAdaptoru } from "../../../src/kaynak/adaptorler/liste-belge";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { kurumMetni } from "../../../src/kurum-getir";
import { kurumKimligiCoz, listeAyari } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import type { AramaSonucu, Belge, Kunye } from "../../../src/tipler";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap, sahteAg } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const SAYFA = "https://www.tihek.gov.tr/kategori/pages/kararlar";
const UC = "https://www.tihek.gov.tr/dinamik/ajax_kararlar.php?lang=0";
const KARARLAR = "https://www.tihek.gov.tr/public/images/kararlar";

const oge = (yil: number, sayi: number, ek: Record<string, unknown> = {}) => ({
  id: sayi,
  baslik: `${yil}/${sayi} Sayılı Kurul Kararı`,
  aciklama: `Ayrımcılık iddiası ${sayi}.\r\n`, // büyük sayı gizlenir
  konu: "İhlal Yapıldığına",
  yil: String(yil),
  sayi,
  karar: `a${sayi}b.pdf`,
  seoUrl: `${yil}-${sayi}-Sayili-Kurul-Karari`,
  statu: 0,
  lang: 0,
  taslak: 0,
  uom: 0,
  ...ek,
});
const govde = (toplam: number, ogeler: unknown[]): string => JSON.stringify({ draw: 1, recordsTotal: toplam, recordsFiltered: toplam, data: ogeler });
const yanit = (toplam: number, ...ogeler: unknown[]): Response => html(govde(toplam, ogeler));
const ON = Array.from({ length: 10 }, (_, i) => oge(2026, 1200 - i));

const ara = (y: Response, g: Record<string, unknown> = {}) => {
  expect(govdeGecerliMi("tihek", "ara", g, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("tihek", y);
  return { sonuc: adaptorBul("tihek")!.islemler["ara"]!(istemci, g) as Promise<AramaSonucu>, form: () => Object.fromEntries(new URLSearchParams(new TextDecoder().decode(ag.istekler[0]!.govde!))), ag };
};
const hata = (s: Promise<unknown>): Promise<unknown> => s.then(() => "hata yok", (e: AdaptorHatasi) => [e.sebep, e.ayrinti]);

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("tihek_listesi", () => {
  test("satır: numara başlıktan, tarih yok; karar türü ve özet daire alanında", async () => {
    const { sonuc, ag, form } = ara(yanit(5105, ...ON));
    const s = await sonuc;
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["POST", UC]]);
    // Sayfanın betiğinin gönderdiği form, eksiksiz.
    const sutun = (no: number, veri: string) => ({ [`columns[${no}][data]`]: veri, [`columns[${no}][name]`]: "", [`columns[${no}][searchable]`]: "true", [`columns[${no}][orderable]`]: "false", [`columns[${no}][search][value]`]: "", [`columns[${no}][search][regex]`]: "false" });
    expect(form()).toEqual({ draw: "1", ...sutun(0, ""), ...sutun(1, "karar"), start: "0", length: "10", "search[value]": "", "search[regex]": "false", kelime: "", yil1: "", yil2: "", konu: "" });
    expect(s.ogeler[0]).toEqual({
      ...s.ogeler[0],
      tip: "karar",
      kaynak: "tihek",
      kimlik: "tihek:2026-1200",
      tur: "TIHEK_KARARI",
      mahkeme: "Türkiye İnsan Hakları ve Eşitlik Kurumu",
      daire: "İhlal Yapıldığına: Ayrımcılık iddiası […].",
      esas_no: "",
      karar_no: "2026/1200",
      karar_tarihi: null,
      resmi_link: `${KARARLAR}/a1200b.pdf`,
      tr_uri: "tr://kurul/tihek/2026-1200",
    });
    expect([s.ogeler.length, s.toplam, s.uyarilar]).toEqual([10, 5105, []]);
  });

  test("özetin HTML'i çözülür, kişisel numarası maskelenir, uzunu kısalır; özeti ya da türü olmayan satır düşmez", async () => {
    const s = await ara(
      yanit(
        5,
        oge(2026, 5, { aciklama: "<p>K&ouml;t&uuml; muamele &amp; ayr&#305;mc&#305;l&#305;k iddias&#305;</p>", konu: "&#304;hlal Yap&#305;ld&#305;ğına" }),
        oge(2026, 4, { aciklama: "Başvuru, ornek@ornek.test" }),
        oge(2026, 3, { aciklama: "başvuru ".repeat(200) }),
        oge(2026, 2, { aciklama: null }),
        oge(2026, 1, { konu: "" }),
      ),
    ).sonuc;
    const daireler = (s.ogeler as Kunye[]).map((k) => k.daire!);
    expect([daireler[0], daireler[1], daireler[3], daireler[4]]).toEqual(["İhlal Yapıldığına: Kötü muamele & ayrımcılık iddiası", "İhlal Yapıldığına: Başvuru, […]", "İhlal Yapıldığına", "Ayrımcılık iddiası 1."]);
    expect(daireler[2]!.length).toBeLessThanOrEqual(400);
    expect(s.uyarilar).toEqual([]);
  });

  // Kurum kapattığı adın yerine «…» yazar: kısaltma onunla karışmasın.
  test("kısaltılan özet bunu söyler, sözcüğün ortasından kesilmez; sığan özet ve kurumun kendi imi olduğu gibi kalır", async () => {
    const sigan = `${"başvuru ".repeat(40)}… tarafından`;
    const s = await ara(yanit(2, oge(2026, 3, { aciklama: "başvuru ".repeat(200) }), oge(2026, 2, { aciklama: sigan }))).sonuc;
    const [uzun, kisa] = (s.ogeler as Kunye[]).map((k) => k.daire!);
    expect(uzun).toMatch(/^İhlal Yapıldığına: (?:başvuru )+\[kısaltıldı\]$/);
    expect(uzun!.length).toBeGreaterThan(380);
    expect(kisa).toBe(`İhlal Yapıldığına: ${sigan}`);
    expect(listeAyari("tihek", manifestler)!.sabit_not).toMatch(/«…».*«\[kısaltıldı\]»/);
  });

  // Kurum adı «…» ile kapatmayı unutabilir: özet kararın metniyle aynı kapalı sözlükten geçer. Karar türü geçmez, sözlük «İhlal» sözünü de gizlerdi.
  test("özette kalan kişi ve kuruluş adı gizlenir, kurumun kapattığı yer ve konu kalır", async () => {
    const ozet = "Örnekad UYDURMASOY tarafından … hakkında yapılan, Uydurmaca Örnek A.Ş. işyerinde engellilik temelinde ayrımcılık iddiasına ilişkin başvuru.";
    const [k] = (await ara(yanit(1, oge(2026, 5, { aciklama: ozet }))).sonuc).ogeler as Kunye[];
    expect(k!.daire).toBe("İhlal Yapıldığına: […] tarafından … hakkında yapılan, […] işyerinde engellilik temelinde ayrımcılık iddiasına ilişkin başvuru.");
    // Süzgeçten önce saklanmış künye okunurken süzülür; süzülmüşü ve yalnız türü taşıyanı değişmez.
    expect(tihekKunyesiniSuz(`İhlal Yapıldığına: ${ozet}`)).toBe(k!.daire);
    const uzun = `İhlal Yapıldığına: […] ${"başvuru ".repeat(40)}[kısaltıldı]`;
    for (const ayni of [k!.daire!, uzun, "İhlal Yapıldığına", "2026/5 Sayılı Kurul Kararı"]) expect(tihekKunyesiniSuz(ayni)).toBe(ayni);
    expect(tihekKunyesiniSuz(ozet)).not.toMatch(/Örnekad|UYDURMASOY|Uydurmaca/);
    expect(tihekKunyesiniSuz("İhlal Yapıldığına: Başvuru, [EPOSTA]")).toBe("İhlal Yapıldığına: Başvuru, […]");
  });

  // Yalnız kurumun yazdığı türler açık kalır: kısa ya da iki noktalı olması bir sözü tür yapmaz.
  test("karar türü sanılan ad da gizlenir; bilinen türler olduğu gibi kalır", async () => {
    const AD = "Örnekad Uydurmasoy'un başvurusu";
    for (const daire of [AD, `${AD}: ayrımcılık iddiası`, `İhlal Yapıldığına ${AD}`, `İncelenemezlik: ${AD}`, `2026/5 Sayılı Kurul Kararı: ${AD}`, "Örnekad Uydurmasoy: İhlal Yapıldığına"]) {
      const suzulen = tihekKunyesiniSuz(daire);
      expect(suzulen).not.toMatch(/Örnekad|Uydurmasoy/);
      expect(tihekKunyesiniSuz(suzulen), daire).toBe(suzulen);
    }
    for (const tur of ["İhlal Yapıldığına", "İhlal Yapılmadığına", "İncelenemezlik", "Karar Verilmesine Yer Olmadığına"]) {
      for (const daire of [tur, `${tur}: Ayrımcılık iddiası`]) expect(tihekKunyesiniSuz(daire)).toBe(daire);
    }
    const [k] = (await ara(yanit(1, oge(2026, 5, { konu: AD, aciklama: "Ayrımcılık iddiası" }))).sonuc).ogeler as Kunye[];
    expect(k!.daire).toBe(tihekKunyesiniSuz(`${AD}: Ayrımcılık iddiası`));
    expect(k!.daire).not.toMatch(/Örnekad|Uydurmasoy/);
  });

  // Özette ad çıkarsa kapatan tek satır `tihek.ts: OZET_VERILIR`dir (izin belgesi §6).
  test("özet kapatılınca yalnız karar türü verilir; yayımlanan değer: açık", async () => {
    const oku = async (ek: typeof tihekEki): Promise<unknown[]> => {
      const { istemci } = istemciYap("tihek", yanit(2, oge(2026, 2), oge(2026, 1, { konu: "" })));
      return ((await listeBelgeAdaptoru("tihek", listeAyari("tihek", manifestler)!, ek).islemler["ara"]!(istemci, {})) as AramaSonucu).ogeler.map((o) => (o as Kunye).daire);
    };
    expect(await oku(tihekEkiKur(false))).toEqual(["İhlal Yapıldığına", "2026/1 Sayılı Kurul Kararı"]);
    expect(await oku(tihekEki)).toEqual(["İhlal Yapıldığına: Ayrımcılık iddiası 2.", "Ayrımcılık iddiası 1."]);
  });

  test("numara: başlıkta yoksa yıl ve sayı alanından; ikisi de yoksa satır verilmez, söylenir", async () => {
    const s = await ara(yanit(4, oge(2026, 7, { baslik: "2026 / 07 sayılı karar" }), oge(2026, 6, { baslik: "Kurul Kararı" }), oge(2026, 5, { baslik: "Kurul Kararı", sayi: null }), oge(2026, 4, { karar: "" }))).sonuc;
    expect((s.ogeler as Kunye[]).map((k) => k.karar_no)).toEqual(["2026/7", "2026/6"]);
    expect(s.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });
});

test("kaynak açılınca kanarya künye verir", async () => {
  const acik = { kaynaklar: { tihek: { ...manifestler.kaynaklar["tihek"], durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } } } } as unknown as CagirManifestleri;
  const degerlendir = async (y: Response) => {
    const { fetchFn } = sahteAg(y);
    const { sonuc } = await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, "tihek", "kanarya", {}, { fetchFn, manifestler: acik, gunluk: () => undefined });
    return kanaryaSonucuNedenli("tihek", manifestler.kaynaklar["tihek"]!.kanarya.beklenen_en_az, sonuc, 0, kanaryaBeklenenAlanlar("tihek", {})).neden;
  };
  expect(await degerlendir(yanit(5105, ...ON))).toBeNull();
  expect(await degerlendir(yanit(9, ...ON.slice(1)))).not.toBeNull();
  expect(await degerlendir(yanit(5105, ...ON.map((o) => ({ ...o, konu: "", aciklama: "", baslik: "" }))))).not.toBeNull(); // adı değişen alan
});

describe("arama formu", () => {
  test.each<[Record<string, unknown>, Record<string, string>]>([
    [{ metin: "örnek söz" }, { kelime: "örnek söz" }],
    [{ metin: "örnek", sayfa: 3 }, { kelime: "örnek", start: "20" }],
    [{ sayfa: 2 }, { start: "10" }],
    [{ sayi: "2026/1200" }, { kelime: "2026/1200" }],
    [{ metin: "örnek", tarih_bas: "2022-01-01", tarih_bit: "2024-12-31" }, { kelime: "örnek", yil1: "2022", yil2: "2024" }],
    // Tek ucu verilen aralığın öbür ucu boş gönderilmez: sitenin yarım aralığı nasıl okuduğu bilinmiyor.
    [{ tarih_bas: "2022-05-01" }, { yil1: "2022", yil2: "2100" }],
    [{ tarih_bit: "2024-05-01" }, { yil1: "1900", yil2: "2024" }],
    [{ tarih_bas: "1900-01-01", tarih_bit: "2100-12-31" }, { yil1: "1900", yil2: "2100" }],
  ])("%j", async (g, dolu) => {
    const { sonuc, form } = ara(yanit(37, ...ON), g);
    await sonuc;
    expect(form()).toMatchObject({ kelime: "", yil1: "", yil2: "", konu: "", start: "0", length: "10", ...dolu });
  });

  test("başlık alanı yoktur: istek atılmaz", async () => {
    const { sonuc, ag } = ara(yanit(1, ...ON), { baslik: "örnek" });
    expect(await hata(sonuc)).toEqual(["ayristirma", "aramasiz_kaynak"]);
    expect(ag.cagri).toBe(0);
  });
});

// Formun alanının adı değişirse uç süzülmemiş listeyi döndürür: süzgeç dönen kararlarda denetlenir.
describe("tihek_suzgeci_denetlenir", () => {
  const suzmez = () => aracDuzeni("tihek", () => yanit(5105, ...ON));

  test("yıl: başka yılın kararı geldiyse «uygulandı» denmez", async () => {
    const z = await suzmez().ara({ tarih_baslangic: "2015-01-01", tarih_bitis: "2015-12-31" });
    expect([z.sonuclar.length, z.agent_action_hint, z.uyari]).toEqual([10, "proceed_with_caveat", ["filtre_yok_sayildi"]]);
    expect(notlar(z)).toContain("tihek: site yıl süzgecini uygulamamış olabilir (istenen 2015): başka yılın kararı 10/10");
    expect(notlar(z)).not.toContain("uygulandı");
    // Tek satır bile uymuyorsa söylenir; yıl alanı yazmıyorsa karar numarasından okunur.
    const biri = await aracDuzeni("tihek", () => yanit(2, oge(2026, 2, { yil: null }), oge(2025, 1, { yil: null }))).ara({ tarih_baslangic: "2026-01-01" });
    expect(notlar(biri)).toContain("(istenen 2026 ve sonrası): başka yılın kararı 1/2");
  });

  test("söz: özetinde geçmeyen karar geldiyse söylenir", async () => {
    const z = await suzmez().ara({ sorgu: "zzqq kelimesi" });
    expect([z.sonuclar.length, z.agent_action_hint, z.uyari]).toEqual([10, "proceed_with_caveat", ["filtre_yok_sayildi"]]);
    expect(notlar(z)).toContain("tihek: özetinde «zzqq kelimesi» geçmeyen karar 10/10: site aramayı uygulamamış ya da sözü karar metninde bulmuş olabilir");
    const ikisi = await suzmez().ara({ sorgu: "zzqq", tarih_bitis: "2015-12-31" });
    expect(notlar(ikisi)).toMatch(/«zzqq» geçmeyen karar 10\/10[^]*başka yılın kararı 10\/10|başka yılın kararı 10\/10[^]*«zzqq» geçmeyen karar 10\/10/);
  });

  test("uyan yanıtta uyarı yok: yazım farkı, kısaltılan özet ve başlıktaki söz sayılmaz", async () => {
    const ozet = `${"örnek ".repeat(150)} IŞIKLI İŞYERİ kararı.`;
    for (const sorgu of ["ışıklı işyeri", "isikli  ISYERI", "«işyeri»", "ihlal yapıldığına", "kurul kararı"]) {
      const z = await aracDuzeni("tihek", () => yanit(1, oge(2026, 5, { aciklama: ozet }))).ara({ sorgu, tarih_baslangic: "2026-01-01", tarih_bitis: "2026-12-31" });
      expect([z.uyari, z.agent_action_hint], sorgu).toEqual([[], "auto_proceed"]);
      expect(notlar(z), sorgu).toContain("yıl olarak uygulandı (2026)");
    }
  });

  test("numara aramasında ve karar getirmede iç bilgi yanıta çıkmaz", async () => {
    const d = aracDuzeni("tihek", () => yanit(2, oge(2026, 95, { baslik: "Kurul Kararı" }), oge(2026, 9)));
    for (const z of [await d.ara({ sorgu: "2026/95" }), await d.getir("2026/95"), await d.getir("2026/7")]) expect(JSON.stringify(z)).not.toContain("suzgec_uymuyor");
    expect(kimlikler(await d.ara({ sorgu: "2026/95" }))).toEqual(["tihek:2026-95"]);
  });

  test("hiç karar gelmediyse süzgecin uygulandığı söylenmez", async () => {
    const z = await aracDuzeni("tihek", () => yanit(0)).ara({ tarih_baslangic: "2015-01-01", tarih_bitis: "2015-12-31" });
    expect(notlar(z)).toContain("tihek: tarih süzgeci siteye yıl olarak gönderildi (2015)");
    expect(notlar(z)).not.toContain("uygulandı");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });
});

describe("tihek_bos_yanit_karar_yok_demez", () => {
  test("uyarlayıcı: boş liste hata, boş arama kuşkulu", async () => {
    expect(await hata(ara(yanit(0)).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
    for (const g of [{ metin: "örnek" }, { sayi: "2026/5" }]) expect(await ara(yanit(0), g).sonuc).toMatchObject({ ogeler: [], toplam: 0, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(await hata(ara(yanit(5105), { sayfa: 512 }).sonuc)).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
  });

  test.each([["HTML", "<!DOCTYPE html><html><body>Bakım</body></html>"], ["yarım JSON", '{"draw":1,"data":['], ["data yok", '{"draw":1,"recordsTotal":3}'], ["dizi", "[]"], ["null", "null"], ["boş", ""]])("çözülemeyen yanıt: %s", async (_ad, y) => {
    for (const g of [{}, { metin: "örnek" }]) expect(await hata(ara(html(y), g).sonuc)).toEqual(["ayristirma_kaymasi", "liste_okunamadi"]);
  });

  test("araç: konu ve numara aramasında yokluk söylenmez, resmî sayfa yazar", async () => {
    const d = aracDuzeni("tihek", () => yanit(0));
    const konu = await d.ara({ sorgu: "örnek söz" });
    expect(konu).toMatchObject({ sonuclar: [], agent_action_hint: "proceed_with_caveat" });
    expect(notlar(konu)).toContain("bu, böyle bir karar olmadığını göstermez");
    for (const z of [await d.ara({ sorgu: "2026/5" }), await d.getir("tihek:2026-5")]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
      expect(notlar(z)).toContain(`bu, kararın olmadığını göstermez. Resmî arama: ${SAYFA}`);
    }
  });
});

describe("araç", () => {
  const site = (i: { govde: Uint8Array | null }): Response => {
    const f = new URLSearchParams(new TextDecoder().decode(i.govde!));
    const uyan = Array.from({ length: 25 }, (_, n) => oge(2026 - Math.floor(n / 10), 100 - n)).filter(
      (o) => `${o.baslik} ${o.aciklama}`.includes(f.get("kelime")!) && (f.get("yil1") === "" || (o.yil >= f.get("yil1")! && o.yil <= f.get("yil2")!)),
    );
    const bas = Number(f.get("start"));
    return yanit(uyan.length, ...uyan.slice(bas, bas + Number(f.get("length"))));
  };

  test("konu araması sayfalanır; neyin arandığı yazar", async () => {
    const d = aracDuzeni("tihek", site);
    const [ilk, son] = [await d.ara({ sorgu: "Ayrımcılık iddiası" }), await d.ara({ sorgu: "Ayrımcılık iddiası", sayfa: 3 })];
    expect([ilk.toplam, kimlikler(ilk).length, kimlikler(son)]).toEqual([25, 10, [80, 79, 78, 77, 76].map((n) => `tihek:2024-${n}`)]);
    expect(notlar(ilk)).toContain("tihek: sitenin aramasında arandı; karar metinlerine bakılıp bakılmadığı bilinmiyor");
    expect(notlar(ilk)).toContain("listede karar tarihi yazmaz");
    expect(d.istekler().map((i) => i.form!["start"])).toEqual(["0", "20"]);
  });

  test("sonraki sayfa söylenir, son sayfada söylenmez", async () => {
    const d = aracDuzeni("tihek", site);
    expect(notlar(await d.ara({ sorgu: "Ayrımcılık iddiası" }))).toContain("tihek: toplam 25 karar; sonrası için sayfa: 2");
    expect(notlar(await d.ara({ sayfa: 2 }))).toContain("tihek: toplam 25 karar; sonrası için sayfa: 3");
    for (const z of [await d.ara({ sorgu: "Ayrımcılık iddiası", sayfa: 3 }), await d.ara({ sorgu: "iddiası 95" })]) expect(notlar(z)).not.toContain("sonrası için");
  });

  test("tarih süzgeci yıl olarak uygulanır ve bu yazar", async () => {
    const d = aracDuzeni("tihek", site);
    const z = await d.ara({ tarih_baslangic: "2025-03-01", tarih_bitis: "2025-06-30" });
    expect(kimlikler(z)).toEqual(Array.from({ length: 10 }, (_, n) => `tihek:2025-${90 - n}`));
    expect(notlar(z)).toContain("tihek: tarih süzgeci yıl olarak uygulandı (2025); listede gün yazmaz, aralığın dışında kalan karar da gelebilir");
    expect(z.uyari).not.toContain("filtre_yok_sayildi");
    expect(notlar(await d.ara({ sorgu: "iddiası", tarih_baslangic: "2025-01-01" }))).toContain("uygulandı (2025 ve sonrası)");
    expect(notlar(await d.ara({ sorgu: "iddiası", tarih_bitis: "2025-01-01" }))).toContain("uygulandı (2025 ve öncesi)");
    expect(notlar(await d.ara({ sorgu: "iddiası", tarih_baslangic: "2024-01-01", tarih_bitis: "2025-01-01" }))).toContain("uygulandı (2024–2025)");
  });

  test("numarayla: yalnız o karar; başka numara döndüyse «yok» denmez", async () => {
    const d = aracDuzeni("tihek", site);
    for (const sorgu of ["2026/95", "2026-95", "2026/95 sayılı Kurul Kararı", "TİHEK 2026/95 sayılı karar"]) expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual(["tihek:2026-95"]);
    const z = await aracDuzeni("tihek", () => yanit(1, oge(2026, 95))).getir("2026/9");
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  });
});

describe("tihek_ad_denetimi", () => {
  const ayari = (metin: "yok" | "tam") => ({ ...listeAyari("tihek", manifestler)!, metin });
  const getir = (metin: "yok" | "tam", y: Response, sayi?: string) => {
    const { istemci, ag } = istemciYap("tihek", y);
    return { sonuc: listeBelgeAdaptoru("tihek", ayari(metin), tihekEki).islemler["getir"]!(istemci, { adres: `${KARARLAR}/a594b.pdf`, ...(sayi === undefined ? {} : { sayi }) }) as Promise<Belge>, ag };
  };

  // Bir açık ad görülürse "yok" yapılır (izin belgesi §6).
  test("yayımlanan değer: metin kapalı sözlükten verilir", () => expect(listeAyari("tihek", manifestler)!.metin).toBe("tam"));

  test("metin kapalı: künye ve bağlantı verilir, belge hiç istenmez", async () => {
    const { sonuc, ag } = getir("yok", html("istenmemeli"), "2025/594");
    expect(await hata(sonuc)).toEqual(["ayristirma", "metin_verilmiyor"]);
    expect(ag.cagri).toBe(0);

    const d = aracDuzeni("tihek", () => yanit(1, oge(2026, 5)), { metin: "yok" });
    const z = await d.getir("2026/5");
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "tihek:2026-5", resmi_link: `${KARARLAR}/a5b.pdf` }] });
    expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
    expect(d.istekler().map((i) => i.url)).toEqual([UC]);
  });

  const kunye = (no: string): string[] => ["T.C.", "KURUL KARARI", "Başvuru Numarası : 2025/81", "Toplantı Tarihi/Sayısı : 04.09.2025/247", `Karar Numarası : ${no}`, "Başvuran : A.B.C."];
  const pdf = (...satirlar: string[]): Response => bayt(pdfKur([{ metin: satirlar.map((s, i): [number, number, string] => [50, 780 - i * 14, s]) }]));
  /** Kısa ama bütün bölümleri olan karar. */
  const karar = (no: string, son = "04.09.2025 tarihinde OY BİRLİĞİYLE karar verildi."): string[] => [
    ...kunye(no),
    "I. BAŞVURU KONUSU", "1. Başvuru, Uydurmaad Örneksoy hakkındaki işleme ilişkindir.",
    "II. DEĞERLENDİRME VE GEREKÇE", "2. Başvuruda ayrımcılık yasağı incelenmiştir, ornek@ornek.test",
    "III. KARAR", "1. Başvurunun REDDİNE,", son, "Kurgu BAŞKANOĞLU", "Kurul Başkanı",
  ];
  const acik = (y: Response, sayi?: string): Promise<Belge> => getir("tam", y, sayi).sonuc;

  test("açık hâli: yalnız bölümler, kapalı sözlükten geçmiş; künye, ad ve imza yok", async () => {
    const b = await acik(pdf(...karar("2025/594")), "2025/594");
    expect(b.metin).toBe(
      ["Karar tarihi: 04.09.2025", "## Başvurunun konusu\n1. Başvuru, […] hakkındaki işleme ilişkindir.", "## Değerlendirme ve gerekçe\n2. Başvuruda ayrımcılık yasağı incelenmiştir, […]", "## Karar\n1. Başvurunun REDDİNE,\n04.09.2025 tarihinde OY BİRLİĞİYLE karar verildi."].join("\n\n"),
    );
    expect([b.kunye, b.ham_b64]).toEqual([null, null]);
    expect((await acik(pdf(...karar("2025/0594")))).metin).toContain("incelenmiştir"); // numara sorulmadıysa yalnız karar olduğuna bakılır
  });

  test("açık hâli: karar tarihi yanıtın künyesine metinden yazılır, listeden gelen künyede boş kalır; okunamıyorsa boştur", async () => {
    const hedef = kurumKimligiCoz("tihek", "2025/594")!;
    const { istemci } = istemciYap("tihek", yanit(1, oge(2025, 594)));
    const [satir] = ((await adaptorBul("tihek")!.islemler["ara"]!(istemci, { sorgu: "2025/594" })) as AramaSonucu).ogeler as Kunye[];
    const sonuc = async (son?: string, satirlar = karar("2025/594", son)) => {
      const belge = await acik(pdf(...satirlar), "2025/594");
      const s = await kurumMetni(hedef, ayari("tam"), { sor: async () => ({ tamam: true, islem: "getir", veri: belge }), canliSor: async () => Promise.reject(new Error("beklenmeyen istek")), kunyeBul: async () => satir! });
      if (s.tur !== "metin") throw new Error(s.tur);
      return s.kunye;
    };
    expect(await sonuc()).toEqual({ ...satir, karar_tarihi: "2025-09-04" });
    const [konusuz, baslik] = [karar("2025/594"), "I. BAŞVURU KONUSU"];
    expect(tihekMetni(konusuz.filter((s) => s !== baslik).join("\n"), { sayi: null })).toMatch(/^Başvurunun konusu ayrılamadı, verilmedi\.\n\nKarar tarihi: 04\.09\.2025\n/);
    expect(await sonuc(undefined, konusuz.filter((s) => s !== baslik))).toEqual({ ...satir, karar_tarihi: "2025-09-04" });
    expect(satir).toMatchObject({ kimlik: "tihek:2025-594", karar_tarihi: null });
    expect(await sonuc("OY BİRLİĞİYLE karar verildi.")).toEqual(satir);
  });

  test("açık hâli: künye tablosunun değerleri etiketlerden sonra okunmuşsa karar numarası sırasından bulunur; sıra tutmuyorsa metin verilmez", () => {
    const govdesi = karar("2025/594").slice(6);
    const metin = (...bas: string[]): string => ["T.C.", "KURUL KARARI", ...bas, ...govdesi].join("\n");
    const ETIKETLER = ["Başvuru Numarası", "Toplantı Tarihi/Sayısı", "Karar Numarası", "Başvuran", "Başvuran Vekili", "Adres", "Muhatap Kurum/Kişi", "Muhatap Adres"];
    const oku = (sayi: string | null, ...bas: string[]): string => {
      try {
        return tihekMetni(metin(...bas), { sayi }).includes("## Karar") ? "metin" : "bölümsüz";
      } catch (e) {
        return (e as AdaptorHatasi).ayrinti ?? "";
      }
    };
    const hepsiAyri = [...ETIKETLER, ":2025/81", ":04.9.2025/247", ":2025/594", ":U.Ö.", ":-", ":-", ":-", ":-"];
    const yalnizSonrasi = ["Başvuru Numarası : 2025/81", "Toplantı Tarihi/Sayısı : 4.9.2025/247", "Karar Numarası :", ...ETIKETLER.slice(3).map((x) => `${x} :`), "2025/594", "U.Ö.", "--", "--", "--"];
    for (const bas of [hepsiAyri, yalnizSonrasi]) {
      expect([oku("2025/594", ...bas), oku(null, ...bas)]).toEqual(["metin", "metin"]);
      expect(oku("2025/81", ...bas)).toBe("kimlik_uyusmazligi"); // başvuru numarası karar numarası sanılmaz
    }
    expect(oku("2025/81", ...ETIKETLER.slice(0, 3), "2025/81", "4.9.2025/247", "2025/594")).toBe("kimlik_uyusmazligi");
    // Büyük harfli, araya bilinmeyen etiket girmiş ya da değeri fazla olan tablo: numara ya doğru bulunur ya hiç bulunmaz.
    const buyuk = ["BAŞVURU NUMARASI", "TOPLANTI TARİHİ/SAYISI", "KARAR NUMARASI", "2025/81", "04.9.2025/247", "2025/594"];
    expect([oku("2025/594", ...buyuk), oku("2025/81", ...buyuk)]).toEqual(["metin", "kimlik_uyusmazligi"]);
    for (const bas of [["Başvuru Numarası", "Dosya Numarası", "Karar Numarası", "2025/81", "2025/7", "2025/594"], ["Başvuru Numarası", "Karar Numarası", "2025/81", "2025/82", "2025/594"]]) for (const no of ["2025/81", "2025/82", "2025/7"]) expect(oku(no, ...bas), no).toBe("kimlik_dogrulanamadi");
    expect(oku("2025/594", ...ETIKETLER, ":2025/81", ":U.Ö.", ":2025/594")).toBe("kimlik_dogrulanamadi"); // öndeki değer gün değil: sıra kaymış
    expect(oku("2025/594", ...ETIKETLER, ":2025/81", ":04.9.2025/247", ":-", ":2025/594")).toBe("kimlik_dogrulanamadi");
  });

  test("araçta: süzülmüş metin, belgeden okunan tarih ve açıklaması gelir; bölümleri tanınmayan kararda neden yazar", async () => {
    const d = aracDuzeni("tihek", (i) => (i.url === UC ? yanit(1, oge(2025, 594)) : pdf(...karar("2025/594"))));
    const z = await d.getir("2025/594");
    expect(z.belgeler[0]!.metin).toContain("## Karar\n1. Başvurunun REDDİNE,");
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: "tihek:2025-594", karar_tarihi: "2025-09-04" });
    expect(notlar(z)).toContain("[…] gizlenen sözdür");
    expect((await d.ara({ sorgu: "2025/594" })).sonuclar[0]).toMatchObject({ kimlik: "tihek:2025-594", karar_tarihi: null });
    const kapali = await aracDuzeni("tihek", (i) => (i.url === UC ? yanit(1, oge(2025, 594)) : pdf(...kunye("2025/594"), "Örnek gerekçe"))).getir("2025/594");
    expect(kapali.belgeler).toEqual([]);
    expect(notlar(kapali)).toContain("tihek: metin alındı, bölümleri ayrılamadığı için verilmedi; kararı resmî bağlantıdan açın");
  });

  test("açık hâli: bölümleri tanınmayan ve kopyalanmasını yasaklayan karar metinsiz kalır, nedeni ayrıdır", async () => {
    expect(await hata(acik(pdf(...kunye("2025/594"), "Örnek gerekçe"), "2025/594"))).toEqual(["ayristirma_kaymasi", "bolumler_okunamadi"]);
    expect(await hata(acik(pdf(...karar("2025/594"), "Bu belgenin izinsiz kopyalanması ve dağıtılması hukuki sorumluluk gerektirir."), "2025/594"))).toEqual(["pdf_donusturulemedi", "kopya_yasagi"]);
  });

  test("açık hâli: başka karar ve numarası okunamayan belge verilmez", async () => {
    expect(await hata(acik(pdf(...karar("2025/595")), "2025/594"))).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    expect(await hata(acik(pdf("Örnek duyuru", "2025/594 sayılı karar"), "2025/594"))).toEqual(["ayristirma_kaymasi", "kimlik_dogrulanamadi"]);
    // Başvuru ya da toplantı numarası karar numarası sanılmaz; ileride anılan karar da belgenin kendisi değildir.
    for (const bas of [["Başvuru Numarası : 2025/594", "Karar Numarası :"], ["Örnek yazı"]]) expect(() => tihekMetni([...bas, "x".repeat(2000), "Karar Numarası : 2025/594"].join("\n"), { sayi: "2025/594" }), bas[0]).toThrow(AdaptorHatasi);
  });
});

