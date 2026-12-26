// Belediye açık veri portalları (`src/kaynak/adaptorler/acik-veri.ts`, Tur 18). Ağ yoktur; harita, sayfa ve adlar uydurmadır. Küme sayfasının öğe yapısı 25 Aralık 2026'da kaydedilen İzmir sayfasınınkidir.

import { afterEach, describe, expect, test, vi } from "vitest";

import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { AracBaglami } from "../../../src/araclar/baglam";
import type { CagriIstegi } from "../../../src/bekci";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import { acikVeriAdaptoru } from "../../../src/kaynak/adaptorler/acik-veri";
import "../../../src/kaynak/adaptorler/index";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi, ortakSema } from "../../../src/kaynak/sema";
import { saklanabilirMi } from "../../../src/kaynak-onbellek";
import { manifestler, type Manifestler } from "../../../src/manifestler";
import type { VeriAyari } from "../../../src/resmi-veri/kaynaklar";
import { AramaSonucu, Belge, type ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { html, istemciYap, manifestAl, sahteAg, yonlendir, type SahteIsleyici } from "../yardimci";

const KOK = "https://veri.ornekova.example.com";
const VERI: VeriAyari = { tur: "acik_veri", tanim: "örnek kümeler", kimlik: "^ornek_portal:[a-z0-9_-]{2,100}$", ornek: "ornek_portal:otopark", sorgu: "istege_bagli", atif: "Kaynak: Örnekova Belediyesi, CC BY 4.0" };
const KAYIT = { ...manifestAl("hsk"), kimlik: "ornek_portal", kova: "ornek_portal", izinli_hostlar: ["veri.ornekova.example.com"], hiz: { istek: 1, saniye: 10, eszamanli: 1 }, genel_adaptor: null, veri: VERI };

type Yanitlar = SahteIsleyici | Response | readonly Response[];
function duzen(yanit: Yanitlar) {
  const { istemci, ag } = istemciYap("hsk", yanit, { manifest: KAYIT });
  const adaptor = acikVeriAdaptoru("ornek_portal", "Örnekova Büyükşehir Belediyesi", { kaynaklar: { ornek_portal: KAYIT } });
  const cagir = async (islem: "ara" | "getir", govde: Record<string, unknown>): Promise<unknown> => {
    expect(govdeGecerliMi("ornek_portal", islem, govde, ortakSema(KAYIT)), "gövde şemadan geçmeli").toBe(true);
    return adaptor.islemler[islem]!(istemci, govde);
  };
  return {
    ag,
    adaptor,
    ara: async (govde: Record<string, unknown> = {}): Promise<AramaSonucu> => AramaSonucu.parse(await cagir("ara", govde)),
    getir: async (ad: string): Promise<Belge> => Belge.parse(await cagir("getir", { kimlik: `ornek_portal:${ad}` })),
  };
}
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(() => null, (x: unknown) => x);
  if (!(e instanceof AdaptorHatasi)) throw new Error(`AdaptorHatasi bekleniyordu: ${String(e)}`);
  return [e.sebep, e.ayrinti];
};

// --- harita ------------------------------------------------------------------------------------------------------------------

const adres = (loc: string, gun: string | null = "2026-11-03"): string => `<url><loc>${loc}</loc>${gun === null ? "" : `<lastmod>${gun}</lastmod>`}</url>`;
const kume = (ad: string, gun?: string | null): string => adres(`${KOK}/dataset/${ad}`, gun);
const xml = (...kayitlar: string[]): Response =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${kayitlar.join("\n")}\n</urlset>\n`, { headers: { "content-type": "application/xml; charset=utf-8" } });
const SABIT = [adres(`${KOK}/`, null), adres(`${KOK}/dataset`, null), adres(`${KOK}/organization`, null), adres(`${KOK}/organization/su-isleri`, null)];
const HARITA = (): Response =>
  xml(...SABIT, kume("ilcelere-gore-dogalgaz-tuketim-miktarlari", "2026-12-04"), kume("ornekova-metro-istasyonlari"), kume("sokak-isiklari", null), kume("agac_envanteri"), kume("itfaiye-yangin-istatistigi"), kume("ornekova-buyuksehir-belediyesi-mali-yili-butceleri"), kume("meclis-uyeleri"));
const adlar = (s: AramaSonucu): string[] => s.ogeler.map((o) => (o as ResmiVeri).kimlik.replace("ornek_portal:", ""));

describe("ara", () => {
  test("liste_basligi_kisa_addir: öge kısa adı ve kaydının son değiştiği günü taşır; yazmıyorsa null", async () => {
    const { ara, ag } = duzen(HARITA());
    const s = await ara();
    expect(s).toMatchObject({ toplam: 6, uyarilar: [] });
    expect(s.ogeler[0]).toEqual({
      tip: "resmi_veri",
      kaynak: "ornek_portal",
      kimlik: "ornek_portal:ilcelere-gore-dogalgaz-tuketim-miktarlari",
      kurum: "Örnekova Büyükşehir Belediyesi",
      veri_turu: "acik_veri",
      tarih: "2026-12-04",
      baslik: "ilcelere-gore-dogalgaz-tuketim-miktarlari",
      metin_durumu: "acilabilir",
      resmi_link: `${KOK}/dataset/ilcelere-gore-dogalgaz-tuketim-miktarlari`,
      bilgi: {},
    });
    expect(s.ogeler[2]).toMatchObject({ kimlik: "ornek_portal:sokak-isiklari", tarih: null });
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", `${KOK}/sitemap.xml`]]);
  });

  test.each([
    ["doğalgaz tüketimi", ["ilcelere-gore-dogalgaz-tuketim-miktarlari"]],
    ["DOĞALGAZ TÜKETİMİ", ["ilcelere-gore-dogalgaz-tuketim-miktarlari"]],
    ["dogalgaz tuketimi", ["ilcelere-gore-dogalgaz-tuketim-miktarlari"]],
    ["ilçelerin doğalgazı", ["ilcelere-gore-dogalgaz-tuketim-miktarlari"]],
    ["IŞIK", ["sokak-isiklari"]],
    ["ışıklar", ["sokak-isiklari"]],
    ["metro istasyonu", ["ornekova-metro-istasyonlari"]],
    ["ağaç envanteri", ["agac_envanteri"]],
    ["yangın istatistikleri", ["itfaiye-yangin-istatistigi"]],
    ["istatistikleri", ["itfaiye-yangin-istatistigi"]],
    ["bütçe", ["ornekova-buyuksehir-belediyesi-mali-yili-butceleri"]],
    ["sokak ve ışık", ["sokak-isiklari"]],
    ["metro bütçesi", ["ornekova-metro-istasyonlari", "ornekova-buyuksehir-belediyesi-mali-yili-butceleri"]],
  ])("turkce_sorgu_ascii_ada_uyar: «%s»", async (metin, beklenen) => {
    const s = await duzen(HARITA()).ara({ metin });
    expect(adlar(s)).toEqual(beklenen);
    expect(s.toplam).toBe(beklenen.length);
  });

  test("ayırt edici sözlerden biri yeter: çok sözü tutan önde, sonra az kümede geçen söz; hepsini tutan yoksa söylenir", async () => {
    const harita = (): Response => xml(...SABIT, kume("gunluk-su-uretimi"), kume("su-kesintileri"), kume("orneksu-tarife-listesi"), kume("otopark"), kume("hava-olcum-degerleri"), kume("su-tarife-listesi"), kume("ornekova-metro-istayonlari"));
    const sor = async (metin: string): Promise<[string[], string[]]> => {
      const s = await duzen(harita()).ara({ metin });
      expect(s.toplam).toBe(s.ogeler.length);
      return [adlar(s), s.uyarilar];
    };
    expect(await sor("su tarifesi")).toEqual([["su-tarife-listesi", "orneksu-tarife-listesi", "gunluk-su-uretimi", "su-kesintileri"], []]);
    expect(await sor("kentin su kesintisi")).toEqual([["su-kesintileri", "gunluk-su-uretimi", "su-tarife-listesi"], ["eslesme_belirsiz"]]);
    expect(await sor("hava kirliliği")).toEqual([["hava-olcum-degerleri"], ["eslesme_belirsiz"]]);
    expect(await sor("metro istasyonları")).toEqual([["ornekova-metro-istayonlari"], ["eslesme_belirsiz"]]);
  });

  test("verinin biçimini söyleyen söz («bilgileri», «istatistikleri») tek başına küme buldurmaz; sorguda başka söz yoksa aranır", async () => {
    const harita = (): Response => xml(...SABIT, kume("nufus-bilgileri"), kume("otopark-doluluk"), kume("yangin-istatistikleri"), kume("otopark-bilgileri"));
    expect(await duzen(harita()).ara({ metin: "otopark bilgileri" }).then((s) => [adlar(s), s.uyarilar])).toEqual([["otopark-bilgileri", "otopark-doluluk"], []]);
    expect(adlar(await duzen(harita()).ara({ metin: "istatistikler" }))).toEqual(["yangin-istatistikleri"]);
    expect((await hata(duzen(harita()).ara({ metin: "boşanma istatistikleri" })))[0]).toBe("indeks_yok");
  });

  test("bos_arama_yok_demez: yalnız kısa adlara bakıldı, konu başlıkta ya da açıklamada geçiyor olabilir", async () => {
    for (const govde of [{ metin: "vapur" }, { metin: "sok" }, { metin: "vapur", sayfa: 2 }]) expect(await hata(duzen(HARITA()).ara(govde))).toEqual(["indeks_yok", "yalniz_kisa_adda_arandi"]);
  });

  test("portalın kendi adındaki söz süzmez: kümenin adında yazması beklenmez", async () => {
    for (const metin of ["Örnekova sokak ışıkları", "Örnekova'nın sokak ışıkları", "Örnekova Büyükşehir Belediyesi sokak ışıkları açık verisi"]) expect(adlar(await duzen(HARITA()).ara({ metin })), metin).toEqual(["sokak-isiklari"]);
    for (const metin of ["Örnekova", "belediyenin açık veri kümeleri", "?!"]) expect((await duzen(HARITA()).ara({ metin })), metin).toMatchObject({ toplam: 6, uyarilar: ["filtre_yok_sayildi"] }); // süzülmemiş liste aranmış gibi dönmez
  });

  test("20'şer verilir, toplam bütün eşleşmelerdir; son sayfanın ötesi yokluk değildir", async () => {
    const cok = (): Response => xml(...SABIT, ...Array.from({ length: 45 }, (_, i) => kume(`durak-${i + 1}`)));
    const sayfalar = [await duzen(cok()).ara(), await duzen(cok()).ara({ sayfa: 2 }), await duzen(cok()).ara({ metin: "durak", sayfa: 3 })];
    expect(sayfalar.map((s) => [s.ogeler.length, s.toplam])).toEqual([[20, 45], [20, 45], [5, 45]]);
    expect(sayfalar.flatMap(adlar)).toEqual(Array.from({ length: 45 }, (_, i) => `durak-${i + 1}`));
    expect(await hata(duzen(cok()).ara({ sayfa: 4 }))).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
    expect(await hata(duzen(cok()).ara({ metin: "durak", sayfa: 4 }))).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
  });

  test("kisi_adi_tasiyan_kume: listeye girmez; yalnız onu bulan sorguda neden verilmediği söylenir", async () => {
    expect(adlar(await duzen(HARITA()).ara())).not.toContain("meclis-uyeleri");
    expect(await hata(duzen(HARITA()).ara({ metin: "meclis üyeleri" }))).toEqual(["indeks_yok", "kisi_listesi_verilmiyor"]);
    const s = await duzen(xml(...SABIT, kume("meclis-uyeleri"), kume("meclis-kararlari"))).ara({ metin: "meclis üyeleri" });
    expect([adlar(s), s.toplam, s.uyarilar]).toEqual([["meclis-kararlari"], 1, ["eslesme_belirsiz"]]);
  });

  test("harita okunamadıysa ya da eksikse boş sonuç yokluk sayılmaz", async () => {
    const yarim = async (): Promise<Response> => new Response((await HARITA().text()).replace("</urlset>", ""), { headers: { "content-type": "application/xml" } });
    const bozukAdli = (): Response => xml(...SABIT, kume("otopark"), kume("Yeni%20Ad"), kume("otopark/resource/1"));
    for (const yanit of [await yarim(), bozukAdli()]) {
      expect((await duzen(yanit.clone()).ara()).uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
      expect(await hata(duzen(yanit.clone()).ara({ metin: "vapur" }))).toEqual(["indeks_yok", "harita_eksik"]);
    }
    for (const y of [html("<html><body>Bakım</body></html>"), xml(...SABIT), xml(adres("https://baska.example.com/dataset/otopark"))]) expect(await hata(duzen(y).ara())).toEqual(["ayristirma_kaymasi", "liste_bos"]);
  });

  test("tek öge aramada istenmez", async () => {
    const { ara, ag } = duzen(HARITA());
    expect(await hata(ara({ kimlik: "ornek_portal:otopark" }))).toEqual(["ayristirma", "aramasiz_kaynak"]);
    expect(ag.cagri).toBe(0);
  });
});

// --- küme sayfası ------------------------------------------------------------------------------------------------------------

const KISILER = ["Deneme Kişioğlu", "Örnek Sorumlugil", "yazar@ornekova.example.com", "sorumlu@ornekova.example.com"];
const satir = (ad: string, deger: string, ek = ""): string => `<tr><th scope="row" class="dataset-label">${ad}</th><td class="dataset-details"${ek}>${deger}</td></tr>`;
const zaman = (deger: string): string => `<span class="automatic-local-datetime" data-datetime="${deger}">3 Kasım 2026, 12:10 (+03)</span>`;
const dosya = (ad: string, bicim: string, indir: string | null): string => `
  <li class="resource-item" data-id="11111111-aaaa">
    <a class="heading" href="/dataset/otopark/resource/${bicim}-1" title="${ad}">
      ${ad}<span class="format-label" property="dc:format" data-format="${bicim.toLowerCase()}">${bicim}None</span>
      <span class="popular ckan-icon ckan-icon-flame" title="10 görüntülenme">Popüler</span>
    </a>
    <p class="description">Hazırlayan ${KISILER[0]}</p>
    <div class="dropdown btn-group"><a href="#" class="btn btn-primary dropdown-toggle">Keşfet</a>
      <ul class="dropdown-menu"><li><a href="/dataset/otopark/resource/${bicim}-1"><i></i>Önizleme</a></li>
      ${indir === null ? "" : `<li><a href="${indir}" class="resource-url-analytics" target="_blank" rel="noreferrer"><i></i>İndir</a></li>`}</ul></div>
  </li>`;
const DOSYALAR = dosya("Otopark &amp; Kapasite", "CSV", `${KOK}/dataset/1/resource/2/download/otopark.csv`) + dosya("Anlık doluluk", "JSON", "https://acik.ornekova.example.com/v1/otopark?tur=1&amp;dil=tr");
type Parcalar = { baslik?: string; aciklama?: string; dosyalar?: string; ek?: string; bas?: string };
const sayfa = ({ baslik = "Otopark &amp; Doluluk Verileri", aciklama = "<p>Kapalı otoparkların kapasitesi.</p>\n<p>Günlük güncellenir.</p>", dosyalar = DOSYALAR, ek = "", bas = "" }: Parcalar = {}): string => `<!DOCTYPE html>
<html lang="tr"><head><meta name="generator" content="ckan 2.9.5" /><meta name="author" content="${KISILER[0]}" /><title>Otopark - Veri Seti - Örnekova</title>
<script type="application/ld+json">{"creator":{"name":"${KISILER[0]}","email":"${KISILER[2]}"}}</script></head><body>
<nav><a href="/organization/">Kurumlar</a><a href="/user/kisi">${KISILER[1]}</a></nav>${bas}
<div class="toolbar"><ol class="breadcrumb"><li class="home"><a href="/">Ana Sayfa</a></li><li><a href="/organization/">Kurumlar</a></li><li><a href="/organization/ulasim-dairesi">Ulaşım ...</a></li><li class="active"><a href="/dataset/otopark">Otopark</a></li></ol></div>
<aside class="col-sm-4 col-md-3"><section class="module module-narrow"><div class="module-content"><h1 class="heading">Otopark (yan)</h1></div></section>
<div class="module context-info"><h2 class="module-heading"><i class="fa fa-building-o"></i> Organizasyon</h2><section class="module-content"><div class="image"><a href="/organization/ulasim-dairesi"><img src="/x.png" alt="ulasim-dairesi" /></a></div><h1 class="heading">Ulaşım Dairesi
</h1></section></div>
<section class="module module-narrow module-shallow license"><h2 class="module-heading">Lisans</h2><p class="module-content"><a href="http://www.opendefinition.org/licenses/cc-by" rel="dc:rights">Creative Commons Attribution</a></p></section></aside>
<div class="col-sm-8 col-md-9 col-xs-12"><article class="module"><header class="module-content page-header"><ul class="nav nav-tabs"><li><a href="/dataset/activity/otopark">Etkinlik</a></li></ul></header>
<div class="module-content"><h1>
  ${baslik}
</h1><div class="notes embedded-content">${aciklama}</div>
<section id="dataset-resources" class="resources"><h2>Veri ve Kaynaklar</h2><ul class="resource-list">${dosyalar}</ul></section>
<section class="tags"><ul class="tag-list"><li><a class="tag" href="/dataset/?tags=ula%C5%9F%C4%B1m">ulaşım</a></li><li><a class="tag" href="/dataset/?tags=otopark">otopark</a></li></ul></section>
<section class="additional-info"><h3>Ek Bilgi</h3><table class="table"><tbody>
${satir("Yazan", `<a href=mailto:${KISILER[2]}>${KISILER[0]}</a>`, ' property="dc:creator"')}${satir("Bakımcı", `<a href=mailto:${KISILER[3]}>${KISILER[1]}</a>`, ' property="dc:contributor"')}${ek}
${satir("Son Güncelleme Tarihi", zaman("2026-11-03T09:10:11+0300"))}${satir("Oluşturulma Tarihi", zaman("2021-05-07T06:00:00+0300"))}${satir("Veri sorumlusu", KISILER[1]!)}${satir("Veri Güncelleme Sıklığı", "yıllık")}
</tbody></table></section></div></article></div></body></html>`;

const kisisiz = (x: unknown): void => {
  const yazi = JSON.stringify(x);
  for (const k of KISILER) expect(yazi).not.toContain(k);
  expect(yazi).not.toMatch(/[\w.]@[\w.]/);
};

describe("getir", () => {
  test("izinli_alanlar: başlık, açıklama, kurum, lisans, etiket, tarihler ve dosyalar okunur; kişi ve e-posta geçmez", async () => {
    const { getir, ag } = duzen(html(sayfa()));
    const b = await getir("otopark");
    expect(b.kunye).toEqual({
      tip: "resmi_veri",
      kaynak: "ornek_portal",
      kimlik: "ornek_portal:otopark",
      kurum: "Örnekova Büyükşehir Belediyesi",
      veri_turu: "acik_veri",
      tarih: "2026-11-03",
      baslik: "Otopark & Doluluk Verileri",
      metin_durumu: "acilabilir",
      resmi_link: `${KOK}/dataset/otopark`,
      bilgi: { birim: "Ulaşım Dairesi", lisans: "Creative Commons Attribution", etiketler: "ulaşım, otopark", olusturulma: "2021-05-07" },
    });
    expect(b.metin.split("\n")).toEqual([
      "Kapalı otoparkların kapasitesi.",
      "Günlük güncellenir.",
      "",
      "Dosyalar (içerikleri okunmadı, yalnız bağlantıları verilir):",
      `- Otopark & Kapasite (CSV): ${KOK}/dataset/1/resource/2/download/otopark.csv`,
      "- Anlık doluluk (JSON): https://acik.ornekova.example.com/v1/otopark?tur=1&dil=tr",
    ]);
    expect(b).toMatchObject({ mime: "text/html", ham_b64: null, uyarilar: [] });
    kisisiz(b);
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", `${KOK}/dataset/otopark`]]);
    expect(saklanabilirMi("ornek_portal", "getir", b, true)).toBe(true);
  });

  test("açıklamadaki kişi satırı atılır, e-posta ve telefon maskelenir", async () => {
    const aciklama = `<p>Duraklar listesi.</p><p>Veri Sorumlusu: ${KISILER[1]}</p><p>İLETİŞİM: ${KISILER[0]}, ${KISILER[2]}</p><p>Bakımcı: ${KISILER[0]}</p><p>Sorular ${KISILER[3]} ya da 0232 555 44 33 ile sorulur.</p>`;
    const b = await duzen(html(sayfa({ aciklama, dosyalar: dosya(`Liste ${KISILER[2]}`, "CSV", null) }))).getir("otopark");
    kisisiz(b);
    expect(b.metin).toContain("Duraklar listesi.\nSorular [EPOSTA] ya da [TELEFON] ile sorulur.\nAçıklamanın 3 cümlesi kişi bilgisi taşıyabildiği için verilmedi; resmî sayfaya bakın.\n\n");
  });

  test("kişi satırının öbür yazımları: tire, yetkili, bağlantının yazısı", async () => {
    for (const p of [`<p>Veri Sorumlusu - ${KISILER[1]}</p>`, `<p>Yetkili: ${KISILER[1]}</p>`, `<p>Soru için <a class="x" href=mailto:${KISILER[3]}>${KISILER[1]}</a> yazılır.</p>`]) {
      const b = await duzen(html(sayfa({ aciklama: `<p>Duraklar listesi.</p>${p}<p>Günlük güncellenir.</p>` }))).getir("otopark");
      kisisiz(b);
      expect(b.metin, p).toMatch(/^Duraklar listesi\.\n(?:Soru için \[EPOSTA\] yazılır\.\n)?Günlük güncellenir\.\n/);
    }
  });

  const ADLAR = ["Ayşe Denemeci", "Mehmet Örnekçi", "Zeynep Uydurma"] as const;
  /** Açıklamanın yanıttaki hâli; `KALAN`: açıklamanın kalanı verilmedi, sayı: o kadar cümlesi verilmedi. */
  const aciklamasi = async (aciklama: string): Promise<[string, string | number | null]> => {
    const { metin } = await duzen(html(sayfa({ aciklama }))).getir("otopark");
    for (const ad of ADLAR.flatMap((a) => a.split(" "))) expect(metin, aciklama).not.toContain(ad);
    const e = /^([\s\S]*?)\n?(?:Açıklamanın (?:(\d+) cümlesi|kalanı)|Açıklama) kişi bilgisi taşıyabildiği için verilmedi; resmî sayfaya bakın\.$/.exec(metin.split("\n\n")[0]!);
    return e === null ? [metin.split("\n\n")[0]!, null] : [e[1]!, e[2] === undefined ? "KALAN" : Number(e[2])];
  };

  test("eposta_baglantisi_icindeki_ad: iç içe etiketle, çok satırla, kodlanmış adresle yazılsa da bütün bağlantı atılır", async () => {
    const [a] = ADLAR;
    for (const bag of [
      `<a href="mailto:x@ornekova.example.com"><strong>${a}</strong></a>`,
      `<a class="b" href='MAILTO:x@ornekova.example.com'><span style="color:red"><em>Ayşe</em> <b>Denemeci</b></span></A >`,
      `<a href=mailto:x@ornekova.example.com>Ayşe<br>Denemeci</a>`,
      `<a href="&#109;ailto:x@ornekova.example.com"><b>${a}</b></a>`,
      `<a title="a>b" href=" mailto:x@ornekova.example.com">${a}</a>`,
    ])
      expect(await aciklamasi(`<p>Duraklar listesi.</p><p>Soru için ${bag} yazılır.</p><p>Günlük güncellenir.</p>`), bag).toEqual(["Duraklar listesi.\nSoru için [EPOSTA] yazılır.\nGünlük güncellenir.", null]);
  });

  test("kapanmayan ya da aşırı uzun e-posta bağlantısında sınır bilinmez: açıklamanın kalanı verilmez", async () => {
    const [a, b] = ADLAR;
    for (const bag of [
      `<a href="mailto:x@ornekova.example.com"><strong>${a}</strong></p><p>${b}`,
      `<a href="mailto:x@ornekova.example.com">${a} <a href="/dataset/otopark">küme</a> ${b}`,
      `<a href="mailto:x@ornekova.example.com"><!-- </a> -->${a}</a> ${b}`,
      `<a href="mailto:x@ornekova.example.com">${"<b></b>".repeat(400)}${a}</a> ${b}`,
      `<a href="mailto:x@ornekova.example.com ${a} ${b}`,
    ])
      expect(await aciklamasi(`<p>Duraklar listesi.</p><p>Soru için ${bag}</p><p>Günlük güncellenir.</p>`), bag.slice(0, 90)).toEqual(["Duraklar listesi.\nSoru için", "KALAN"]);
  });

  test("öbür bağlantıların yazısı kalır, kapanmasa da", async () => {
    expect(await aciklamasi('<p>Ayrıntı <a href="https://a.example.com/?a=1&amp;b=2">harita <b>sayfasında</b></a>, <a href="/dataset/otopark">liste</p><p>Günlük güncellenir.</p>')).toEqual(["Ayrıntı harita sayfasında, liste\nGünlük güncellenir.", null]);
  });

  test.each([
    ["birden çok ad, sınır yok: kalanı verilmez", "<p>Liste.</p><p>İlgili kişi:</p><p>A1</p><p>A2</p><p>Günlük güncellenir.</p>", ["Liste.", 4]],
    ["yeni etiket bloğu bitirir", "<p>Liste.</p><p>İlgili kişiler:</p><p>A1</p><p>A2</p><p>Güncelleme sıklığı: yıllık</p><p>Her ocakta yenilenir.</p>", ["Liste.\nGüncelleme sıklığı: yıllık\nHer ocakta yenilenir.", 3]],
    ["küçük harfli söz taşıyan etiket ad değildir", "<p>Yetkili:</p><p>A1</p><p>Kullanım amacı: eğitim</p>", ["Kullanım amacı: eğitim", 2]],
    ["baş harfleri büyük veri etiketi de", "<p>Yetkili:</p><p>A1</p><p>Güncelleme Sıklığı: Yıllık</p>", ["Güncelleme Sıklığı: Yıllık", 2]],
    ["boş satır, addan sonraysa", "Liste.<br>İletişim:<br><br>A1<br>A2<br><br>Günlük güncellenir.<br><br>Ücretsizdir.", ["Liste.\nGünlük güncellenir.\nÜcretsizdir.", 3]],
    ["boş paragraf da boş satırdır", "<p>İrtibat:</p><p>&nbsp;</p><p>A1</p><p>A2</p><p> <br/></p><p>Günlük güncellenir.</p>", ["Günlük güncellenir.", 3]],
    ["tireyle biten etiket", "<p>Liste.</p><p>İlgili kişi -</p><p>A1</p><p>A2</p>", ["Liste.", 3]],
    ["en tire", "<p>Liste.</p><p>Veri Sorumlusu –</p><p>A1</p><p>A2</p>", ["Liste.", 3]],
    ["em tire, bitişik", "<p>Liste.</p><p>Hazırlayanlar—</p><p>A1</p><p>A2</p>", ["Liste.", 3]],
    ["uzun cümlenin sonundaki etiket", "<p>Bu kümeyle ilgili ayrıntılı bilgi almak isteyenlerin başvurabileceği ilgili kişiler:</p><p>A1</p><p>A2</p>", ["", "KALAN"]],
    ["kişinin kendi alanları sınır değildir", "<p>Liste.</p><p>Yetkili:</p><p>Ad Soyad: A1</p><p>Adı ve soyadı: A2</p><p>A3 hanım: 0232 555 44 33</p><p>A2 bey: x@ornekova.example.com</p><p>A1: Şube Müdürü</p>", ["Liste.", 6]],
    ["bloğun içindeki kişi satırı bloğu bitirmez", "<p>Liste.</p><p>Yetkili:</p><p>A1</p><p>Veri sorumlusu: A2</p><p>A3</p>", ["Liste.", 4]],
    ["olağan metin", "<p>Hatlar: 12 hat.</p><p>Kapsam - bütün ilçeler</p><p>Sorumluluk sahası:</p><p>Örnekköy</p><p>Veriler:</p><p>otobüs</p><p>vapur -</p><p>metro</p>", ["Hatlar: 12 hat.\nKapsam - bütün ilçeler\nSorumluluk sahası:\nÖrnekköy\nVeriler:\notobüs\nvapur -\nmetro", null]],
  ])("kisi_blogu: %s", async (_ad, aciklama, beklenen) => {
    expect(await aciklamasi(aciklama.replace(/A([123])/g, (_, i: string) => ADLAR[Number(i) - 1]!))).toEqual(beklenen);
  });

  const adli = (s: string): string => s.replace(/A([123])/g, (_, i: string) => ADLAR[Number(i) - 1]!);
  const UZUN = "Bu veri seti belediyenin bütün kütüphanelerindeki kitap sayılarını yıllara göre içerir.";
  test.each([
    ["uzun paragrafın sonunda", `<p>${UZUN} Veri sorumlusu: A1</p>`, [UZUN, 1]],
    ["uzun paragrafta iletişim", `<p>${UZUN} İletişim: A1, 0232 293 12 34</p>`, [UZUN, 1]],
    ["kısa paragrafın kalanı durur", "<p>Kitap sayılarını içerir. Veri sorumlusu: A1. Her yıl güncellenir.</p>", ["Kitap sayılarını içerir. Her yıl güncellenir.", 1]],
    ["ardındaki adlar", "<p>Kitap sayıları. Veri sorumluları: A1. A2. A3 (şube müdürü). Her yıl güncellenir.</p>", ["Kitap sayıları. Her yıl güncellenir.", 3]],
    ["kısaltma cümle bitirmez", "<p>Kitap sayıları. Hazırlayan: Uzm. Dr. A1 tarafından derlendi. Her yıl güncellenir.</p>", ["Kitap sayıları. Her yıl güncellenir.", 1]],
    ["cümlenin ortasındaki etiket", "<p>Kütüphanelerdeki kitap sayılarını yıllara göre gösterir, veri sorumlusu: A1</p><p>Her yıl güncellenir.</p>", ["Her yıl güncellenir.", 1]],
    ["birim ile ad birlikte", "<p>Kitap sayıları.</p><p>Hazırlayan: Kütüphaneler Şubesi, A1</p><p>Sorumlu: Şube Müdürü A2</p>", ["Kitap sayıları.", 2]],
    ["dolu etiketin altındaki ad", "<p>Kitap sayıları.</p><p>Hazırlayan: Kütüphaneler Şubesi<br>A1<br>A2, şube müdürü</p><p>Her yıl güncellenir.</p>", ["Kitap sayıları.\nHazırlayan: Kütüphaneler Şubesi\nHer yıl güncellenir.", 2]],
    ["birim satırı bloğu bitirmez", "<p>Kitap sayıları.</p><p>İletişim:</p><p>Birim: Kütüphaneler Şubesi</p><p>A1</p><p>Tel: 0232 293 12 34</p>", ["Kitap sayıları.\nBirim: Kütüphaneler Şubesi", 3]],
    ["olağan cümleden sonraki ad", "<p>İletişim:</p><p>Veriler için aşağıdaki kişiler her gün aranabilir.</p><p>A1</p><p>Güncelleme Sıklığı: Yıllık</p>", ["Veriler için aşağıdaki kişiler her gün aranabilir.\nGüncelleme Sıklığı: Yıllık", 2]],
    ["bloktaki «Ayşe hanım …» olağan cümle değildir", "<p>İletişim:</p><p>Ayşe hanım her gün santralden aranabilir.</p><p>Denemeci'ye her gün santralden ulaşılabilir.</p>", ["", "KALAN"]],
    ["ayraçsız etiket", "<p>Kitap sayıları.</p><p>Hazırlayan A1</p><p>Veri Sorumlusu</p><p>A2</p>", ["Kitap sayıları.\nVeri Sorumlusu", 2]],
    ["bitişik tire ve noktalı virgül", "<p>Kitap sayıları.</p><p>Veri Sorumlusu-A1</p><p>Sorumlu personel; A2</p><p>E-Posta: A3</p>", ["Kitap sayıları.", 3]],
    ["öbür kişi etiketleri", "<p>Kitap sayıları.</p><p>Müdür: A1</p><p>Düzenleyen: A2</p><p>Veri setini oluşturan: A3</p><p>İlgili: A1</p><p>Danışman: A2</p><p>Ad Soyad: A3</p><p>Veri sorumlusunun adı: A1</p>", ["Kitap sayıları.", 7]],
    ["etiketten önceki ad", "<p>Kitap sayıları.</p><p>A1 iletişim: 0232 293 12 34</p><p>A2 e-posta: birim@ornek.example.com</p>", ["Kitap sayıları.", 2]],
    ["noktalamasız kurum adı", "<p>Kitap sayıları.</p><p>Veri sorumlusu: A1 Ulaşım Dairesi</p><p>Hazırlayan: İzmir Büyükşehir Belediyesi Ulaşım Dairesi</p>", ["Kitap sayıları.\nHazırlayan: İzmir Büyükşehir Belediyesi Ulaşım Dairesi", 1]],
    ["kaynak kişi, bilgi için, eşittir", "<p>Kitap sayıları.</p><p>Kaynak kişi: A1</p><p>Bilgi için: A2</p><p>Veri Sorumlusu = A3</p>", ["Kitap sayıları.", 3]],
    ["küçük harfli ad, boş etiketin altında", "<p>İlgili kişi:</p><p>ayşe denemeci</p>", ["", "KALAN"]],
    ["tek sözlük ad, etiketle arasında boş satır", "Liste.<br>İletişim:<br><br>Ayşe<br><br>Günlük güncellenir.", ["Liste.\nGünlük güncellenir.", 2]],
    ["bilinmeyen görev", "<p>Kitap sayıları.</p><p>Sorumlu başmühendis: A1</p><p>Yetkili servis iletişim: Ayşe</p>", ["Kitap sayıları.", 2]],
  ])("kisi_cumlesi: %s", async (_ad, aciklama, beklenen) => {
    expect(await aciklamasi(adli(aciklama))).toEqual(beklenen);
  });

  test("etiketle_ad_ayni_cumlede: ayraç ve sıra ne olursa olsun cümle atılır; etiketin yanındaki kurum adı durur", async () => {
    const [a] = ADLAR;
    for (const cumle of [
      `Veri sorumlusu (${a})`,
      `Hazırlayan (${a})`,
      `İletişim (${a}, 0232 293 12 34)`,
      `${a} - Veri Sorumlusu`,
      `${a}, veri sorumlusu`,
      `${a} (Veri Sorumlusu)`,
      `${a} Veri Sorumlusu`,
      `Veri sorumlusu, ${a}`,
      `Veri Sorumlusu / ${a}`,
      `Veri Sorumlusu | ${a}`,
      `Veri Sorumlusu → ${a}`,
      `Veri Sorumlusu _ ${a}`,
      `Veri Sorumlusu： ${a}`,
      `İletişim ${a}`,
      `Veri sorumlusu olarak ${a} görevlidir`,
      `Veri sorumlumuz ${a}`,
      `Sorular için ${a} ile iletişime geçiniz`,
      `Sorumlu birim Ulaşım Dairesi (${a})`,
      `Veri Sorum&shy;lusu: ${a}`,
      `Veri Sorum&#8203;lusu ${a}`,
    ])
      expect(await aciklamasi(`<p>${UZUN} ${cumle}. Her yıl güncellenir.</p>`), cumle).toEqual([`${UZUN} Her yıl güncellenir.`, 1]);
    expect(await aciklamasi(`<p>Kitap sayıları.</p><p>Veri Sorumlusu. ${a}</p>`)).toEqual(["Kitap sayıları.\nVeri Sorumlusu.", 1]);
    for (const cumle of ["İletişim: Ulaşım Dairesi Başkanlığı", "İletişim (Ulaşım Dairesi Başkanlığı)", "Ulaşım Dairesi Başkanlığı, veri sorumlusu", "Yetkili Servis Listesi", "Veri Sorumlusu Birim: İzmir Büyükşehir Belediyesi", "Hemşehri İletişim Merkezi, Konak Meydanı ve çevresinde hizmet verir", "Yetkili servisler Konak Meydanı çevresindedir", "Kitabın yazar adı ve Kent Arşivi numarası"])
      expect(await aciklamasi(`<p>${UZUN} ${cumle}. Her yıl güncellenir.</p>`), cumle).toEqual([`${UZUN} ${cumle}. Her yıl güncellenir.`, null]);
  });

  test("soyadi_gorev_sozu: «Danışman», «Müdüroğlu», «Sorumlu» soyadı görev sanılıp silinmez; görev sözleri tek başına ad sayılmaz", async () => {
    for (const soyadi of ["Danışman", "Müdüroğlu", "Sorumlu", "DANIŞMAN", "Yetkili"])
      for (const cumle of [`Hazırlayan Ayşe ${soyadi}`, `Ayşe ${soyadi}, hazırlayan`, `Veri sorumlusu (Ayşe ${soyadi})`, `Ayşe ${soyadi} (Veri Sorumlusu)`, `Sorumlu Ayşe Örnek ${soyadi}`, `Danışman Ayşe ${soyadi}`, `İletişim Ayşe ${soyadi}'dır`, `Bilgi Ayşe ${soyadi} ile iletişime geçilerek alınır`])
        expect(await aciklamasi(`<p>${UZUN} ${cumle}. Her yıl güncellenir.</p>`), cumle).toEqual([`${UZUN} Her yıl güncellenir.`, 1]);
    for (const soyadi of ["Danışman", "Sorumlu"]) expect(await aciklamasi(`<p>${UZUN} Ayşe Örnek ${soyadi} ile görüşülür. Her yıl güncellenir.</p>`), soyadi).toEqual([`${UZUN} Her yıl güncellenir.`, 1]);
    for (const soyadi of ["Danışman", "Müdüroğlu", "Sorumlu"])
      for (const etiket of ["Hazırlayan: Ulaşım Dairesi", "Veri Sorumlusu"]) expect(await aciklamasi(`<p>${etiket}</p><p>Ayşe ${soyadi}</p><p>Her yıl güncellenir.</p>`), soyadi).toEqual([`${etiket}\nHer yıl güncellenir.`, 1]);
    for (const cumle of ["Sorumlu Müdür ve Danışman sayısı, iletişim numarasıyla", "Veri Sorumlusu ve İletişim Yetkilisi birimleri", "Proje Danışman sayısı", "Sorumlu Müdür", "Sorumlu Müdür Yardımcısı sayısı", "Veri sorumlusu Müdür", "Veri sorumlusu Ulaşım Dairesi Konak'tadır"])
      expect(await aciklamasi(`<p>${UZUN} ${cumle}. Her yıl güncellenir.</p>`), cumle).toEqual([`${UZUN} ${cumle}. Her yıl güncellenir.`, null]);
  });

  test("soyadi_gorev_sozu: etiketin altındaki «Sorumlu Müdür» satırı görev adıdır, durur", async () => {
    expect(await aciklamasi("<p>Veri Sorumlusu</p><p>Sorumlu Müdür</p><p>Ayşe Danışman</p><p>Her yıl güncellenir.</p>")).toEqual(["Veri Sorumlusu\nSorumlu Müdür\nHer yıl güncellenir.", 1]);
    expect(await aciklamasi("<p>Veri Sorumlusu</p><p>Kitap Yazar Bilgisi</p>")).toEqual(["Veri Sorumlusu\nKitap Yazar Bilgisi", null]); // sütun adı
    expect(await aciklamasi("<p>Proje Danışman</p><p>Her yıl güncellenir.</p>")).toEqual(["Proje Danışman\nHer yıl güncellenir.", null]);
  });

  test("ortak maskenin tanımadığı telefon ve e-posta yazımları da gizlenir", async () => {
    for (const [yazim, beklenen] of [
      ["0232/293 12 34", "[TELEFON]"],
      ["0232 / 2931234", "[TELEFON]"],
      ["(232) 293 12 34", "[TELEFON]"],
      ["0 (232) 293-12-34", "[TELEFON]"],
      ["(0232)/293 12 34", "[TELEFON]"],
      ["birim @ ornek.example.com", "[EPOSTA]"],
      ["birim.adi@ ornek.example.com", "[EPOSTA]"],
      ["birim[at]ornek.example.com", "[EPOSTA]"],
      ["birim (at) ornek.example.com", "[EPOSTA]"],
      ["2024/293 12 34", "2024/293 12 34"],
      ["(232) sayılı", "(232) sayılı"],
      ["3 @ 5 lira", "3 @ 5 lira"],
    ])
      expect(await aciklamasi(`<p>Ayrıntı için ${yazim} yazılır.</p>`), yazim).toEqual([`Ayrıntı için ${beklenen} yazılır.`, null]);
  });

  test("kucuk_harfli_ad: kişi etiketinin ardında cümle sonuna kadar yalnız iki üç söz varsa harfe bakılmaz; kurum sözüyle biten ve daha uzun değer durur", async () => {
    for (const satir of ["veri sorumlusu: deneme kişi", "Sorumlu kişi: deneme ikinci kişi.", "iletişim kişisi: deneme kişi", "hazırlayan: dr. deneme kişi", "Yazan: deneme kişi", "irtibat: deneme kişi", "veri sorumlusu: deneme kişi. her yıl güncellenir."])
      expect(await aciklamasi(`<p>Kitap sayıları.</p><p>${satir}</p>`), satir).toEqual(["Kitap sayıları.", 1]);
    for (const satir of ["sorumlu birim: ulaşım planlama ve raylı sistemler", "sorumlu birim: raylı sistemler", "hazırlayan: ulaşım dairesi başkanlığı", "yetkili: ilgili ilçe belediyesi", "veri sorumlusu: 30 ilçe", "hazırlayan: kütüphanelerde görevli bütün personel", "iletişim bilgileri: mahalle telefonları", "yazar: kitabın yazarı", "yetkili servis sayısı: yıllık toplam"])
      expect(await aciklamasi(`<p>Kitap sayıları.</p><p>${satir}</p>`), satir).toEqual([`Kitap sayıları.\n${satir}`, null]);
  });

  // İncelemenin kişi adı taşımayan 19 uydurma açıklaması. Boş dizge: olduğu gibi kalır.
  test.each([
    ["sorumlu birim", "<p>Otobüs duraklarının konumları.</p><p>Veri sorumlusu birim: Ulaşım Dairesi Başkanlığı</p><p>Her ay güncellenir.</p>"],
    ["kurum telefonu", "<p>Pazar yerlerinin listesi.</p><p>İletişim: 0232 293 12 00 (kurum telefonu)</p><p>Her ay güncellenir.</p>"],
    ["hazırlayan daire", "<p>Bisiklet yolları.</p><p>Hazırlayan: Ulaşım Dairesi</p><p>Koordinatlar WGS84'tür.</p>"],
    ["tek paragraf, sorumlu ortada", "<p>Bu veri seti otobüs duraklarını içerir. Sorumlu birim: Ulaşım Dairesi. Koordinatlar WGS84'tür ve her ay güncellenir.</p>"],
    ["tek paragraf, sorumlu başta", "<p>Sorumlu birim: Ulaşım Dairesi. Bu veri seti otobüs duraklarını içerir, koordinatlar WGS84'tür.</p>"],
    ["iletişim merkezi, tireli", "<p>Hemşehri İletişim Merkezi (HİM) - aylık başvuru sayıları. Başvurular konuya göre ayrılmıştır.</p>"],
    ["iletişim merkezi, iki nokta", "<p>Hemşehri İletişim Merkezi başvuruları: şikâyet, talep, bilgi. Yıllara göre verilir.</p>"],
    ["kitap yazarı", "<p>Kütüphanelerdeki kitaplar.</p><p>Yazar: kitabın yazarı</p><p>Yıl: basım yılı</p>"],
    ["yazan", "<p>Tabloda yazan değerler: metreküp. Barajların günlük doluluğudur.</p>"],
    ["yetkili servis", "<p>Yetkili servis sayısı: ilçelere göre yıllık toplam.</p>"],
    ["e-posta bülteni", "<p>E-posta bülteni aboneleri:</p><p>Aylık abone sayısı</p><p>Ayrılan abone sayısı</p>"],
    ["sorumluluk", "<p>Sorumluluk alanı: 30 ilçe.</p>"],
    ["sorumluluğundaki", "<p>Belediyenin sorumluluğundaki yollar: ana arterler.</p>"],
    ["yazarkasa", "<p>Yazarkasa verisi: günlük bilet satışları.</p>"],
    ["iletişim ortada, uzun", `<p>${UZUN} İletişim: Kütüphaneler Şubesi</p><p>Her yıl güncellenir.</p>`],
    ["br'li", "Otopark doluluk oranları.<br>Hazırlayan: Otopark Şubesi<br>Sıklık: günlük"],
    ["kuruma e-posta", "<p>Durak verisi.</p><p>Sorularınız için <a href='mailto:bilgi@ornek.example.com'>bize yazın</a>.</p><p>Her ay güncellenir.</p>"],
    // Bunlar incelemenin değildir: yer adı ve başlık biçimindeki söz.
    ["yetkili servis, yer adıyla", "<p>Yetkili servis sayısı: Konak 5, Bornova 7.</p>"],
    ["sorumluluk ve yazarkasa, yer adıyla", "<p>Sorumluluk alanı: Konak Meydanı ve çevresi.</p><p>Yazarkasa verisi: Konak Meydanı.</p>"],
    ["etiketsiz başlık", "<p>Bisiklet Yolları, duraklar ve parklar.</p>"],
    ["etiketten sonra başlık biçiminde başlayan cümle", "<p>Hazırlayan: Ulaşım Dairesi</p><p>Bisiklet Yolları haritada gösterilir.</p>"],
    ["sütun listesi", "<p>Sütunlar: kitap adı, yazar, yayınevi</p>"],
  ])("kisisiz_aciklama_durur: %s", async (_ad, aciklama) => {
    const duz = aciklama.replace(/<a [^<>]*>[^<]*<\/a>/g, "[EPOSTA]").replace(/<\/p><p>|<br>/g, "\n").replace(/<[^<>]*>/g, "").replace("0232 293 12 00", "[TELEFON]");
    expect(await aciklamasi(aciklama)).toEqual([duz, null]);
  });

  test("kisisiz_aciklama_durur: çıplak «İletişim:» altında yalnız etiketin kendisi gider", async () => {
    expect(await aciklamasi("<p>Pazar yerlerinin listesi.</p><p>İletişim:</p><p>Zabıta Dairesi Başkanlığı</p><p>Veriler her ay güncellenir ve ilçelere göre ayrılmıştır.</p><p>Koordinatlar WGS84'tür.</p>")).toEqual([
      "Pazar yerlerinin listesi.\nZabıta Dairesi Başkanlığı\nVeriler her ay güncellenir ve ilçelere göre ayrılmıştır.\nKoordinatlar WGS84'tür.",
      1,
    ]);
  });

  test("dusen_aciklama_soylenir: verilmeyen açıklamaya «yazmıyor» denmez; «sorumluluk» kişi satırı değildir", async () => {
    const oku = async (aciklama: string): Promise<string> => (await duzen(html(sayfa({ aciklama }))).getir("otopark")).metin.split("\n\n")[0]!;
    expect(await oku(`<p>Veri sorumlusu: ${ADLAR[0]}</p>`)).toBe("Açıklama kişi bilgisi taşıyabildiği için verilmedi; resmî sayfaya bakın.");
    expect(await oku("<p>Sorumluluk sahaları: Örnekköy, Denemeköy.</p>")).toBe("Sorumluluk sahaları: Örnekköy, Denemeköy.");
    expect(await oku("<p> </p>")).toBe("Sayfada açıklama yazmıyor.");
  });

  test("dosyanın bağlantısı: yasak yola, e-posta taşıyan ve http(s) olmayan adrese gidilmez, dosyanın sayfası verilir", async () => {
    for (const adres of [`${KOK}/api/3/action/datastore_search?id=1`, "/api/3/x", "http://veri.ornekova.example.com/api/3/x", "https://veri.ornekova.example.com./api/3/x", "/tr/api/3/x", "/%61pi/3/x", "/API/3/x", "/%zz/x", `https://a.example.com/?k=${KISILER[2]}`, "https://a.example.com/?k=a%40b.example.com", `https://ad:x@a.example.com/`, "ftp://a.example.com/x", "javascript:alert(1)", null]) {
      const b = await duzen(html(sayfa({ dosyalar: dosya("Liste", "CSV", adres) }))).getir("otopark");
      expect(b.metin, String(adres)).toContain(`\n- Liste (CSV): ${KOK}/dataset/otopark/resource/CSV-1`);
    }
  });

  test("satırı okunamayan dosya varsa uyarılır, belge saklanmaz", async () => {
    const b = await duzen(html(sayfa({ dosyalar: DOSYALAR.replace("resource-item", "kaynak") }))).getir("otopark");
    expect(b.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(saklanabilirMi("ornek_portal", "getir", b, true)).toBe(false);
  });

  test("bağlantısız lisans da okunur", async () => {
    const b = await duzen(html(sayfa().replace(/<a [^<>]*rel="dc:rights">([^<]*)<\/a>/, '<span property="dc:rights">Açık Veri Lisansı</span>'))).getir("otopark");
    expect(b.kunye).toMatchObject({ bilgi: { lisans: "Açık Veri Lisansı" } });
  });

  test("gün yalnız kendi satırından okunur: «Veri Güncelleme Sıklığı» gün değildir", async () => {
    const ek = satir("Veri Güncelleme Sıklığı", "aylık");
    expect((await duzen(html(sayfa({ ek }))).getir("otopark")).kunye).toMatchObject({ tarih: "2026-11-03" });
    expect((await duzen(html(sayfa({ ek }).replace("Son Güncelleme Tarihi", "Son"))).getir("otopark")).kunye).toMatchObject({ tarih: null });
  });

  test("yazmayan alan boş kalır, uydurulmaz", async () => {
    const yalin = sayfa({ aciklama: "", dosyalar: '<p class="empty">Bu veri setinde veri yok</p>' }).replace(/<h2 class="module-heading"><i class="fa fa-building-o">[\s\S]*?<\/section>/, "").replace(/<section class="module module-narrow module-shallow license">[\s\S]*?<\/section>/, "").replace(/<section class="tags">[\s\S]*?<\/section>/, "").replace(/<section class="additional-info">[\s\S]*?<\/section>/, "");
    const b = await duzen(html(yalin)).getir("otopark");
    expect(b.kunye).toMatchObject({ tarih: null, bilgi: {} });
    expect(b.metin).toBe("Sayfada açıklama yazmıyor.\n\nDosya: sayfada dosya yazmıyor.");
  });

  test("küme sayfası olmayan yanıt belge sayılmaz", async () => {
    const dosyasiz = sayfa().replace('id="dataset-resources"', "");
    for (const y of ["<html><body><article class='module'><h1>Bakım çalışması</h1></article></body></html>", dosyasiz, sayfa({ baslik: "" }), sayfa().replace('<article class="module">', "<article>"), sayfa({ dosyalar: DOSYALAR.replaceAll("resource-item", "kaynak") })]) expect(await hata(duzen(html(y)).getir("otopark"))).toEqual(["ayristirma_kaymasi", "kume_sayfasi_okunamadi"]);
    expect((await hata(duzen(html("yok", 404)).getir("otopark")))[0]).toBe("http_404");
  });

  test("kişi listesi olan küme kimliğiyle de açılmaz; bozuk kimlikle istek gitmez", async () => {
    const { getir, ag } = duzen(html(sayfa()));
    expect(await hata(getir("meclis-uyeleri"))).toEqual(["indeks_yok", "kisi_listesi_verilmiyor"]);
    for (const ad of ["../api/3", "otopark/history", "Otopark", "otopark?x=1"]) expect(await hata(getir(ad)), ad).toEqual(["ayristirma", "gecersiz_kimlik"]);
    expect(ag.cagri).toBe(0);
  });
});

test("api_adresine_istek_yok: yönlendirme izlenmez, yalnız iki yola istek gider", async () => {
  for (const hedef of [`${KOK}/api/3/action/package_list`, `${KOK}/user/login`]) {
    const d = duzen(() => yonlendir(302, hedef));
    expect((await hata(d.ara()))[1]).toBe("cok_fazla_yonlendirme");
    expect((await hata(d.getir("otopark")))[1]).toBe("cok_fazla_yonlendirme");
    expect(d.ag.istekler.map((i) => new URL(i.url).pathname)).toEqual(["/sitemap.xml", "/dataset/otopark"]);
  }
});

test("süre boyla doğru orantılıdır", async () => {
  for (const birim of ['<li class="resource-item">', '<a class="heading">', '<th class="dataset-label">', "<div class=", '<section id="dataset-resources">', "<h1>"]) {
    const bas = performance.now();
    await duzen(html(sayfa({ dosyalar: birim.repeat(400_000 / birim.length) }))).getir("otopark").catch(() => undefined);
    expect(performance.now() - bas, birim).toBeLessThan(5_000);
  }
});

test("açıklamanın süresi de: 200.000 karakterlik kötü girdi", async () => {
  const POSTA = '<a href="mailto:x">';
  const birimler = [`${POSTA}a</a>`, POSTA, `${POSTA}<b>`, '<a "', "<a ", "<a href='&#", '<a href="&#109;x">a</a>', '<a href="/x">', "<a>", "</a", "<br> ", "<br>&nbsp;", "<p> ", "<p", "İlgili kişi:<br>a<br>", "İlgili kişi:<br>Aa Bb: c<br>", "iletişim ", "iletişim: ", "sorumlu: aa bb ", "İletişim-", "yetkili kişi ", "Sorumlu Aa Bb ", "Sorumlu ", "Sorumlu Müdür ", "sorumlu Aa ", "Aa sorumlusu ", "Müdüroğlu ", "0232/", "(232) ", "a @ ", "a@", "\u00AD", "Hazırlayan ", "Hazırlayan Aa Bb ", "Veri sorumlusu: Aa Bb. ", "Aa Bb. ", ".", ". ", "sorumlu", "Aa ", "a:", "-", " ", "\uE000"];
  for (const birim of birimler)
    for (const aciklama of [birim.repeat(200_000 / birim.length), `${POSTA}${birim.repeat(200_000 / birim.length)}`]) {
      const bas = performance.now();
      await duzen(html(sayfa({ aciklama }))).getir("otopark").catch(() => undefined);
      expect(performance.now() - bas, birim).toBeLessThan(1_500);
    }
});

// --- kayıtlı portallar -------------------------------------------------------------------------------------------------------

const PORTALLAR = [["izmir_acik_veri", "acikveri.bizizmir.com", "İzmir Büyükşehir Belediyesi"]] as const;
type Kaynak = { durum: string; hiz: { istek: number; saniye: number }; veri: VeriAyari; kanarya: { islem: string; govde: Record<string, unknown>; beklenen_en_az: number } };

describe.each(PORTALLAR)("%s", (kaynak, host, kurum) => {
  afterEach(() => void vi.restoreAllMocks());
  const m = (manifestler.kaynaklar as unknown as Record<string, Kaynak>)[kaynak]!;
  const adaptor = adaptorBul(kaynak)!;
  const kok = `https://${host}`;
  const harita = (): Response => xml(...Array.from({ length: 30 }, (_, i) => adres(`${kok}/dataset/ornek-kume-${i}`)));

  test("robots aralığına uyar; kanarya sağlıklı, alanları kendi çıktısındandır", async () => {
    expect(m.hiz.saniye / m.hiz.istek).toBeGreaterThanOrEqual(10); // robots.txt: Crawl-Delay 10
    const { istemci } = istemciYap(kaynak as never, harita());
    const veri = AramaSonucu.parse(await adaptor.islemler[m.kanarya.islem]!(istemci, m.kanarya.govde));
    const beklenen = kanaryaBeklenenAlanlar(kaynak, m.kanarya.govde);
    expect(turetilenAlanlar(veri)).toEqual(beklenen);
    expect(kanaryaSonucuNedenli(kaynak, m.kanarya.beklenen_en_az, { tamam: true, veri }, Date.UTC(2026, 11, 26), beklenen)).toMatchObject({ sonuc: { durum: "saglikli" }, neden: null });
  });

  test("atif: araçtan geçen her yanıtta; liste → kimlik → künye ve dosyalar", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const kayitlar = structuredClone(manifestler) as Manifestler;
    Object.assign((kayitlar.kaynaklar as unknown as Record<string, Kaynak>)[kaynak]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
    const ag = sahteAg((i) => (i.url.endsWith("/sitemap.xml") ? harita() : i.url.endsWith("-29") ? html("yok", 404) : html(sayfa())));
    const ctx = {
      env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined } },
      manifestler: kayitlar,
      bekci: () => ({
        cagir: async (i: CagriIstegi) => (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: kayitlar as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
        durum: async () => ({ devre: "kapali", son_kanarya: {} }),
      }),
      arkaPlan: () => undefined,
      arsiv: null,
    } as unknown as AracBaglami;
    const sor = async (girdi: Record<string, unknown>): Promise<Zarf> => Zarf.parse((await resmiVeri({ kaynak, ...girdi }, ctx)).structuredContent);

    const liste = await sor({ sorgu: "örnek küme", sayfa: 2 });
    expect(liste).toMatchObject({ durum: "sonuc_var", toplam: 30, uyari: [] });
    expect(liste.sonuclar[0]).toMatchObject({ kimlik: `${kaynak}:ornek-kume-20`, kurum, resmi_link: `${kok}/dataset/ornek-kume-20` });
    const kume = await sor({ kimlik: "ornek-kume-20" });
    expect(kume.belgeler[0]).toMatchObject({ kunye: { kaynak, kurum, baslik: "Otopark & Doluluk Verileri" }, metin: expect.stringContaining("(CSV): https://") });
    kisisiz(kume);
    const yanitlar = [liste, kume, await sor({ sorgu: "vapur" }), await sor({ sayfa: 3 }), await sor({ kimlik: "ornek-kume-29" }), await sor({ kimlik: "meclis-uyeleri" })];
    expect(yanitlar.map((z) => z.durum)).toEqual(["sonuc_var", "sonuc_var", "kaynak_erisilemedi", "kaynak_erisilemedi", "kaynak_erisilemedi", "kaynak_erisilemedi"]);
    for (const z of yanitlar) expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["Hukuki dayanak değildir; açık veri kümesidir.", expect.stringMatching(`^Atıf: Kaynak: ${kurum} Açık Veri Portalı, CC BY 4\\.0`)]));
    // Liste, arama ve boş arama nerede arandığını ve ne yapılacağını söyler; boş arama «yok» demez.
    for (const z of [await sor({}), liste, yanitlar[2]!]) {
      const kapsam = z.sorgu_yorumu.notlar.find((n) => n.startsWith("kapsam: "));
      for (const soz of ["yalnız kümelerin kısa adında", "sorgusuz", "kimliği açın", "son değiştiği gün"]) expect(kapsam, soz).toContain(soz);
    }
    const suzulmemis = await sor({ sorgu: "İzmir Büyükşehir Belediyesi" });
    expect(suzulmemis).toMatchObject({ toplam: 30, uyari: ["filtre_yok_sayildi"] });
    expect(suzulmemis.sorgu_yorumu.notlar).toContainEqual(expect.stringMatching(/liste süzülmeden verildi/));
    expect(yanitlar[2]).toMatchObject({ sebep: "indeks_yok", toplam: null, agent_action_hint: "proceed_with_caveat" });
    expect(new Set(ag.istekler.map((i) => new URL(i.url).pathname))).toEqual(new Set(["/sitemap.xml", "/dataset/ornek-kume-20", "/dataset/ornek-kume-29"]));
  });
});
