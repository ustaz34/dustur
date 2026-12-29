// Sayıştay daire kararları uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Sayfanın formu ve yanıtın alanları 29 Aralık 2026'da kaydedilen yanıtınkidir; numara, ad, söz ve jeton uydurmadır.

import { describe, expect, test } from "vitest";

import { desteklenmeyenAtiflar, desteklenmeyenNotu } from "../../../src/desteklenmeyen-atif";
import { kurumKarariGetir } from "../../../src/araclar/kurum-karari";
import { KaynakIstemcisi } from "../../../src/kaynak/istemci";
import { sayistayAdaptoru } from "../../../src/kaynak/adaptorler/sayistay";
import { kurumKimligiCoz } from "../../../src/kurumlar";
import { kurumAdiniCoz } from "../../../src/kurum-takma-adlari";
import { manifestler } from "../../../src/manifestler";
import { html, jsonYanit as json, sahteAg, type SahteIsleyici } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const SAYFA = "https://www.sayistay.gov.tr/KararlarDaire";
const UC = `${SAYFA}/DataTablesList`;
const JETON = "UydurmaJetonDegeri123";
const CEREZ = "uydurma-cerez-degeri";
const PARCA = "... Uydurma Sorumlu Kişi ek ders ödemesi ...";

const sayfaHtml = `<!DOCTYPE html><html><body><form method="post" id="frmKararlarDaireAra" action="/KararlarDaire/DataTablesList"><input name="__RequestVerificationToken" type="hidden" value="${JETON}" /></form></body></html>`;
const satir = (ek: Record<string, unknown> = {}) => ({
  Id: 90001,
  YARGILAMADAIRESI: 2,
  KARARTRH: "15.05.2025",
  KARARNO: "99815     ",
  ILAMNO: "409",
  MADDENO: 3,
  KAMUIDARESITURU: "Yüksek Öğretim Kurumları",
  HESAPYILI: 2017,
  WEBKARARKONUSU: "Personel Mevzuatı ile İlgili Kararlar",
  WEBKARARMETNI: PARCA,
  ...ek,
});
const UC_SATIRLARI = [satir(), satir({ Id: 90002, MADDENO: 1 }), satir({ Id: 90003, KARARNO: "625       ", YARGILAMADAIRESI: 7, KARARTRH: "26.11.2024" })];
const yanit = (data: unknown[] = UC_SATIRLARI, toplam = 518) => json({ data, draw: 1, recordsTotal: toplam, recordsFiltered: toplam });

const isleyici =
  (uc: () => Response = () => yanit()): SahteIsleyici =>
  (istek) =>
    istek.url === SAYFA ? html(sayfaHtml, 200, { "set-cookie": `.AspNetCore.Antiforgery=${CEREZ}; path=/; secure` }) : uc();
const site = (uc?: () => Response) => aracDuzeni("sayistay", isleyici(uc));
const form = (d: ReturnType<typeof site>) => d.istekler().filter((i) => i.url === UC).map((i) => i.form!);

describe("sayistay listesi", () => {
  test("sayistay_listesi: daire, karar no, gün, ilam, madde, hesap yılı, idare türü, konu ve resmî bağlantı; kararın parçası yanıta girmez", async () => {
    const d = site();
    const z = await d.ara();
    expect(z.sonuclar).toHaveLength(3);
    expect(z.sonuclar[0]).toMatchObject({
      tip: "karar",
      kaynak: "sayistay",
      kimlik: "sayistay:k90001",
      tur: "SAYISTAY_DAIRE_KARARI",
      mahkeme: "Sayıştay",
      daire: "2. Daire; Personel Mevzuatı ile İlgili Kararlar; ilam no 409, madde 3; hesap yılı 2017; idare türü: Yüksek Öğretim Kurumları",
      karar_no: "99815",
      karar_tarihi: "2025-05-15",
      resmi_link: `${SAYFA}/Detay/90001`,
      tr_uri: "tr://kurul/sayistay/k90001",
    });
    expect(z.toplam).toBe(518);
    expect(notlar(z)).toContain("sayfa: 2");
    expect(JSON.stringify(z)).not.toMatch(/Uydurma Sorumlu|ek ders ödemesi|WEBKARARMETNI/);
  });

  test("sayistay_iki_istek: önce sayfa, sonra jeton ve aynı oturumun çereziyle form POST'u", async () => {
    const ag = sahteAg(isleyici());
    const bekleyisler: number[] = [];
    const istemci = new KaynakIstemcisi(manifestler.kaynaklar.sayistay as never, "test (+https://ornek.test)", { fetchFn: ag.fetchFn, bekle: async (ms) => void bekleyisler.push(ms), gunluk: () => undefined });
    await sayistayAdaptoru.islemler.ara!(istemci, { metin: "ek ders" });
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", SAYFA], ["POST", UC]]);
    const post = ag.istekler[1]!;
    expect(post.basliklar.get("cookie")).toBe(`.AspNetCore.Antiforgery=${CEREZ}`);
    expect(post.basliklar.get("x-requested-with")).toBe("XMLHttpRequest");
    const f = Object.fromEntries(new URLSearchParams(new TextDecoder().decode(post.govde!)));
    expect(f).toMatchObject({ __RequestVerificationToken: JETON, "KararlarDaireAra.WEBKARARMETNI": "ek ders", "KararlarDaireAra.YARGILAMADAIRESI": "Tüm Daireler", start: "0", length: "10", "order[0][column]": "1", "order[0][dir]": "desc" });
    // hız: iki istek arasında kaynağın 5 saniyesi
    expect(bekleyisler).toHaveLength(1);
    expect(bekleyisler[0]!).toBeGreaterThan(4000);
    // çerez çağrıdan sonra bellekte kalmaz
    expect(istemci.cerezSayisi).toBe(0);
  });

  test("sayistay_jeton_ve_cerez_gunluge_hataya_ve_yanita_yazilmaz", async () => {
    const gunluk: unknown[] = [];
    for (const uc of [() => yanit(), () => new Response("yok", { status: 418 }), () => html("<html>bozuk</html>")]) {
      const ag = sahteAg(isleyici(uc));
      const istemci = new KaynakIstemcisi(manifestler.kaynaklar.sayistay as never, "test (+https://ornek.test)", { fetchFn: ag.fetchFn, bekle: async () => undefined, gunluk: (s) => void gunluk.push(s) });
      const sonuc = await sayistayAdaptoru.islemler.ara!(istemci, {}).catch((e: unknown) => ({ ileti: String(e), ...(e as object) }));
      gunluk.push(sonuc);
      expect(istemci.cerezSayisi).toBe(0);
    }
    expect(JSON.stringify(gunluk)).not.toMatch(new RegExp(`${JETON}|${CEREZ}`));
  });

  test("sayistay_engel: 418 yinelenmez, sonuç «yok» sayılmaz", async () => {
    const d = site(() => new Response("yok", { status: 418 }));
    const z = await d.ara({ sorgu: "ek ders" });
    expect([z.durum, z.sonuclar.length]).toEqual(["kaynak_erisilemedi", 0]);
    expect(d.istekler()).toHaveLength(2);
  });

  test("sayistay_jetonsuz_sayfa: POST gitmez", async () => {
    const d = aracDuzeni("sayistay", () => html("<html><body>bakım</body></html>"));
    const z = await d.ara();
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(d.istekler()).toHaveLength(1);
  });

  test("sayistay_konu_ve_sayfa: söz metin alanına, sayfa satır sayısına gider", async () => {
    const d = site();
    const z = await d.ara({ sorgu: "ek ders", sayfa: 3 });
    expect(form(d)).toMatchObject([{ "KararlarDaireAra.WEBKARARMETNI": "ek ders", start: "20", "columns[2][search][value]": "" }]);
    expect(z.sonuclar).toHaveLength(3);
    expect(notlar(z)).toContain("metin bu araçta verilmez");
  });

  test("sayistay_tarih: siteye yıl gider, gün aralığı dışındaki karar çıkarılır ve bu söylenir", async () => {
    const d = site();
    const z = await d.ara({ tarih_baslangic: "2025-01-01", tarih_bitis: "2025-06-30" });
    expect(form(d)).toMatchObject([{ "KararlarDaireAra.KARARTRHBaslangic": "2025", "KararlarDaireAra.KARARTRHBitis": "2025" }]);
    expect(kimlikler(z)).toEqual(["sayistay:k90001", "sayistay:k90002"]);
    expect(notlar(z)).toContain("site yalnız yılla süzer");
  });

  test.each(["99815", "Karar No: 99815", "99815 sayılı karar"])("sayistay_karar_no: «%s» siteye gitmez, ne yapılacağı söylenir, «yok» denmez", async (sorgu) => {
    const d = site();
    const z = await d.ara({ sorgu });
    expect(d.istekler()).toEqual([]);
    expect(z.sonuclar).toHaveLength(0);
    expect(notlar(z)).toContain("karar numarasıyla aranmaz");
    expect(notlar(z)).toContain("İlam No: 409");
    expect(notlar(z)).toContain("tarih_baslangic");
    expect(notlar(z)).toContain(SAYFA);
    expect(notlar(z)).toContain("olmadığını göstermez");
    expect(notlar(z)).not.toMatch(/listede yok/);
    expect(z.durum).not.toBe("sonuc_yok");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("sayistay_karar_no: yıllı numara sonuçsuz kalınca «yalnız numarayı yazın» denmez, ilam yolu söylenir", async () => {
    const z = await site(() => yanit([], 0)).ara({ sorgu: "2025/99815" });
    expect(notlar(z)).not.toContain("yalnız numarayı yazın");
    expect(notlar(z)).toContain("İlam No: 409");
  });

  test.each(["99815", "sayistay:99815", "Karar No: 99815"])("sayistay_karar_no: getir(%s) de siteye gitmez", async (karar_id) => {
    const d = site();
    const z = await d.getir(karar_id);
    expect(d.istekler()).toEqual([]);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlar(z)).toContain("karar numarasıyla aranmaz");
    expect(notlar(z)).toContain("olmadığını göstermez");
  });

  test("sayistay_ilam_sayfalari: ortak sayfalama; devamı söylenir", async () => {
    const onlu = Array.from({ length: 10 }, (_, i) => satir({ Id: 91000 + i }));
    const d = site(() => yanit(onlu, 14));
    const z = await d.ara({ sorgu: "İlam No: 409" });
    expect([z.sonuclar.length, z.toplam]).toEqual([10, 14]);
    expect(notlar(z)).toContain("sayfa: 2");
    const iki = site(() => yanit(onlu.slice(0, 4), 14));
    await iki.ara({ sorgu: "İlam No: 409", sayfa: 2 });
    expect(form(iki)).toMatchObject([{ "KararlarDaireAra.ILAMNO": "409", start: "10" }]);
  });

  test("sayistay_bos_arama: sonuç gelmemesi karar olmadığını göstermez", async () => {
    const z = await site(() => yanit([], 0)).ara({ sorgu: "uydurmasöz" });
    expect(z.sonuclar).toHaveLength(0);
    expect(notlar(z)).toContain("göstermez");
  });

  test("sayistay_bozuk_yanit ve okunamayan satır", async () => {
    expect((await site(() => json({ hata: 1 })).ara()).durum).toBe("kaynak_erisilemedi");
    expect((await site(() => yanit([])).ara()).durum).toBe("kaynak_erisilemedi");
    const z = await site(() => yanit([satir(), satir({ Id: null })])).ara();
    expect(z.sonuclar).toHaveLength(1);
    expect(z.uyari.join(" ")).toContain("okunamayan_satir/1");
  });
});

describe("sayistay kimliği ve getir", () => {
  test("künye kimliği, tr adresi ve resmî karar adresi aynı kararı gösterir; karar numarası da okunur", () => {
    for (const g of ["sayistay:k90001", "tr://kurul/sayistay/k90001", `${SAYFA}/Detay/90001`, `${SAYFA}/Detay/90001/ek%20ders`]) {
      expect(kurumKimligiCoz("sayistay", g), g).toEqual({ kurum: "sayistay", kimlik: "sayistay:k90001", sayi: null, adres: `${SAYFA}/Detay/90001` });
    }
    expect(kurumKimligiCoz("sayistay", "Karar No: 99815")).toMatchObject({ sayi: "99815" });
    expect(kurumAdiniCoz("Sayıştay", manifestler)).toBe("sayistay");
  });

  test("getir: metin verilmez, karar sayfasına istek gitmez, resmî bağlantı söylenir", async () => {
    const d = site();
    const z = await d.getir("sayistay:k90001");
    expect(d.istekler()).toEqual([]);
    expect(z.belgeler).toHaveLength(0);
    expect(notlar(z)).toContain("metni verilmiyor");
    expect(notlar(z)).toContain(`${SAYFA}/Detay/90001`);
  });

  test("aramadan sonra getir: künye depodan, yine istek yok", async () => {
    const d = site();
    await d.ara();
    const once = d.istekler().length;
    const z = await d.getir("sayistay:k90001");
    expect(d.istekler()).toHaveLength(once);
    expect(z.sonuclar[0]).toMatchObject({ kimlik: "sayistay:k90001", karar_no: "99815" });
  });
});

test("kunye_dogrula notu Sayıştay için kurum_karari_ara önerir", () => {
  const not = desteklenmeyenNotu(desteklenmeyenAtiflar("Sayıştay 5. Dairesinin 123 sayılı ilamı."), true, new Set(manifestler.kapali.map((k) => k.kimlik)));
  expect(not).toContain("kurum_karari_ara, kurum: sayistay");
});

describe("inceleme bulguları (tur 34)", () => {
  const MADDELER = [satir(), satir({ Id: 90002, MADDENO: 1 })];

  test("I-2: yanıt yalnız daire kararlarını kapsadığını söyler", async () => {
    for (const z of [await site().ara({ sorgu: "ek ders" }), await site().getir("sayistay:k90001")]) {
      expect(notlar(z)).toContain("yalnız daire kararları");
      expect(notlar(z)).toContain("Temyiz");
      expect(notlar(z)).toContain("temyizde değişmiş olabilir");
    }
  });

  test.each([
    "Sayıştay Temyiz Kurulunun 12345 sayılı kararı.",
    "Sayıştay Genel Kurulunun 5432 sayılı kararı.",
    "Sayıştayın Daireler Kurulu 2020/33 sayılı kararı.",
  ])("I-2: %s daire listesine yönlendirilmez", (metin) => {
    const not = desteklenmeyenNotu(desteklenmeyenAtiflar(metin), true, new Set())!;
    expect(not).toContain("bu araçlarda yok");
    expect(not).not.toContain("kurum: sayistay");
  });

  test("I-2: daire atfı yönlendirilir; numara araca gönderilmez, ilam numarası ya da konu söylenir", () => {
    const not = desteklenmeyenNotu(desteklenmeyenAtiflar("Sayıştay 2. Dairesinin 99815 sayılı kararı."), true, new Set())!;
    expect(not).toContain("kurum_karari_ara, kurum: sayistay");
    expect(not).toContain("karar numarasıyla aranmaz");
    expect(not).toContain("İlam No: 409");
  });

  test.each(["İlam No: 409", "409 sayılı ilam", "409 numaralı ilam", "ilam numarası 409"])("Minor 1: «%s» formun ilam alanına gider", async (sorgu) => {
    const d = site();
    const z = await d.ara({ sorgu });
    expect(form(d)).toMatchObject([{ "KararlarDaireAra.ILAMNO": "409", "KararlarDaireAra.WEBKARARMETNI": "", "columns[2][search][value]": "" }]);
    expect(notlar(z)).toContain("ilam numarası");
    expect(notlar(z)).not.toContain("metin aramasında");
  });

  test("Minor 1: ilam geçen konu sözü ilam numarası sayılmaz", async () => {
    for (const [sorgu, metin] of [["ilamlı icra", "ilamlı icra"]] as const) {
      const d = site();
      await d.ara({ sorgu });
      expect(form(d)[0], sorgu).toMatchObject({ "KararlarDaireAra.ILAMNO": "", "columns[2][search][value]": "", "KararlarDaireAra.WEBKARARMETNI": metin });
    }
  });

  test("Minor 2: depoda olmayan kimlikle getir, varlığı doğrulamadığını söyler", async () => {
    const z = await site().getir("sayistay:k123456789");
    expect(notlar(z)).toContain("varlığı doğrulanmadı");
  });
});

describe("yeniden inceleme (tur 34)", () => {
  const baska = satir({ Id: 90009, ILAMNO: "1409" });

  test("I-3: dönen satırların hiçbiri istenen ilam numarasını taşımıyorsa «bulundu» denmez", async () => {
    const z = await site(() => yanit([baska], 518)).ara({ sorgu: "İlam No: 409" });
    expect([z.durum, z.sonuclar.length]).not.toContain("sonuc_var");
    expect(z.sonuclar).toHaveLength(0);
    expect(notlar(z)).toContain("ilam numarasıyla süzme doğrulanamadı");
    expect(notlar(z)).toContain("https://www.sayistay.gov.tr/KararlarDaire");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("I-3: kısmî uyumda yalnız uyanlar verilir ve toplam alt sınırdır", async () => {
    const z = await site(() => yanit([satir(), baska], 518)).ara({ sorgu: "409 sayılı ilam" });
    expect(kimlikler(z)).toEqual(["sayistay:k90001"]);
    expect(z.toplam).toBe(1);
    expect(notlar(z)).toContain("toplam alt sınırdır");
    expect(z.uyari).toContain("sonuc_tavani_kesildi");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("I-3: hepsi uyuyorsa sitenin toplamı kalır", async () => {
    const z = await site(() => yanit([satir(), satir({ Id: 90002, MADDENO: 1 })], 2)).ara({ sorgu: "İlam No: 409" });
    expect([z.sonuclar.length, z.toplam]).toEqual([2, 2]);
    expect(z.uyari).toEqual([]);
  });

  test.each([{ sorgu: "99815" }, { sorgu: "İlam No: 409" }, {}])("Minor: %j aramasında «metin aramasında» yazmaz", async (g) => {
    expect(notlar(await site().ara(g))).not.toContain("metin aramasında");
  });

  test.each(["İlam No : 409", "409 sayılı ilamı", "409 nolu ilamı", "409 no’lu ilam"])("Minor: «%s» ilam numarasıdır", async (sorgu) => {
    const d = site();
    await d.ara({ sorgu });
    expect(form(d)[0]).toMatchObject({ "KararlarDaireAra.ILAMNO": "409", "KararlarDaireAra.WEBKARARMETNI": "" });
  });

  test("Minor: konu sözü ilam numarası sayılmaz", async () => {
    const d = site();
    await d.ara({ sorgu: "ilam harcı 409" });
    expect(form(d)[0]).toMatchObject({ "KararlarDaireAra.ILAMNO": "", "KararlarDaireAra.WEBKARARMETNI": "ilam harcı 409" });
  });

  test("Minor: «Sayıştay Başkanlığı Temyiz Kurulu» kurul atfıdır", () => {
    for (const metin of ["Sayıştay Başkanlığı Temyiz Kurulunun 123 sayılı kararı.", "Sayıştay Başkanlığı Temyiz Kurulu kararı."]) {
      const d = desteklenmeyenAtiflar(metin);
      expect([...d.turler.keys(), ...d.anilan], metin).toEqual(["sayistay_kurul"]);
    }
  });

  test("Minor: «5. Daire ve Temyiz Kurulu» kurul atfıdır, daire atfı da kalır", () => {
    for (const metin of ["Sayıştay 5. Daire ve Temyiz Kurulu kararları.", "Sayıştay 5. Dairesi ve Temyiz Kurulunun 123 sayılı kararı."]) {
      const d = desteklenmeyenAtiflar(metin);
      expect([...d.turler.keys(), ...d.anilan].sort(), metin).toEqual(["sayistay", "sayistay_kurul"]);
    }
  });
});

test("sayistay açıklaması karar numarasıyla aranmadığını söyler", async () => {
  expect(manifestler.kaynaklar.sayistay.genel_adaptor.sabit_not).toContain("Karar numarasıyla aranmaz");
});

describe("sayistay: kurum adıyla yazılan numara ve ilam", () => {
  test.each(["Sayıştay 99815", "SAYIŞTAY 99815", "Sayıştayın 99815 sayılı kararı"])("getir(%s): karar numarası sayılır, siteye gidilmez", async (karar_id) => {
    const d = site();
    const z = await d.getir(karar_id);
    expect(d.istekler()).toEqual([]);
    expect(notlar(z)).toContain("karar numarasıyla aranmaz");
  });

  test("numarayla getir: hiçbir şey süzülmediğinden süzme uyarısı yazılmaz", async () => {
    const z = await site().getir("99815");
    expect(z.uyari).not.toContain("istemci_tarafi_suzme");
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
  });

  test("tanınmayan kimlikte ilam ve konu yolu söylenir", async () => {
    const d = site();
    const r = await kurumKarariGetir({ kurum: "sayistay", karar_id: "İlam No: 409" }, d.baglam);
    const ileti = JSON.stringify(r.content);
    expect(r.isError).toBe(true);
    expect(ileti).toContain("«İlam No: 409»");
    expect(ileti).not.toContain("aranmaz olmalı");
  });

  test.each(["Sayıştay ilam no 409", "İlam No : 409", "409 sayılı ilamı"])("«%s» formun ilam alanına gider", async (sorgu) => {
    const d = site();
    await d.ara({ sorgu });
    expect(form(d)).toMatchObject([{ "KararlarDaireAra.ILAMNO": "409" }]);
  });
});

describe("sayistay: daireyle yazılan numara açılmaz", () => {
  test.each(["2. daire 409", "2. Daire 409", "Sayıştay 2. Dairesinin 409 sayılı kararı"])("getir(%s): ilam numarası olabileceği söylenir", async (karar_id) => {
    const d = site();
    const r = await kurumKarariGetir({ kurum: "sayistay", karar_id }, d.baglam);
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toContain("ilam numarası olabilir");
    expect(JSON.stringify(r.content)).toContain("«İlam No: 409»");
    expect(d.istekler()).toEqual([]);
  });

  test.each(["2. Daire 2023/45", "2. daire k39835", "2. daire 410 ve 411"])("getir(%s): yanlış ilam numarası önerilmez, künye kimliği istenir", async (karar_id) => {
    const d = site();
    const r = await kurumKarariGetir({ kurum: "sayistay", karar_id }, d.baglam);
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).not.toMatch(/İlam No: (?!409»)/);
    expect(JSON.stringify(r.content)).toContain("sayistay:k");
    expect(d.istekler()).toEqual([]);
  });
});
