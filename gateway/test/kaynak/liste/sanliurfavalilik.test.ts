// Şanlıurfa Valiliği genel emirleri: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Satırın yapısı (gün ve ay ayrı öğede, `//` ile başlayan adres, numara adın sonunda) 25 Aralık 2026'da kaydedilen
// sayfanınkidir; içerik uydurmadır.

import { describe, expect, test } from "vitest";

import { adaptorBul } from "../../../src/kaynak/kayit";
import { manifestler } from "../../../src/manifestler";
import { html, istemciYap, type KaynakKimligi } from "../yardimci";
import { arac, ayari, kimlikler, listele, notlar, sayac, sayacOgeyeEsit, YASAK_YOL, YURURLUK_NOTU } from "./duzen";

const KURUM = "sanliurfavalilik";
const KOK = "https://www.sanliurfa.gov.tr";
const ON_NOTU = "sayfa en yeni on emri gösterir; eskisi resmî sayfada";

const satir = (href: string, ad: string): string =>
  `<div class="row"><div class="col"><div class="ministry-announcements"><div class="announce-date"> <div class="day">26</div> <div class="month">Haz</div> </div> <a class="announce-text" href="${href}"> ${ad}<i class="icon-arrow_right"></i> </a></div></div></div>`;
const emir = (no: string, konu = "Örnek Konu", adres = `//www.sanliurfa.gov.tr/ornek-konu-genel-emir-${no}`): string => satir(adres, `${konu} Genel Emir (${no})`);
const sayfa = (...satirlar: string[]): string =>
  `<!DOCTYPE html><html><body><nav><ul><li><a href="/genel-emir">Genel Emir</a></li><li><a href="/ornek-duyuru">Duyuru</a></li></ul></nav><div class="card-content announcementdaha">${satirlar.join("")}</div><a href="/iletisim">İletişim</a></body></html>`;
const ON = Array.from({ length: 10 }, (_, i) => emir(`${2026 - Math.floor(i / 5)}-${5 - (i % 5)}`, `Örnek Konu ${"ABCDEFGHIJ"[i]}`));

test("liste: numara addan, tarih boş (listede yıl yazmaz); sayaç verilen belgeyi sayar", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...ON), 10);
  expect(s.ogeler[0]).toMatchObject({
    tip: "kurum_belgesi",
    kurum: "Şanlıurfa Valiliği",
    tur: "SANLIURFA_GENEL_EMRI",
    kimlik: "sanliurfavalilik:2026-5",
    sayi: "2026/5",
    tarih: null,
    baslik: "Örnek Konu A Genel Emir (2026-5)",
    metin_durumu: "acilabilir",
    resmi_link: `${KOK}/ornek-konu-genel-emir-2026-5`,
    tr_uri: "tr://kurul/sanliurfavalilik/2026-5",
  });
  expect(new Set(s.ogeler.map((o) => o.kimlik)).size).toBe(10);
});

test("emir_numarasinin_yazilisi: üç yazım da aynı kimliktir", async () => {
  for (const no of ["2026-4", "2026/04", "2026 / 4"]) expect((await listele(KURUM, sayfa(emir(no, "Örnek", "/ornek-genel-emir-20264")))).ogeler.map((o) => [o.kimlik, o.sayi]), no).toEqual([["sanliurfavalilik:2026-4", "2026/4"]]);
  // Adın içindeki dönem numara değildir.
  const s = await sayacOgeyeEsit(KURUM, sayfa(emir("2026-4", "2025-26 Örnek Sezonu", "/ornek-genel-emir-20264"), satir("/ornek-genel-emir-karari", "2025-26 Örnek Sezonu Genel Emir")), 2);
  expect(s.ogeler.map((o) => o.sayi)).toEqual(["2026/4", null]);
});

test("numarasiz_emir_listede: kimliği adresinden okunur", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(emir("2026-5"), satir("/ornek-genel-emir-karari", "Örnek Genel Emir Kararı")), 2);
  expect(s.ogeler[1]).toMatchObject({ sayi: null, tarih: null, kimlik: expect.stringMatching(/^sanliurfavalilik:bornek-genel-emir-karari-[0-9a-z]{8}$/), resmi_link: `${KOK}/ornek-genel-emir-karari` });
});

test("dusen_satir_soylenir: bağlantısı bozulan satır sayılır; sonuç doluyken de yazar", async () => {
  for (const href of ["", "#", "/ornek-duyuru", "https://ornek.invalid/ornek-genel-emir-2026-4"]) {
    const bozuk = sayfa(emir("2026-5"), emir("2026-4", "Kayıp Konu", href), emir("2026-3"));
    expect(sayac(KURUM, bozuk), href).toBe(3);
    expect(await listele(KURUM, bozuk), href).toMatchObject({ toplam: 2, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
    const z = await arac(KURUM, bozuk).ara();
    expect(kimlikler(z)).toEqual(["sanliurfavalilik:2026-5", "sanliurfavalilik:2026-3"]);
    expect(notlar(z)).toContain(`listede 3 satır var, 1'i okunamadı; resmî sayfaya bakın: ${KOK}/genel-emir`);
  }
});

test("yalniz_son_on_emir ve emrin_yururlugu_soylenmez: iki söz de her yanıttadır", async () => {
  const d = arac(KURUM, sayfa(...ON));
  const yanitlar = [await d.ara(), await d.ara({ sorgu: "2026/5" }), await d.ara({ sorgu: "konu A" }), await d.ara({ sorgu: "hiçbir başlıkta olmayan söz" }), await d.ara({ sorgu: "2019/7" }), await d.getir("2026-5"), await d.getir("sanliurfavalilik:2019-7")];
  for (const z of [...yanitlar, await arac(KURUM, "<html><body></body></html>").ara()]) {
    expect(notlar(z)).toContain(ON_NOTU);
    expect(notlar(z)).toContain(YURURLUK_NOTU);
  }
});

test("il_adiyla_ve_yilla_sorulan_emir: yalnız o yılınki; sayfada olmayan yıl için yokluk söylenmez", async () => {
  const d = arac(KURUM, sayfa(...ON));
  for (const sorgu of ["Şanlıurfa Valiliği 2026/5 sayılı genel emri", "Urfa 2026/5", "2026/5 nolu emir"]) {
    expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual(["sanliurfavalilik:2026-5"]);
    const e = arac(KURUM, sayfa(...ON));
    await e.getir(sorgu);
    expect(e.istekler()[1], sorgu).toBe(`${KOK}/ornek-konu-genel-emir-2026-5`);
  }
  expect(kimlikler(await d.ara({ sorgu: "2025 yılı genel emirleri" }))).toEqual([5, 4, 3, 2, 1].map((n) => `sanliurfavalilik:2025-${n}`));
  for (const sorgu of ["2019 genel emirleri", "Şanlıurfa 2019/7"]) {
    const z = await d.ara({ sorgu });
    expect(z, sorgu).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
    expect(notlar(z), sorgu).toContain("sayfa yalnız en yeni belgeleri gösterir");
  }
  // Başka ilin adı: kısa listenin tamamı da verilmez.
  for (const sorgu of ["Mersin 2026/5", "Mersin Valiliği 2026 genel emirleri", "Ordu satış yasağı", "Ankara sokağa çıkma yasağı", "Adana parklarda alkol yasağı", "Ankara sokak hayvanları"]) expect(await d.ara({ sorgu }), sorgu).toMatchObject({ durum: "sonuc_yok", sonuclar: [] });
  // İl adıyla aynı yazılan yer adı başka il değildir: kısa liste, eşleşme sayılmadan verilir.
  for (const sorgu of ["Ordu Caddesi trafik", "Aydın mahallesi", "Gaziantep yolu", "Ordu Cad. trafik", "Aydın sokağında gürültü", "Gaziantep yolunda satış", "Ordu Parkı"]) {
    const z = await d.ara({ sorgu });
    expect(z.sonuclar, sorgu).toHaveLength(10);
    expect(notlar(z), sorgu).toContain("liste kısa olduğundan tamamı (10 belge) verildi, eşleşme sayılmaz");
  }
  expect(notlar(await d.ara({ sorgu: "2025 orman yasağı" }))).toContain("2025 yılının emirlerinin tamamı (5 belge) verildi, eşleşme sayılmaz");
});

test("ayractaki_donem_numara_degildir", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(emir("2026-5", "Av Sezonu (2025-26)"), satir("/av-genel-emir-karari", "Av Genel Emir (2025-26)")), 2);
  expect(s.ogeler.map((o) => o.sayi)).toEqual(["2026/5", null]);
});

test("eski_emre_yok_denmez: sayfada olmayan numara ve kimlik için yokluk söylenmez", async () => {
  const d = arac(KURUM, sayfa(...ON));
  for (const no of ["2019/7", "sanliurfavalilik:bornek-genel-emir-0a1b2c3d"]) {
    for (const z of [await d.ara({ sorgu: no }), await d.getir(no)]) {
      expect(z, no).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
      expect(notlar(z)).toContain("sayfa yalnız en yeni belgeleri gösterir; bu, belgenin olmadığını göstermez");
    }
  }
});

test("tur_sozu_konu_sayilmaz: «genel emir», valilik ve il adı başlıkta aranmaz", async () => {
  const d = arac(KURUM, sayfa(...ON, satir("/ornek-gurultu-genel-emir-20241", "Örnek Gürültü (2024-1)")));
  for (const sorgu of ["Şanlıurfa gürültü genel emri", "Urfa Valiliği gürültü"]) expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual(["sanliurfavalilik:2024-1"]);
  const z = await d.ara({ sorgu: "Şanlıurfa Valiliği genel emirleri" });
  expect(z.sonuclar).toHaveLength(11);
  expect(notlar(z)).toContain("sorguda yalnız belge türü yazıyor; listenin tamamı verildi");
});

describe("emrin metni", () => {
  const ADRES = `${KOK}/ornek-konu-genel-emir-2026-5`;
  /** Menünün ve altlığın sözleri: asıl yazıda geçmez, hiçbir yanıtta ve kayıtta görünmemelidir. */
  const KABUK = /MENÜADI|ALTLIKADI|YANDUYURU|0000 000|Örnek Mahallesi|gununSozu/;
  const HUKUMLER = ["GENEL EMİR", "2026-5", "1. Örnek alanlara giriş yasaktır.", `2. Aykırı davranana idari işlem yapılır. ${"Örnek açıklama sözü. ".repeat(60).trim()}`, "Vali"];
  const yazi = (...paragraflar: string[]): string => paragraflar.map((p) => `<div class="p"><div>${p}</div></div>`).join("\r\n");
  /** Alt sayfanın yapısı 25 Aralık 2026'da kaydedilen on emirdekidir: asıl yazı iç içe öğeli tek `icerik` kutusundadır, kapanışını betik izler; menü öncesinde, altlık sonrasındadır. */
  const altSayfa = (govde: string, kapanis = "</div>"): string =>
    `<!DOCTYPE html><html><head><title>Örnek</title></head><body><nav><ul><li><a href="/x">Vali Yardımcısı MENÜADI</a></li></ul></nav><script>var gununSozu = 1;</script><div class="row"><div class="col"><div class="dateandtag"><div class="card-date">07.08.2026</div></div><div class="icerik" id="w0a1b">${govde}${kapanis}\r\n    </div>\r\n</div>\r\n\r\n<script>\r\n $(function () { gununSozu = "</div>"; });</script><div class="yan"><a href="/y">YANDUYURU</a></div><div class="altlik"><p>Vali Yardımcısı ALTLIKADI</p><p>Örnek Mahallesi, 0000 000</p></div></body></html>`;
  const emirli = (...ek: string[]) => arac(KURUM, sayfa(...ON), { [ADRES]: altSayfa(yazi(...HUKUMLER.slice(0, -1), ...ek, "Vali")) });
  const satirlari = (metin: string): string[] => metin.split("\n").map((s) => s.trim()).filter((s) => s !== "");

  test("yalniz_asil_yazi: menü ve altlık metne, içindekilere, künyeye girmez; asıl yazı eksilmez", async () => {
    const { istemci, ag } = istemciYap(KURUM, html(altSayfa(yazi(...HUKUMLER))));
    const belge = (await adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres: ADRES, sayi: "2026/5" })) as { metin: string };
    expect(ag.istekler.map((i) => i.url)).toEqual([ADRES]);
    expect(satirlari(belge.metin)).toEqual(HUKUMLER);
    // Önbelleğe yazılan yanıt budur: ham sayfa taşımaz.
    expect(belge).toMatchObject({ kunye: null, ham_b64: null, uyarilar: [] });
    expect(JSON.stringify(belge)).not.toMatch(KABUK);

    for (const g of [{}, { depth: "skeleton" }, { depth: "extract", sorgu: "giriş yasağı" }, { depth: "full" }]) {
      const d = emirli();
      const z = await d.getir("2026/5 sayılı genel emir", g);
      expect(z, JSON.stringify(g)).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik: "sanliurfavalilik:2026-5", resmi_link: ADRES } }] });
      expect(JSON.stringify(z) + d.saklanan(), JSON.stringify(g)).not.toMatch(KABUK);
      expect(d.saklanan()).toContain("sanliurfavalilik:2026-5");
      expect(d.istekler()).toEqual([`${KOK}/genel-emir`, ADRES]);
    }
    expect(satirlari((await emirli().getir("2026-5")).belgeler[0]!.metin!)).toEqual(HUKUMLER);
  });

  test("yapisi_degisen_sayfa: gövde bulunamıyorsa ya da kapanışı kaydıysa metin verilmez, resmî adres yazar", async () => {
    const saglam = altSayfa(yazi(...HUKUMLER));
    for (const [ad, bozuk] of [
      ["kutunun adı değişti", saglam.replace('class="icerik"', 'class="govde"')],
      ["kapanışlar eksik", altSayfa(`<div><div><div>${yazi(...HUKUMLER)}`)],
      ["iki kutu", saglam.replace("<nav>", '<div class="icerik">MENÜADI</div><nav>')],
      ["kutu boş", altSayfa("<div>&nbsp;</div>")],
      ["kutunun adı yalnız yorumda", saglam.replace('class="icerik"', 'class="govde"').replace("<nav>", '<!-- <div class="icerik">MENÜADI</div></div></div><script> --><nav>')],
      // Yarım metin tam gibi verilmez: kutu yazının ortasında kapanıyor.
      ["ortada fazladan kapanış", altSayfa(yazi(...HUKUMLER.slice(0, 4), "</div></div></div>", "3. Yürürlük ve süre."))],
      ["ortada fazladan kapanış, ardı yazısız", altSayfa(`${yazi(...HUKUMLER.slice(0, 4))}</div><div><p>3. Yürürlük ve süre.</p>`)],
      ["bir kapanış eksik, araya kişi kartı girmiş", altSayfa(`<div>${yazi(...HUKUMLER)}`, "</div><div>Vali Yardımcısı ALTLIKADI</div>")],
    ] as const) {
      const d = arac(KURUM, sayfa(...ON), { [ADRES]: bozuk });
      const z = await d.getir("2026/5");
      expect(z, ad).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi", belgeler: [] });
      expect(notlar(z), ad).toContain(`resmî adres: ${ADRES}`);
      expect(JSON.stringify(z) + d.saklanan(), ad).not.toMatch(KABUK);
    }
  });

  test("bir_bolumu_resimde_ya_da_ekte: metin uyarıyla verilir, ipucu otomatik değildir", async () => {
    const EK_NOTU = "sanliurfavalilik:2026-5: emrin bir bölümü resimde ya da ekte olabilir";
    for (const ek of ['<img src="/x.png">', '<img src="/x.png" width="1" height="600">', '<img src="/x.png" style="max-width:1px;height:1px">', '<iframe src="/x"></iframe>', '<OBJECT data="/x"></OBJECT>', '<embed src="/x">', '<a href="https://ornek.invalid/x.PDF?y=1">Genel emir için tıklayınız</a>', "<a href='/kurumlar/sanliurfa/x'>Ek</a>", "<a href=/x.docx>Ek</a>"]) {
      const d = arac(KURUM, sayfa(...ON), { [ADRES]: altSayfa(yazi(...HUKUMLER, ek)) });
      const z = await d.getir("2026/5");
      expect(z, ek).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat", belgeler: [{ kunye: { resmi_link: ADRES } }] });
      expect(z.uyari, ek).toContain("govde_resim_olabilir");
      expect(notlar(z), ek).toContain(EK_NOTU);
      // Eksik metne gönderilmez.
      expect(notlar(z), ek).toContain("geçerlilik süresini resmî sayfadan okuyun");
      expect(notlar(z), ek).not.toContain("metinden okuyun");
      expect(d.istekler(), ek).toEqual([`${KOK}/genel-emir`, ADRES]);
    }
    // İzleme noktası ve başka sayfanın bağlantısı ek değildir.
    for (const ek of ['<img src="data:x" style="width:1px; height:1px" />', '<img width="1" height="1" src="/x.gif">', '<a href="https://www.mevzuat.gov.tr/x">Kanun</a>', "<!-- <iframe></iframe> -->"]) {
      const z = await arac(KURUM, sayfa(...ON), { [ADRES]: altSayfa(yazi(...HUKUMLER, ek)) }).getir("2026/5");
      expect(z, ek).toMatchObject({ durum: "sonuc_var", agent_action_hint: "auto_proceed", uyari: [] });
      expect(notlar(z), ek).not.toContain(EK_NOTU);
    }
  });

  test("cok_kisa_yazi: metin yerine künye ve resmî adres verilir", async () => {
    for (const [ad, icerik] of [
      ["başlık ve resim", yazi("GENEL EMİR", '<img src="/x.png">')],
      ["başlık ve bağlantı", yazi("GENEL EMİR", "2026-5", '<a href="/x.pdf">Genel emir için tıklayınız</a>')],
      ["yalnız başlık", yazi("GENEL EMİR", "2026-5")],
      ["yalnız resim", '<img src="/x.png">'],
      ["999 harf", yazi("GENEL EMİR", "2026-5").replace("2026-5", `2026-5</div><div>${"a".repeat(970)}`)],
    ] as const) {
      const z = await arac(KURUM, sayfa(...ON), { [ADRES]: altSayfa(icerik) }).getir("2026/5");
      expect(z, ad).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat", belgeler: [], sonuclar: [{ kimlik: "sanliurfavalilik:2026-5", resmi_link: ADRES, metin_durumu: "okunamadi" }] });
      expect(notlar(z), ad).toContain("resmî bağlantıdan açın");
      expect(notlar(z), ad).not.toContain("metinden okuyun");
    }
  });

  test("baska_emrin_sayfasi: başlıktaki numara istenenle karşılaştırılır", async () => {
    const [, , ...hukumler] = HUKUMLER;
    const ac = (...basi: string[]) => arac(KURUM, sayfa(...ON), { [ADRES]: altSayfa(yazi(...basi, ...hukumler)) }).getir("2026/5");
    for (const basi of [["GENEL EMİR", "2026-5"], ["GENEL EMİR", "2026-\u00ad5"], ["GENEL EMİR (2026-5)"], ["GENEL EMİR KARARI", "KARAR NO: 2026/05"]]) expect(await ac(...basi), basi.join()).toMatchObject({ belgeler: [{}], uyari: [] });
    for (const basi of [["GENEL EMİR", "2026-4"], ["GENEL EMİR (2025-5)"]]) {
      const z = await ac(...basi);
      expect(z, basi.join()).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma", belgeler: [] });
      expect(notlar(z)).toContain(`resmî adres: ${ADRES}`);
    }
    // Numara yazmıyorsa metin verilir, doğrulanmadığı söylenir; metinde anılan başka emir başlık sayılmaz.
    for (const basi of [["GENEL EMİR"], ["GENEL EMİR", "2025/3 sayılı Genel Emir kaldırılmıştır."]]) expect((await ac(...basi)).uyari, basi.join()).toEqual(["kimlik_dogrulanamadi"]);
  });

  test("emrin_suresi: metinde yazıyorsa söylenir, yazmıyorsa çıkarılmaz", async () => {
    const GECMIS = "bugün geçmiş olabilir";
    const OKUYUN = "sanliurfavalilik:2026-5: geçerlilik süresini metinden okuyun";
    for (const [cumle, not] of [
      ["Bu Genel Emir 08 Ağustos 2026 tarihinde yürürlüğe girer ve 31 Ekim 2026 tarihi itibariyle yürürlükten kalkar.", `emir 31.10.2026 tarihine kadar geçerli yazıyor; ${GECMIS}`],
      ["12. Bu Emir 2025 yılı için geçerli olup, ihlalin tespiti hâlinde işlem yapılır.", `emir 2025 yılı için geçerli yazıyor; ${GECMIS}`],
    ] as const) {
      // Süre metnin tamamından okunur: yalnız ilgili bölümler istenince de yazar.
      for (const g of [{}, { sorgu: "giriş yasağı" }]) {
        const n = notlar(await emirli(cumle).getir("2026/5", g));
        expect(n).toContain(`sanliurfavalilik:2026-5: ${not}`);
        expect(n).not.toContain(OKUYUN);
      }
    }
    const n = notlar(await emirli("3. Ürünler 15 Mart 2026 tarihine kadar işlenir.").getir("2026/5"));
    expect(n).toContain(OKUYUN);
    expect(n).not.toContain(GECMIS);
    // Metin verilmeyen yanıtta süre sözü yoktur.
    for (const z of [await emirli().ara({ sorgu: "2026/5" }), await arac(KURUM, sayfa(...ON)).getir("2026/5")]) expect(notlar(z)).not.toMatch(/metinden okuyun|geçmiş olabilir/);
  });
});

describe("yasak_yola_yonlendirme: robots.txt'si kısıtlı kaynakta yönlendirme izlenmez", () => {
  const yonlendir = (yol: string) => (): Response => new Response(null, { status: 302, headers: { location: yol } });
  const kisitlilar = Object.entries(manifestler.kaynaklar as Record<string, { robots: string }>).flatMap(([ad, k]) => (k.robots === "kisitli" ? [ad as KaynakKimligi & Parameters<typeof ayari>[0]] : []));

  test("liste: yalnız listenin adresi istenir", async () => {
    expect([...kisitlilar].sort()).toEqual(["giresunvalilik", "mersinvalilik", "sanliurfavalilik"]);
    for (const kurum of kisitlilar) {
      for (const yol of ["/kurumlar/ornek/liste", "/baska-sayfa"]) {
        const { istemci, ag } = istemciYap(kurum, [yonlendir(yol), () => html(sayfa(...ON))]);
        await expect(adaptorBul(kurum)!.islemler["ara"]!(istemci, {}), kurum).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "cok_fazla_yonlendirme" });
        expect(ag.istekler.map((i) => i.url), kurum).toEqual([ayari(kurum).adres]);
      }
    }
  });

  test("belge: emir sayfası yasak yola götürmez, araç da oraya istek atmaz", async () => {
    const adres = `${KOK}/ornek-konu-genel-emir-2026-5`;
    const { istemci, ag } = istemciYap(KURUM, [yonlendir("/kurumlar/ornek/emir.pdf"), () => html("<p>yasak</p>")]);
    await expect(adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres, sayi: "2026/5" })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "cok_fazla_yonlendirme" });
    expect(ag.istekler.map((i) => i.url)).toEqual([adres]);
    const d = arac(KURUM, sayfa(...ON), (adres) => (YASAK_YOL.test(adres) ? html("<p>yasak</p>") : yonlendir("/kurumlar/ornek/emir")()));
    const z = await d.getir("2026/5");
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma" });
    expect(d.istekler().filter((adres) => YASAK_YOL.test(adres))).toEqual([]);
    expect(d.istekler().length).toBeGreaterThan(1);
  });
});

test("yalniz_tarihli_atif: listede tarih yazmaz, tarih süzgeci önerilmez", async () => {
  const z = await arac(KURUM, sayfa(...ON)).ara({ sorgu: "07.08.2026 tarihli genel emir" });
  expect(notlar(z)).toContain("listesinde tarih yazmaz: emri numarasıyla ya da konusuyla sorun");
  expect(notlar(z)).not.toContain("tarih süzgeciyle sorun");
});
