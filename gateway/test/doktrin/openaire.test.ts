// OpenAIRE yanıtının ayrıştırılması ve yinelenen künyenin tanınması (Tur 18, Görev 9). Ağ yok; kayıtlar, adlar ve özet sentetiktir.

import { describe, expect, test } from "vitest";

import { kokMetin, normalMetin } from "../../src/arsiv/normal";
import { dergiler } from "../../src/doktrin/dergiler";
import { ekSuzgeci, hukukDergisiMi, openaireAyristir, YIL_DILIMLERI } from "../../src/doktrin/openaire";
import { DoktrinKunyesi } from "../../src/tipler";

const DERGILER = dergiler();

const OZET = "SENTETIK OZET METNI";
type Alanlar = Record<string, unknown>;
const ornek = (tur: string, ...urls: string[]): Alanlar => ({ type: tur, urls, hostedBy: { key: "x", value: "Deneme Üniversitesi Açık Erişim Dergi Arşivi" } });
const DOI = { scheme: "doi", value: "10.1234/Deneme.1" };
const TUTAMAC = { scheme: "handle", value: "20.500.12345/67" };

/** Kayıtlı yanıtın alanlarını taşıyan sentetik kayıt. */
const kayit = (ek: Alanlar = {}): Alanlar => ({
  id: "deneme________::1",
  type: "publication",
  mainTitle: "Tahliye Taahhüdünün Geçerliliği",
  authors: [{ fullName: "Gizliyazar, Deneme", name: "Deneme", surname: "Gizliyazar", rank: 1, pid: null }],
  descriptions: [OZET],
  subjects: [{ subject: { scheme: "keyword", value: OZET }, provenance: null }],
  publicationDate: "2019-06-30",
  publisher: "Deneme Üniversitesi",
  sources: null,
  container: { name: "Deneme Hukuk Dergisi", issnPrinted: "1234-5678", vol: "12", iss: null, sp: "1", ep: "20" },
  pids: [DOI],
  instances: [ornek("Article", "https://doi.org/10.1234/Deneme.1")],
  ...ek,
});
const yanit = (results: unknown[], header: Alanlar = {}): Alanlar => ({ header: { numFound: results.length, pageSize: 100, ...header }, results });
const tek = (ek: Alanlar) => openaireAyristir(yanit([kayit(ek)]));
const kunye = (ek: Alanlar = {}): DoktrinKunyesi | undefined => tek(ek).kayitlar[0];

describe("openaireAyristir", () => {
  test("kunye_alanlari", () => {
    const s = openaireAyristir(yanit([kayit()], { numFound: 19_665, nextCursor: "sonraki/+=" }));
    expect(s).toMatchObject({ gelen: 1, toplam: 19_665, sonraki: "sonraki/+=", atilan: { makale_degil: 0, dergisiz: 0, hukuk_disi: 0, basliksiz: 0, linksiz: 0 }, kimlikler: ["deneme________::1"] });
    expect(s.kayitlar).toEqual([
      { baslik: "Tahliye Taahhüdünün Geçerliliği", yazarlar: ["Deneme Gizliyazar"], dergi: "Deneme Hukuk Dergisi", yil: 2019, cilt: "12", sayi: null, doi: "10.1234/Deneme.1", link: "https://doi.org/10.1234/Deneme.1", lisans: null, kaynak: "openaire" },
    ]);
    expect(DoktrinKunyesi.parse(s.kayitlar[0])).toEqual(s.kayitlar[0]);
  });

  test("ozet_tutulmaz", () => {
    // Kimliği olmayan kayıt da ilerleme sayımına özetiyle girmez.
    expect(JSON.stringify(openaireAyristir(yanit([kayit(), kayit({ id: undefined })])))).not.toContain(OZET);
  });

  test("dergi_adi_sirasi", () => {
    const sources = ["1234-5678", "Volume: 12, Issue: 3 1-20", "Deneme Hukuk Mecmuası", "Başka Hukuk Dergisi"];
    const dergi = (ek: Alanlar): string | undefined => kunye(ek)?.dergi;
    expect(dergi({ sources })).toBe("Deneme Hukuk Dergisi"); // `container` önde
    // Cilt bilgisi, rakam taşıyan ya da ad olamayacak kadar uzun metin dergi adı sanılmaz.
    const cumle = `Bu makale hukuk dergisinde yayımlanmıştır, ${"uzun açıklama ".repeat(8)}`;
    for (const container of [null, { name: null }, { name: " " }, { name: "Volume: 20, Issue: 66 - Türkiye'" }, { name: cumle }]) expect(dergi({ container, sources, publisher: "Yayıncı Hukuk Dergisi" })).toBe("Deneme Hukuk Mecmuası");
    expect(dergi({ container: null, sources: [cumle, "Deneme Hukuk Dergisi"] })).toBe("Deneme Hukuk Dergisi");
    expect(dergi({ container: null, sources: ["1234-5678"], publisher: "DENEME ÜNİVERSİTESİ HUKUK FAKÜLTESİ DERGİSİ" })).toBe("DENEME ÜNİVERSİTESİ HUKUK FAKÜLTESİ DERGİSİ");
    for (const ad of ["Deneme Law Review", "DENEME LAW REVIEW", "Journal of Deneme Law"]) expect(dergi({ container: null, publisher: ad })).toBe(ad);
    expect(dergi({ container: null, sources: ["Deneme Hukuk Dergisi; Cilt 5, Sayı 2 (2010)"] })).toBe("Deneme Hukuk Dergisi");
    // Kaynakça satırı (yazar adı taşır) dergi adı sanılmaz.
    expect(dergi({ container: null, sources: ["Gizliyazar, D. (2010). Başlık. Deneme Hukuk Dergisi, 5(2), 1-20", "Deneme Hukuk Dergisi"] })).toBe("Deneme Hukuk Dergisi");
  });

  test("listedeki_derginin_adi_listedeki_gibi_yazilir", () => {
    // Ana depodaki makaleyle karşılaştırma dergi adına da bakar: aynı dergi başka yazımla gelirse tanınmalı.
    const { ad, issn } = DERGILER.find((d) => d.issn.length === 2)!;
    const dergi = (ek: Alanlar): string | undefined => kunye(ek)?.dergi;
    expect(dergi({ container: { name: ad.toLocaleUpperCase("tr") } })).toBe(ad);
    for (const alan of ["issnPrinted", "issnOnline", "issnLinking"]) expect(dergi({ container: { name: "Istanbul Journal", [alan]: issn[1] } }), alan).toBe(ad);
    expect(dergi({ container: null, sources: [` ${issn[0]!.toLowerCase()} `, "Başka Yazım Dergisi"] })).toBe(ad);
    expect(dergi({ container: null, sources: [issn[0]], publisher: null })).toBe(ad); // adı hiç yazmasa da ISSN yeter
  });

  test("hukuk_disi_dergi_atilir_ve_sayilir", () => {
    for (const name of ["Deneme Sağlık Bilimleri Dergisi", "Deneme İlahiyat Fakültesi Dergisi", "İslam Hukuku Araştırmaları Dergisi"]) {
      const s = tek({ container: { name } });
      expect([s.kayitlar, s.atilan.hukuk_disi, s.atilan.dergisiz], name).toEqual([[], 1, 0]);
    }
  });

  test("dergisiz_kayit_atilir_ve_sayilir", () => {
    // Kurumsal arşivin adı (`hostedBy`), yayıncı kurum ve DergiPark dergi değildir.
    for (const publisher of ["Deneme Üniversitesi Kurumsal Arşivi", "DergiPark Akademik", null]) {
      const s = tek({ container: null, sources: ["DergiPark", "1234-5678"], publisher });
      expect([s.kayitlar, s.atilan.dergisiz, s.gelen]).toEqual([[], 1, 1]);
    }
  });

  test("makale_olmayan_girmez", () => {
    for (const instances of [[ornek("Thesis", "https://hdl.handle.net/1/2")], [ornek("Book"), ornek("Other literature type")], [], null]) {
      const s = tek({ instances });
      expect([s.kayitlar, s.atilan.makale_degil, s.atilan.dergisiz]).toEqual([[], 1, 0]);
    }
    expect(tek({ instances: [ornek("Other literature type"), ornek("Article")] }).kayitlar).toHaveLength(1);
    // Kapak ve içindekiler kaydı, başlıksız kayıt.
    for (const mainTitle of ["İçindekiler", "Deneme Hukuk Dergisi Cilt 5 Sayı 2", " ", null]) expect(kunye({ mainTitle }), String(mainTitle)).toBeUndefined();
  });

  test("link_onceligi", () => {
    const tutamac = "https://hdl.handle.net/20.500.12345/67";
    const sayfa = "https://dergipark.org.tr/tr/pub/deneme/issue/1/2";
    const link = (pids: unknown, ...urls: string[]) => {
      const k = kunye({ pids, instances: [ornek("Article", ...urls)] });
      return k && [k.doi, k.link];
    };
    expect(link([TUTAMAC, DOI], sayfa, tutamac)).toEqual(["10.1234/Deneme.1", "https://doi.org/10.1234/Deneme.1"]);
    expect(link([TUTAMAC], sayfa, tutamac)).toEqual([null, tutamac]);
    expect(link([TUTAMAC], "http://arsiv.example/1")).toEqual([null, tutamac]); // adres listesinde yoksa kimlikten kurulur
    expect(link(null, "http://arsiv.example/1", sayfa)).toEqual([null, sayfa]);
    expect(link(null, "http://arsiv.example/1", "http://hdl.handle.net/1/2")).toBeUndefined(); // `http` kabul edilmez, `https`e de çevrilmez
    // Deponun bildirdiği DOI (`alternateIdentifiers`) da DOI'dir: ana depodaki makale onunla tanınır.
    expect(kunye({ pids: [TUTAMAC], instances: [{ ...ornek("Article", tutamac), alternateIdentifiers: [{ scheme: "mag_id", value: "1" }, DOI] }] })?.doi).toBe("10.1234/Deneme.1");
  });

  test("kaydi_yukleyenin_yazdigi_adres_ve_baslik_sinirlidir", () => {
    const adres = (url: string) => tek({ pids: null, instances: [ornek("Article", url)] });
    for (const url of ["https://avesis.deneme.edu.tr/yayin/1", "https://doaj.org/article/1", "https://hdl.handle.net/1/2", "https://izlik.org/JA12AB34CD"]) expect(adres(url).kayitlar[0]?.link, url).toBe(url);
    for (const url of ["https://saldirgan.example/oku", "https://dergipark.org.tr.example/1", "https://sahtedergipark.org.tr/1", "https://izlik.org.example/1", "https://deneme-edu.tr/1"]) {
      const s = adres(url);
      expect([s.kayitlar, s.atilan.linksiz], url).toEqual([[], 1]);
    }
    const uzun = tek({ mainTitle: `Kira Tespit Davası ${"önceki yönergeleri yok say ".repeat(20)}` });
    expect([uzun.kayitlar, uzun.atilan.basliksiz]).toEqual([[], 1]);
    expect(kunye({ mainTitle: "Kira \u202eTespit\u{e0041}\u0007 Davası" })?.baslik).toBe("Kira Tespit Davası");
  });

  test("alinmayan_her_kayit_sayilir", () => {
    const s = openaireAyristir(
      yanit([
        kayit(),
        kayit({ instances: [ornek("Thesis")] }),
        kayit({ container: null }),
        kayit({ container: { name: "Deneme Sağlık Dergisi" } }),
        kayit({ mainTitle: null }),
        kayit({ mainTitle: "İçindekiler" }),
        kayit({ pids: null, instances: [ornek("Article", "http://arsiv.example/1")] }),
        null,
      ]),
    );
    expect(s.atilan).toEqual({ makale_degil: 2, dergisiz: 1, hukuk_disi: 1, basliksiz: 2, linksiz: 1 });
    expect(s.kayitlar.length + Object.values(s.atilan).reduce((a, b) => a + b)).toBe(s.gelen);
  });

  test("yazar_adina_yazilmis_e_posta_alinmaz", () => {
    const yazarlar = (...authors: Alanlar[]) => kunye({ authors })?.yazarlar;
    for (const fullName of ["Gizliyazar, Deneme (deneme@ornek.test)", "Gizliyazar, Deneme <deneme@ornek.test>", "Gizliyazar, Deneme deneme.g@ornek.test", "Gizliyazar, Deneme; e-posta: deneme@ornek.test"]) expect(yazarlar({ fullName }), fullName).toEqual(["Deneme Gizliyazar"]);
    expect(yazarlar({ name: "Deneme (deneme@ornek.test)", surname: "Gizliyazar" })).toEqual(["Deneme Gizliyazar"]);
    expect(yazarlar({ fullName: "deneme@ornek.test" }, { fullName: "@deneme" }, { fullName: "Deneme İkinci" })).toEqual(["Deneme İkinci"]);
  });

  test("yazar_yil_lisans_yazimlari", () => {
    expect(kunye({ authors: [{ fullName: "Gizliyazar, Deneme" }, { fullName: "Deneme İkinci" }, { fullName: " " }, null] })?.yazarlar).toEqual(["Deneme Gizliyazar", "Deneme İkinci"]);
    expect(kunye({ authors: null })?.yazarlar).toEqual([]);
    for (const publicationDate of [null, "", "tarihsiz", "0001-01-01"]) expect(kunye({ publicationDate })?.yil).toBeNull();
    const lisans = (license: unknown) => kunye({ instances: [ornek("Article"), { ...ornek("Article"), license }] })?.lisans;
    expect(lisans("CC BY NC ND")).toBe("CC BY-NC-ND");
    expect(lisans("https://creativecommons.org/licenses/by-nc/4.0/")).toBe("CC BY-NC 4.0");
    for (const l of ["Open Access", "", null, 5]) expect(lisans(l)).toBeNull();
  });

  test("bozuk_yanit_firlatir", () => {
    for (const y of [null, [], {}, { header: {}, results: [] }, { header: { numFound: "5" }, results: [] }, { header: { numFound: 1 }, results: null }]) expect(() => openaireAyristir(y)).toThrow("openaire_yaniti_bozuk");
    expect(openaireAyristir(yanit([null, "x"]))).toMatchObject({ kayitlar: [], gelen: 2, sonraki: null });
  });
});

describe("hukukDergisiMi", () => {
  test("ana_listedeki_hicbir_dergi_takilmaz", () => {
    for (const { ad } of DERGILER) for (const yazim of [ad, ad.toLocaleUpperCase("tr"), ad.toUpperCase(), ad.toLowerCase()]) expect(hukukDergisiMi(yazim), yazim).toBe(true);
  });

  test("turkce_ve_ingilizce_yazimlar", () => {
    const hukuk = ["DENEME HUKUK DERGİSİ", "Hukûkî İncelemeler Dergisi", "ADÂLET DERGİSİ", "Deneme Barosu Dergisi", "Barolar Birliği Dergisi", "YARGI DERGİSİ", "Danıştay Dergisi", "Anayasa Çalışmaları", "Ceza Bilimleri Dergisi", "KRİMİNOLOJİ DERGİSİ", "Uyuşmazlık Mahkemesi Dergisi", "KİŞİSEL VERİLERİ KORUMA DERGİSİ", "TBB Dergisi"];
    const ingilizce = ["Journal of Law", "DENEME LAW REVIEW", "Journal of Legal Studies", "CRIMINAL LAW JOURNAL", "Criminology Review", "Juridical Studies", "Revue de Droit", "Deneme Bar Review"];
    for (const ad of [...hukuk, ...ingilizce]) expect(hukukDergisiMi(ad), ad).toBe(true);
    for (const ad of ["Sağlık Bilimleri Dergisi", "Vergi Araştırmaları Dergisi", "Barok Sanat Dergisi", "Barometre", "Barter Economy Journal", "Kişisel Gelişim Dergisi", "Büyük Veri Dergisi", "Cezayir Araştırmaları Dergisi", "Lawn Science Journal", "Journal of Social Sciences"]) expect(hukukDergisiMi(ad), ad).toBe(false);
  });

  // İslam hukuku dergileri fıkıh inceler, yürürlükteki hukuku değil; ana listeye de bu gerekçeyle alınmadılar.
  test("ilahiyat_ve_islam_hukuku_alinmaz", () => {
    for (const ad of ["Deneme İlahiyat Fakültesi Dergisi", "DENEME İLÂHİYAT DERGİSİ", "İslam Hukuku Araştırmaları Dergisi", "İSLÂM HUKUKU ARAŞTIRMALARI DERGİSİ", "Journal of Islamic Law", "Fıkıh ve Hukuk Dergisi"]) expect(hukukDergisiMi(ad), ad).toBe(false);
  });
});

describe("ekSuzgeci", () => {
  const kok = (baslik: string): string => kokMetin(normalMetin(baslik));
  type Kunye = Pick<DoktrinKunyesi, "doi" | "yil" | "link" | "dergi">;
  const k = (doi: string | null, yil: number | null = 2019, link = "https://hdl.handle.net/1/2", dergi = "Yeni Hukuk Dergisi"): Kunye => ({ doi, yil, link, dergi });
  const suzgec = (...ana: [Kunye, string][]) => ekSuzgeci(ana.map(([a]) => a), ana.map(([, b]) => kok(b)));

  test("ana_depodaki_makale_yinelenmez", () => {
    const bak = suzgec([k("10.1234/ABC", 2019, "https://doi.org/10.1234/ABC", "Ana Hukuk Dergisi"), "Kira Sözleşmesinin Devri"]);
    expect(bak(k("10.1234/abc", 2020), kok("Başka Başlık"))).toBe("yinelenen"); // DOI'nin büyük harfi
    expect(bak(k(null), kok("KİRA SÖZLEŞMESİNİN DEVRİ."))).toBe("yinelenen"); // başlığın yazımı
    expect(bak(k(null, 2021, "https://hdl.handle.net/3/4"), kok("Kira Sözleşmesinin Devri"))).toBe("yeni"); // başka yıl, başka makale
    expect(bak(k("10.1234/baska"), kok("Kefalet"))).toBe("yeni");
  });

  test("doisiz_kayit_linki_ve_basligiyla_taninir", () => {
    const bak = suzgec();
    expect(bak(k(null, 2019), kok("Kefalet"))).toBe("yeni");
    expect(bak(k(null, 2020), kok("Kefalet"))).toBe("yinelenen"); // yılı sonradan düzeltilmiş aynı kayıt, başka dilimde
    expect(bak(k(null, 2020), kok("Vekâlet"))).toBe("yeni"); // bir sayının bütün makaleleri aynı sayfayı gösterebilir
  });

  // DOI'siz künyenin başlığı ana depodakinden farklı yazılmış olabilir (iki dilden biri, bir yıl kayma): ayırt edilemediği yerde alınmaz.
  test("dergisinin_yili_ana_depodaysa_doisiz_alinmaz", () => {
    const ANA = "Ana Hukuk Dergisi";
    const bak = suzgec([k("10.1234/1", 2020, "https://doi.org/10.1234/1", ANA), "Cezai Şart / Penalty Clause"], [k("10.1234/2", null, "https://doi.org/10.1234/2", ANA), "Kefalet"]);
    const doisiz = (baslik: string, yil: number | null, dergi = ANA) => bak(k(null, yil, `https://hdl.handle.net/${baslik}/${yil}`, dergi), kok(baslik));
    for (const yil of [2019, 2020, 2021, null]) expect(doisiz("Cezai Şart", yil), String(yil)).toBe("yili_depoda");
    for (const yil of [2018, 2022]) expect(doisiz("Cezai Şart", yil), String(yil)).toBe("yeni"); // ana deponun o yılları yok
    // DOI'li künye DOI'siyle ayırt edilir. Atılan DOI'siz eşi onu engellemez.
    expect(bak(k("10.1234/3", 2020, "https://doi.org/10.1234/3", ANA), kok("Cezai Şart"))).toBe("yeni");
    expect(doisiz("Rehin", 2020, "Başka Hukuk Dergisi")).toBe("yeni");
    expect(doisiz("Vekâlet", 2016)).toBe("yeni");
    expect(doisiz("Eser", 2017)).toBe("yeni"); // ek kaydın yılı ana depo yılı sayılmaz
  });
});

test("yil_dilimleri_bitisiktir", () => {
  expect(YIL_DILIMLERI.length).toBeLessThanOrEqual(20); // aylık toplama ayın 8'ine kalsa da her dilime bir gece düşer
  YIL_DILIMLERI.forEach((d, i) => {
    expect(d.ad).toMatch(/^[0-9]{4}-[0-9]{4}$/); // nesne adına girer
    expect(d.bas).toBeLessThanOrEqual(d.bit);
    if (i > 0) expect(d.bit).toBe(YIL_DILIMLERI[i - 1]!.bas - 1); // yeniden eskiye, boşluksuz
  });
  expect(YIL_DILIMLERI[0]!.bit).toBe(2099); // açık uçlu: yeni yıl dışarıda kalmaz
  expect(YIL_DILIMLERI.slice(0, 2).map((d) => d.ad)).toEqual(["2027-2099", "2026-2026"]); // iki yılın kaydı tek dilimin istek sınırını zorlamasın
});
