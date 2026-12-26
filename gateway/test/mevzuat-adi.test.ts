// Mevzuat adı eşleştirmesi ve şapkalı ad (şerit A, N-3): src/mevzuat-adi.ts. Saf mantık: Node ortamında koşar, ağ yok.
//
// Ölçüm (docs/olcum/2026-12-22-kaynak-sorgu-dili.md §2a): kaynak mevzuat adında `â î û`yu ayrı harf sayar; şapka taşıyabilecek sözcükler ifadeden çıkarılınca belge ilk sırada gelir.

import { describe, expect, test } from "vitest";

import { aramaIfadesi } from "../src/arama-ifadesi";
import { KANUN_ADLARI } from "../src/kanun-adlari";
import { adiTutuyor, adOku, ayriKanunlar, aranmayanNumaralar, ikinciArama, islecli, kanunNosuOlabilir, karsilanmayanKanunlar, kendiNosuTutuyor, numarayiDenetle, yazimOnerisi } from "../src/mevzuat-adi";
import type { MevzuatKunye } from "../src/tipler";

const temiz = (metin: string): string => aramaIfadesi(metin, { kip: "temizle", alan: "ifade" }).ifade;
const ikinci = (metin: string) => ikinciArama(metin, temiz(metin));
const tutuyor = (ad: string, ifade: string): boolean => adiTutuyor(ad, temiz(ifade));

describe("ikinciArama: şapka taşıyabilecek sözcükler çıkarılır", () => {
  test.each([
    ["Cezai Konularda Uluslararası Adli İş Birliği Kanunu", ["Cezai", "Adli"], "Konularda Uluslararası İş Birliği Kanunu"], // 6706
    ["Adli Sicil Kanunu", ["Adli"], "Sicil Kanunu"], // 5352
    ["Sınai Mülkiyet Kanunu", ["Sınai"], "Mülkiyet Kanunu"], // 6769
    ["Milli Eğitim Bakanlığı Özel Öğretim Kurumları Yönetmeliği", ["Milli"], "Eğitim Bakanlığı Özel Öğretim Kurumları Yönetmeliği"],
    ["CEZAİ KONULARDA ADLİ İŞ BİRLİĞİ", ["CEZAİ", "ADLİ"], "KONULARDA İŞ BİRLİĞİ"],
    ["5352 sayılı Adli Sicil Kanunu'nun", ["Adli"], "5352 sayılı Sicil Kanunu"],
    ["mahkumların nakli yönetmeliği", ["mahkumların"], "nakli yönetmeliği"], // sözlükte `mahkum` var, bu çekimi yok
    ["Türkiye Cumhuriyeti Hükümeti ile Etiyopya", ["Hükümeti"], "Türkiye Cumhuriyeti ile Etiyopya"], // 7453 `HÜKÛMETİ` kayıtlı
    ["Türkiye Cumhuriyeti Hükûmetine Yetki", ["Hükümetine"], "Türkiye Cumhuriyeti Yetki"],
    ["Türkiye Cumhuriyeti Hükümetine Yetki", ["Hükümetine"], "Türkiye Cumhuriyeti Yetki"], // yönelme eki gövdeden atılmaz: biçimin kendisi sözlükte
    ["Hükümet Konakları Yapımı", ["Hükümet"], "Konakları Yapımı"], // sözlükte yalnız çekimli biçimleri var
    ["Milli Savunma ve milli Eğitim Bakanlığı Protokolü", ["Milli"], "Savunma ve Eğitim Bakanlığı Protokolü"], // yinelenen sözcük notta bir kez yazılır
  ])("%s", (metin, cikan, ifade) => {
    expect(ikinci(metin)).toEqual({ cikan, ifade });
  });

  test("ajan şapkalı yazdıysa sözcük sözlükte olmasa da çıkar", () => {
    expect(ikinci("Türkiye Zirâat Odaları Birliği Kanunu")).toEqual({ cikan: ["Ziraat"], ifade: "Türkiye Odaları Birliği Kanunu" });
    expect(ikinci("Türkiye ZİRA\u0302AT Odaları Birliği Kanunu")).toEqual({ cikan: ["ZİRAAT"], ifade: "Türkiye Odaları Birliği Kanunu" });
    expect(ikinci("Türkiye Ziraat Odaları Birliği Kanunu")).toBeNull();
  });

  test("dışlanan terim olduğu gibi kalır; yalnız dışlananda geçen sözcük ikinci arama gerektirmez", () => {
    expect(ikinci('Adli Sicil Kanunu -yönetmelik -"mali tablo"')).toEqual({ cikan: ["Adli"], ifade: 'Sicil Kanunu -yönetmelik -"mali tablo"' });
    expect(ikinci("Sicil Kanunu -adli")).toBeNull();
  });

  test("tam ifade çıkan sözcükte bölünür; ajanın `+` işareti kalır", () => {
    expect(ikinci('"Adli Sicil Kanunu" arşivi')).toEqual({ cikan: ["Adli"], ifade: '"Sicil Kanunu" arşivi' });
    expect(ikinci('"Yeni Adli Sicil Kanunu"')).toEqual({ cikan: ["Adli"], ifade: 'Yeni "Sicil Kanunu"' });
    expect(ikinci("+adli +sicil +kanunu")).toEqual({ cikan: ["adli"], ifade: "+sicil +kanunu" });
  });

  test("geriye yalnız tür adı ve bağlaç kalıyorsa aranacak ifade yoktur, ama şapka olasılığı bilinir", () => {
    for (const metin of ["İskan Kanunu", "Medeni Kanunun", "İdari Usul ve Esaslar Hakkında Yönetmelik", "5543 sayılı İskan Kanunu", "Mali İlişkin 2 sayılı Tebliğ", "e-Mali Tebliğ"]) expect(ikinci(metin), metin).toMatchObject({ ifade: null });
    expect(ikinci("İskan Kanunu")!.cikan).toEqual(["İskan"]);
  });

  test("şapka taşıyabilecek aranan sözcük yoksa ikinci arama yoktur", () => {
    for (const metin of ["Türk Borçlar Kanunu", "6098", "Kişisel Verilerin Korunması Kanunu"]) expect(ikinci(metin), metin).toBeNull();
  });
});

describe("adiTutuyor: belge, aranan mevzuatın kendisi mi?", () => {
  test.each([
    ["CEZAÎ KONULARDA ULUSLARARASI ADLÎ İŞ BİRLİĞİ KANUNU", "Cezai Konularda Uluslararası Adli İş Birliği Kanunu"],
    ["CEZAÎ KONULARDA ULUSLARARASI ADLÎ İŞ BİRLİĞİ KANUNU", "uluslararası adli iş birliği"], // adın bir bölümü
    ["CEZAÎ KONULARDA ULUSLARARASI ADLÎ İŞ BİRLİĞİ KANUNU", "6706 sayılı Cezaî Konularda Uluslararası Adlî İş Birliği Kanunu"], // numara adda geçmez
    ["HÂKİMLER VE SAVCILAR KANUNU", "Hakim ve Savcılar Kanunu"],
    ["ADLİ SİCİL KANUNU", "Adli Sicil Kanununun"],
    ["ADLÎ SİCİL YÖNETMELİĞİ", "adli sicil yönetmelik"],
    ["İDARİ YARGILAMA USULÜ KANUNU", "İdari Yargılama Usul Kanunu"], // `usul` ince ek alır
    ["SUÇ GELİRLERİNİN AKLANMASININ ÖNLENMESİ HAKKINDA KANUN", "Suç Gelirlerinin Aklanmasının Önlenmesi Kanunu"],
    ["ÜST KADEME KAMU YÖNETİCİLERİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 3)", "Üst Kademe Kamu Yöneticileri Hakkında Cumhurbaşkanlığı Kararnamesi"], // parantez içi tür sayılmaz
    ["OLAĞANÜSTÜ HAL BÖLGE VALİLİĞİ İHDASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "Olağanüstü Hal Bölge Valiliği İhdası"], // tek tür: KHK
    ["ADLİ SİCİL KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "Adli Sicil Kanununda Değişiklik Yapılmasına Dair Kanun"],
    ["KANUNÎ FAİZ VE TEMERRÜT FAİZİNE İLİŞKİN KANUN", "Temerrüt Faizine İlişkin Kanun"], // `kanunî` tür adı değildir
    ["ANAYASA MAHKEMESİ KARARLARININ YAYIMLANMASI HAKKINDA KANUN", "Anayasa Mahkemesi Yayımlanması Hakkında Kanun"], // `kararlarının` da değildir
    ["ADLİ SİCİL KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "Adli Sicil Kanununda Değişiklik"], // ifade tür adıyla bitmiyor: adın kendi türü fazlalık değildir
    ["ADLÎ SİCİL KANUNU", "Adli Sicil Kanunu -yönetmelik"], // dışlanan sözcük adda aranmaz
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 538)", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 538)", "538 Sıra No'lu Vergi Usul Kanunu Genel Tebliği"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 538)", "538 no Vergi Usul Kanunu Genel Tebliği"],
    ["KAMU İHALE TEBLİĞİ (TEBLİĞ NO: 2012/4)", "Kamu İhale Tebliği (Tebliğ No: 2012/4)"],
    ["ÜST KADEME KAMU YÖNETİCİLERİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 3)", "Üst Kademe Kamu Yöneticileri Hakkında Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 3)"],
  ])("tutar: %s ← %s", (ad, ifade) => {
    expect(tutuyor(ad, ifade)).toBe(true);
  });

  test.each([
    ["TÜRK MEDENİ KANUNUNUN YÜRÜRLÜĞÜ VE UYGULAMA ŞEKLİ HAKKINDA KANUN", "Türk Medeni Kanunu"],
    ["ADLİ SİCİL KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "Adli Sicil Kanunu"],
    ["ADLİ SİCİL KANUNU UYGULAMA YÖNETMELİĞİ", "Adli Sicil Kanunu"],
    ["ADLİ SİCİL KANUNU UYGULAMA YÖNETMELİĞİ", "Adli Sicil Kanunu 5352"], // sondaki numara tür adını gizlemez
    ["ADLİ SİCİL KANUNU UYGULAMA YÖNETMELİĞİ", "adli sicil"], // türsüz ifadede de: adda tek tür olmalı
    ["YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARARIN UYGULANMASINA İLİŞKİN TEBLİĞ", "Yatırımlarda Devlet Yardımları Hakkında Karar"], // `karar` da tür adıdır
    ["ADLİ TIP KURUMU KANUNU", "Adli Sicil Kanunu"],
    ["ADLİYE TEŞKİLATI KANUNU", "Adli Teşkilat Kanunu"],
    ["", "Adli Sicil Kanunu"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 539)", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)"], // seri numarası belgenin kimliğidir
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 539)", "538 Sıra No'lu Vergi Usul Kanunu Genel Tebliği"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 539)", "538 no Vergi Usul Kanunu Genel Tebliği"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SERİ NO: 1538)", "Vergi Usul Kanunu Genel Tebliği Seri No 538"],
    ["KAMU İHALE TEBLİĞİ (TEBLİĞ NO: 2012/5)", "Kamu İhale Tebliği (Tebliğ No: 2012/4)"],
    ["ÜST KADEME KAMU YÖNETİCİLERİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 13)", "Üst Kademe Kamu Yöneticileri Hakkında Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 3)"],
  ])("tutmaz: %s ← %s", (ad, ifade) => {
    expect(tutuyor(ad, ifade)).toBe(false);
  });

  test("`hükümet`, `hükûmet` ve `hükumet` adda aynı sözcüktür", () => {
    const yazimlar = ["Hükümeti", "Hükûmeti", "Hükumeti"];
    for (const a of yazimlar) for (const b of yazimlar) expect(tutuyor(`Türkiye Cumhuriyeti ${a} ile Ukrayna Anlaşması`, `Türkiye Cumhuriyeti ${b} ile Ukrayna`), `${a} ~ ${b}`).toBe(true);
  });

  test("ayrı sözcükler ek farkı sayılmaz", () => {
    for (const [a, b] of [["adli", "adliye"], ["mali", "maliye"], ["milli", "milliye"], ["idari", "idare"], ["dair", "daire"], ["kanuni", "kanun"], ["hukuki", "hukuk"], ["cezai", "ceza"], ["kurul", "kuruluş"], ["at", "ad"]] as const) {
      expect(tutuyor(`${a} deneme`, `${b} deneme`), `${a} ~ ${b}`).toBe(false);
      expect(tutuyor(`${b} deneme`, `${a} deneme`), `${b} ~ ${a}`).toBe(false);
    }
  });

  test("çoğul, iyelik ve tamlayan eki ile ünsüz yumuşaması aynı sözcüktür", () => {
    for (const [a, b] of [["kurum", "kurumlarının"], ["bölge", "bölgesi"], ["bölgenin", "bölgeler"], ["meslek", "mesleğinin"], ["kitap", "kitabı"], ["belediyesinin", "belediye"], ["kabul", "kabulü"], ["ihlal", "ihlalleri"]] as const) {
      expect(tutuyor(`${a} deneme`, `${b} deneme`), `${a} ~ ${b}`).toBe(true);
      expect(tutuyor(`${b} deneme`, `${a} deneme`), `${b} ~ ${a}`).toBe(true);
    }
  });
});

// --- ifadenin okunması: numara, ad (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md) -------------------------------------------

const nolar = (metin: string, secenek?: Parameters<typeof adOku>[1]): string[] => adOku(metin, secenek).numaralar.map((n) => n.no);

describe("adOku: ifadenin kendi numarası", () => {
  test.each([
    ["6098 sayılı Türk Borçlar Kanunu", ["6098"], "Türk Borçlar Kanunu"],
    ["6098 SAYILI TÜRK BORÇLAR KANUNU", ["6098"], "TÜRK BORÇLAR KANUNU"],
    ["6098 numaralı Türk Borçlar Kanunu'nun", ["6098"], "Türk Borçlar Kanunu"],
    ["6098 no'lu Türk Borçlar Kanunu", ["6098"], "Türk Borçlar Kanunu"],
    ["6098 nolu Türk Borçlar Kanunu", ["6098"], "Türk Borçlar Kanunu"],
    ["6706 sayılı Cezaî Konularda Adlî İş Birliği Kanunu", ["6706"], "Cezaî Konularda Adlî İş Birliği Kanunu"],
    ["4/12/2004 tarihli ve 5271 sayılı Ceza Muhakemesi Kanunu", ["5271"], "Ceza Muhakemesi Kanunu"],
    ["6098 sayılı Türk Borçlar", ["6098"], "Türk Borçlar"], // tür yazılmamış
    ["4483 sayılı Memurlar ve Diğer Kamu Görevlilerinin Yargılanması", ["4483"], "Memurlar ve Diğer Kamu Görevlilerinin Yargılanması"],
    ["633 sayılı Aile Bakanlığının Teşkilatı Hakkında Kanun Hükmünde Kararname", ["633"], "Aile Bakanlığının Teşkilatı Hakkında Kanun Hükmünde Kararname"], // KHK tek türdür
    ["1 sayılı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi", ["1"], "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi"],
  ])("%s → %j, ad: %s", (metin, no, ad) => {
    expect(adOku(metin)).toMatchObject({ numaralar: no.map((n) => ({ no: n, tamAd: false })), ad });
  });

  test("numaranın yanında ad yoksa yalnız numara aranır: tür, madde atfı, çıplak sayı", () => {
    for (const metin of ["5651 sayılı Kanun", "5651 sayılı Yasa", "5651 sayılı", "5651", "5651 sayılı Kanunun 8. maddesi", "5651 sayılı Kanun'un 8/A maddesinin"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "5651" }], ad: null });
    for (const metin of ["375 sayılı Kanun Hükmünde Kararname", "375 sayılı KHK", "375 sayılı Kararname"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "375" }], ad: null });
    expect(adOku("2 sayılı Cumhurbaşkanlığı Kararnamesi")).toMatchObject({ numaralar: [{ no: "2" }], ad: null });
  });

  test("numara başka bir belgenindir: tebliğ ve yönetmelikte dayanak kanunun, birden çok türde tablodaki kanunun", () => {
    expect(adOku("4077 sayılı Tüketicinin Korunması Hakkında Kanunun Uygulanmasına Dair Tebliğ")).toMatchObject({ numaralar: [], ad: "Tüketicinin Korunması Hakkında Kanunun Uygulanmasına Dair Tebliğ", atlanan: "4077" });
    expect(adOku("5237 sayılı Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun")).toMatchObject({ numaralar: [], ad: "Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun", atlanan: "5237" });
    expect(adOku("193 sayılı Gelir Vergisi Kanunu Genel Tebliği")).toMatchObject({ numaralar: [], atlanan: "193" });
    expect(adOku("6098 sayılı Türk Borçlar Kanunu").atlanan).toBeNull();
    expect(adOku("6502 sayılı Kanun Kapsamında Uygulama Yönetmeliği").atlanan).toBeNull(); // numara adla birlikte aranıyor
  });

  test("numaranın ardından başka numaralı kanunlar sayılıyorsa ilki belgenin değildir; ifade bölünmez", () => {
    for (const ifade of ["5510 sayılı ve 506 sayılı Kanunlar", "5510 SAYILI İLE 506 SAYILI KANUNLAR", "657 sayılı, 5434 sayılı Emekli Sandığı Kanunu"]) expect(adOku(ifade), ifade).toMatchObject({ numaralar: [], metin: ifade, atlanan: null });
    expect(nolar("6098 sayılı, Türk Borçlar Kanunu")).toEqual(["6098"]);
  });

  test("numaranın hemen ardındaki numara adın başıdır: ilki belgenin kendisinindir, ad aramasından düşer", () => {
    expect(adOku("6624 sayılı 107 sayılı Kanuna Göre İhdas Edilen Kadrolar Hakkında Tüzük")).toMatchObject({ numaralar: [], ad: "107 sayılı Kanuna Göre İhdas Edilen Kadrolar Hakkında Tüzük", atlanan: "6624" });
    expect(adOku("4500 sayılı 657 sayılı Kanunda Değişiklik Yapılması Hakkında Kanun")).toMatchObject({ numaralar: [{ no: "4500", tamAd: true }], ad: "657 sayılı Kanunda Değişiklik Yapılması Hakkında Kanun" });
  });

  test("numaranın ardında kanunun adı yoksa numara adın parçasıdır ve ad aramasında kalır", () => {
    expect(adOku("6502 sayılı Kanun Kapsamında Uygulama Yönetmeliği")).toMatchObject({ numaralar: [], ad: "6502 sayılı Kanun Kapsamında Uygulama Yönetmeliği", metin: "6502 sayılı Kanun Kapsamında Uygulama Yönetmeliği" });
    expect(adOku("477 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması Hakkında KHK")).toMatchObject({ numaralar: [{ no: "477", tamAd: true }], ad: "477 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname" });
  });

  test("adda birden çok tür varsa numara ancak belgenin adı tam tutarsa onundur", () => {
    expect(adOku("5252 sayılı Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun")).toMatchObject({ numaralar: [{ no: "5252", tamAd: true }], ad: "Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun" });
  });

  test("numara taşımayan ifadede ve kanun aranmıyorken sayı numara değildir", () => {
    for (const metin of ["İş Kanunu", "2021/6946 sayılı Karar", "193 Seri No'lu Gelir Vergisi Genel Tebliği", "Vergi Usul Kanunu Genel Tebliği 538", "2024 asgari ücret", "4353, 5539, 6200 ve 6760 sayılı Kanunlarda Yer Alan Parasal Sınırlara İlişkin Kanun"]) expect(nolar(metin), metin).toEqual([]);
  });

  test("tür süzgeci numaralı türleri dışlıyorsa ne numara ne kısaltma numara yoluna gider", () => {
    expect(adOku("6502 sayılı Kanun", { numaraYolu: false })).toMatchObject({ numaralar: [], ad: "6502 sayılı Kanun" });
    expect(adOku("6502 sayılı Tüketicinin Korunması Hakkında Kanun", { numaraYolu: false })).toMatchObject({ numaralar: [], ad: "Tüketicinin Korunması Hakkında Kanun" });
    expect(adOku("KVKK", { numaraYolu: false })).toMatchObject({ numaralar: [], ad: "KVKK" });
  });

  test("ajanın verdiği mevzuat_no önce denenir; ifadedeki numara aynıysa yinelenmez", () => {
    expect(nolar("6098 sayılı Türk Borçlar Kanunu", { mevzuatNo: "6098" })).toEqual(["6098"]);
    expect(nolar("4857 sayılı İş Kanunu", { mevzuatNo: "6098" })).toEqual(["6098", "4857"]);
    expect(nolar("Örnek Yönetmeliği", { mevzuatNo: "46293", numaraYolu: false })).toEqual(["46293"]);
    expect(adOku("", { mevzuatNo: "6098" })).toMatchObject({ numaralar: [{ no: "6098" }], ad: null }); // ifade ad değilse yalnız numara
  });
});

describe("adOku: tebliğin ve kararın kendi numarası", () => {
  const GVGT = "Gelir Vergisi Genel Tebliği";
  const TPKK = "Türk Parası Kıymetini Koruma Hakkında";

  test("tebliğin önündeki numara onundur: adı numarasız aranabilsin diye ayrı durur", () => {
    for (const yazim of ["310 sayılı", "310 s.", "310 no'lu", "310 nolu", "310 No.lu", "310 numaralı", "310 Seri No'lu", "310 SERİ NO'LU", "310 seri nolu", "310 Sıra No.lu", "310 sıra numaralı", "310 Seri No"])
      expect(adOku(`${yazim} ${GVGT}`), yazim).toMatchObject({ numaralar: [], kendi: { no: "310", ad: GVGT, yerinde: false }, ad: GVGT, yedekAd: null, atlanan: null });
    expect(adOku("213 no'lu Vergi Usul Kanunu")).toMatchObject({ numaralar: [{ no: "213" }], kendi: null, ad: "Vergi Usul Kanunu" }); // kanunda kanunun numarasıdır
  });

  test("adda anılan kanunun numarası tablodaysa ve yazılan o değilse numara yine tebliğindir", () => {
    expect(adOku("538 sayılı Vergi Usul Kanunu Genel Tebliği")).toMatchObject({ kendi: { no: "538", ad: "Vergi Usul Kanunu Genel Tebliği" }, atlanan: null });
    expect(adOku("48 sayılı Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karara İlişkin Tebliğ")).toMatchObject({ kendi: { no: "48" }, atlanan: null }); // kanun anılmıyor
    expect(adOku("12 sayılı 6183 sayılı Kanuna İlişkin Tahsilat Tebliği")).toMatchObject({ kendi: { no: "12" }, atlanan: null }); // kanunun numarası ayrıca yazılmış
  });

  test("tablodaki bir kanunun numarası ve numarası bilinmeyen kanunu anan adın önündeki numara o kanunundur", () => {
    for (const [ifade, no] of [
      ["213 sayılı Vergi Usul Kanunu Genel Tebliği", "213"],
      ["213 sayılı Gelir Vergisi Genel Tebliği", "213"],
      ["193 sayılı Gelir Vergisi Kanunu Genel Tebliği", "193"],
      ["4077 sayılı Tüketicinin Korunması Hakkında Kanunun Uygulanmasına Dair Tebliğ", "4077"],
      ["4760 sayılı Özel Tüketim Vergisi Kanununa Ekli Listede Değişiklik Yapılmasına Dair Karar", "4760"],
      ["5237 sayılı Örnek Oranların Belirlenmesi Hakkında Karar", "5237"],
    ] as const) expect(adOku(ifade), ifade).toMatchObject({ numaralar: [], kendi: null, atlanan: no });
    expect(adOku("213 no'lu Vergi Usul Kanunu Genel Tebliği")).toMatchObject({ kendi: { no: "213" }, atlanan: null }); // `no'lu` hep belgenindir
  });

  test("yönetmelikte `sayılı` dayanak kanunundur; `no'lu` belgenindir", () => {
    expect(adOku("5393 sayılı Belediye Zabıta Yönetmeliği")).toMatchObject({ numaralar: [], kendi: null, ad: "Belediye Zabıta Yönetmeliği", atlanan: "5393" });
    expect(adOku("5 no'lu Örnek Konu Yönetmeliği")).toMatchObject({ kendi: { no: "5", ad: "Örnek Konu Yönetmeliği" }, atlanan: null });
  });

  test("addaki yerinde yazılmış numara: önce yazıldığı gibi aranır, numarasız ad yedektir", () => {
    for (const [ek, ad] of [["(Seri No: 310)", "Seri No 310"], ["Sıra No: 310", "Sıra No 310"], ["(Tebliğ No: 310)", "Tebliğ No 310"], ["No 310", "No 310"]] as const)
      expect(adOku(`${GVGT} ${ek}`), ek).toMatchObject({ numaralar: [], kendi: { no: "310", ad: GVGT, yerinde: true }, ad: `${GVGT} ${ad}`, yedekAd: GVGT, atlanan: null });
    expect(adOku("213 sayılı Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)")).toMatchObject({ kendi: { no: "538", yerinde: true }, ad: "Vergi Usul Kanunu Genel Tebliği Sıra No 538", atlanan: "213" });
    // Harfli seri ve yıllı numara olduğu gibi aranır; yalın sayı numara sayılmaz.
    for (const metin of ["Tahsilat Genel Tebliği (Seri: B Sıra No: 16)", `${TPKK} 32 sayılı Karara İlişkin Tebliğ (Tebliğ No: 2018-32/48)`, "Vergi Usul Kanunu Genel Tebliği 538", "538 Vergi Usul Kanunu Genel Tebliği"]) expect(adOku(metin), metin).toMatchObject({ kendi: null, yedekAd: null });
  });

  test("kararın numarası adında yazabilir: ad, numara yerindeyken aranır; belge metninde numarasız ad aranır", () => {
    for (const yazim of ["32 sayılı", "32 no'lu", "32 s."])
      expect(adOku(`${yazim} ${TPKK} Karar`), yazim).toMatchObject({ numaralar: [], kendi: { no: "32", ad: `${TPKK} Karar`, yerinde: false }, ad: `${TPKK} 32 sayılı Karar`, metin: `${TPKK} Karar`, yedekAd: null, atlanan: null });
    for (const yazim of ["32 sayılı Karar", "32 no'lu Karar"]) expect(adOku(`${TPKK} ${yazim}`), yazim).toMatchObject({ kendi: { no: "32", ad: `${TPKK} Karar`, yerinde: true }, ad: `${TPKK} 32 sayılı Karar`, metin: `${TPKK} Karar`, yedekAd: null });
    const program = "Programın Onaylanması Hakkında";
    expect(adOku(`${program} 7739 sayılı Cumhurbaşkanı Kararı`)).toMatchObject({ kendi: { no: "7739", ad: `${program} Cumhurbaşkanı Kararı`, yerinde: true }, ad: `${program} 7739 sayılı Cumhurbaşkanı Kararı` });
    for (const [ek, ad] of [["(Karar Sayısı: 7739)", "Karar Sayısı 7739"], ["(Karar No: 7739)", "Karar No 7739"], ["(7739 sayılı)", "7739 sayılı"]] as const)
      expect(adOku(`${program} Karar ${ek}`), ek).toMatchObject({ kendi: { no: "7739", ad: `${program} Karar`, yerinde: true }, ad: `${program} Karar ${ad}`, metin: `${program} Karar`, turSayisi: 1 });
    for (const metin of [`${program} Karar 7739`, `${program} Karar (7739)`]) expect(adOku(metin), metin).toMatchObject({ kendi: null, yedekAd: null }); // yalın sayı numara sayılmaz
  });

  test("adda başka tür ya da addan sonra konu varsa numaranın yeri belirsizdir: ad numarasız aranır", () => {
    const degisiklik = `${TPKK} 32 sayılı Kararda Değişiklik Yapılmasına Dair Karar`;
    expect(adOku(`6833 sayılı ${degisiklik}`)).toMatchObject({ kendi: { no: "6833", ad: degisiklik, yerinde: false }, ad: degisiklik, yedekAd: null });
    expect(adOku("7491 sayılı 4760 sayılı Özel Tüketim Vergisi Kanununa Ekli Listede Değişiklik Yapılmasına Dair Karar")).toMatchObject({ kendi: { no: "7491" }, atlanan: null });
    expect(adOku(`32 sayılı ${TPKK} Karar döviz kredileri`)).toMatchObject({ kendi: { no: "32" }, ad: `${TPKK} Karar döviz kredileri`, yedekAd: null });
  });

  test("yalnız türüyle anılan belge: numara tablodaki kanunun olsa da onundur, ifade bütün kalır", () => {
    for (const metin of ["6833 sayılı Cumhurbaşkanı Kararı", "1412 sayılı Karar", "310 sayılı Tebliğ"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], kendi: { no: metin.split(" ")[0], yerinde: false }, ad: metin, metin, yedekAd: null, atlanan: null });
    for (const metin of ["Cumhurbaşkanı Kararı (Karar Sayısı: 6833)", "Cumhurbaşkanı Kararı No: 6833", "CB Karar No: 6833"]) {
      expect(adOku(metin), metin).toMatchObject({ kendi: { no: "6833", yerinde: false }, aranan: [], yedekAd: null });
      expect(adOku(metin).metin, metin).toContain("6833"); // numarasız `Cumhurbaşkanı Kararı` binlerce belge getirir
    }
    for (const metin of ["Tebliğ No: 5", "Örnek Konu Yönetmeliği No: 5"]) expect(adOku(metin), metin).toMatchObject({ kendi: null, yedekAd: null });
    for (const metin of ["32 sayılı Karara İlişkin Tebliğ", "2012/3305 sayılı Karara İlişkin Tebliğ"]) expect(adOku(metin), metin).toMatchObject({ kendi: null, ad: metin.replace("/", " "), atlanan: null }); // numara anılan kararın, adın parçası
  });

  test("yıllı numara (`2012/3305`, `2018-32/48`) yalnız kararın ve tebliğindir; adda yazmaz, yeri denenmez", () => {
    for (const metin of [`89/14391 sayılı ${TPKK} Karar`, `7/8/1989 tarihli ve 89/14391 sayılı ${TPKK} Karar`, `${TPKK} 89/14391 sayılı Karar`, `${TPKK} 7/8/1989 tarihli ve 89/14391 sayılı Karar`, `${TPKK} Karar (89/14391)`, `${TPKK} Karar (Karar Sayısı: 89/14391)`])
      expect(adOku(metin), metin).toMatchObject({ numaralar: [], kendi: { no: "89/14391", ad: `${TPKK} Karar`, yerinde: false }, ad: `${TPKK} Karar`, metin: `${TPKK} Karar`, yedekAd: null, atlanan: null });
    expect(adOku("2018-32/48 sayılı İhracat Bedelleri Hakkında Tebliğ")).toMatchObject({ kendi: { no: "2018-32/48", ad: "İhracat Bedelleri Hakkında Tebliğ" }, ad: "İhracat Bedelleri Hakkında Tebliğ" });
    for (const kanun of ["5520 sayılı Kurumlar Vergisi Kanununun", "Kurumlar Vergisi Kanununun"]) expect(adOku(`2012/3305 sayılı ${kanun} Uygulanması Hakkında Karar`), kanun).toMatchObject({ kendi: { no: "2012/3305" }, atlanan: null });
    for (const metin of ["2012/3305 sayılı Örnek Konu Yönetmeliği", "2012/3305 sayılı Örnek Konu Kanunu", "2000/190 sayılı Örnek Konu Hakkında Kararname", "5237/141"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], kendi: null, atlanan: null });
  });

  test("`Bakanlar Kurulu Kararı` da `Cumhurbaşkanı Kararı` gibi tür adıdır", () => {
    for (const metin of ["2012/3305 sayılı Bakanlar Kurulu Kararı", "5903 sayılı Bakanlar Kurulu Kararı"]) expect(adOku(metin), metin).toMatchObject({ kendi: { no: metin.split(" ")[0] }, aranan: [], yedekAd: null });
    expect(adOku("Yatırımlarda Devlet Yardımları Hakkında 2012/3305 sayılı Bakanlar Kurulu Kararı")).toMatchObject({ kendi: { no: "2012/3305" }, aranan: ["Yatırımlarda", "Devlet", "Yardımları"] });
  });

  test("tür süzgeci kararı dışlıyorsa ya da mevzuat_no aynı numaraysa kararın numarası ayrıca aranmaz", () => {
    expect(adOku("6833 sayılı Örnek Oranlar Hakkında Karar", { kararYolu: false })).toMatchObject({ kendi: null, ad: "Örnek Oranlar Hakkında Karar", atlanan: "6833" });
    expect(adOku("6833 sayılı Örnek Oranlar Hakkında Karar", { mevzuatNo: "6833" })).toMatchObject({ numaralar: [{ no: "6833" }], kendi: null, atlanan: null });
    expect(adOku("2012/3305 sayılı Örnek Oranlar Hakkında Karar", { mevzuatNo: "20123305" })).toMatchObject({ numaralar: [{ no: "20123305" }], kendi: null, atlanan: null });
    expect(adOku("Örnek Oranlar Hakkında Karar (Karar Sayısı: 6833)", { mevzuatNo: "6833" })).toMatchObject({ numaralar: [{ no: "6833" }], kendi: null });
    expect(adOku(`310 sayılı ${GVGT}`, { mevzuatNo: "310" })).toMatchObject({ numaralar: [{ no: "310" }], kendi: { no: "310" } }); // tebliğin numarası mevzuat_no değildir
  });
});

describe("kendiNosuTutuyor: belgenin adı numarayı da taşıyor mu? (canlıda ölçülen ad biçimleri)", () => {
  const tutar = (ad: string, no: string, aranan: string): boolean => kendiNosuTutuyor(ad, no, temiz(aranan));

  test.each([
    ["GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO:310)", "310", "Gelir Vergisi Genel Tebliği"],
    ["KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 85)", "85", "Kurumlar Vergisi Genel Tebliği"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 538)", "538", "Vergi Usul Kanunu Genel Tebliği"],
    ["TAHSİLAT GENEL TEBLİĞİ (SERİ: B SIRA NO: 16)", "16", "Tahsilat Genel Tebliği"],
    ["TAHSİLAT GENEL TEBLİĞİ (SERİ:B SIRA NO:13)", "13", "Tahsilat Genel Tebliği"],
    ["TÜRK PARASI KIYMETİNİ KORUMA HAKKINDA 32 SAYILI KARARA İLİŞKİN TEBLİĞ (İHRACAT BEDELLERİ HAKKINDA) (TEBLİĞ NO: 2018-32/48)", "48", "Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karara İlişkin Tebliğ"],
    ["TÜRK PARASI KIYMETİNİ KORUMA HAKKINDA 32 SAYILI KARAR", "32", "Türk Parası Kıymetini Koruma Hakkında Karar"],
    // Değişiklik tebliğinin kendi numarası sondadır; günlük dilde `23 seri no'lu Kurumlar Vergisi Genel Tebliği` denir.
    ["KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 1)'NDE DEĞİŞİKLİK YAPILMASINA DAİR TEBLİĞ (SERİ NO: 23)", "23", "Kurumlar Vergisi Genel Tebliği"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 538)", "538", "213 sayılı Vergi Usul Kanunu Genel Tebliği"], // kanunun numarası tebliğin adında yazmaz
  ])("%s · %s", (ad, no, aranan) => expect(tutar(ad, no, aranan)).toBe(true));

  test("yıllı numaranın bütün parçaları sırayla aranır", () => {
    const IHRACAT = "TÜRK PARASI KIYMETİNİ KORUMA HAKKINDA 32 SAYILI KARARA İLİŞKİN TEBLİĞ (İHRACAT BEDELLERİ HAKKINDA) (TEBLİĞ NO: 2018-32/48)";
    expect(tutar(IHRACAT, "2018-32/48", "İhracat Bedelleri Hakkında Tebliğ")).toBe(true);
    expect(tutar(IHRACAT, "2008-32/48", "İhracat Bedelleri Hakkında Tebliğ")).toBe(false);
    expect(tutar("YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARAR (KARAR SAYISI: 2012/3305)", "2012/3305", "Yatırımlarda Devlet Yardımları Hakkında Karar")).toBe(true);
  });

  test("başka numara, başka ad ve numarayı yalnız anan belge tutmaz", () => {
    expect(tutar("GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 313)", "310", "Gelir Vergisi Genel Tebliği")).toBe(false);
    expect(tutar("DAMGA VERGİSİ KANUNU GENEL TEBLİĞİ (SERİ NO: 53)", "53", "Gelir Vergisi Genel Tebliği")).toBe(false);
    expect(tutar("KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 1)'NDE DEĞİŞİKLİK YAPILMASINA DAİR TEBLİĞ (SERİ NO: 23)", "1", "Kurumlar Vergisi Genel Tebliği")).toBe(false);
    expect(tutar("TÜRK PARASI KIYMETİNİ KORUMA HAKKINDA 32 SAYILI KARARDA DEĞİŞİKLİK YAPILMASINA DAİR KARAR (KARAR SAYISI: 6833)", "32", "Türk Parası Kıymetini Koruma Hakkında Karar")).toBe(false);
    expect(tutar("TÜRK PARASI KIYMETİNİ KORUMA HAKKINDA 32 SAYILI KARARA İLİŞKİN TEBLİĞ (TEBLİĞ NO: 2018-32/45)", "32", "Türk Parası Kıymetini Koruma Hakkında Karara İlişkin Tebliğ")).toBe(true); // anılan kararın numarası; ad tutuyor
  });
});

describe("adOku: numara adın önünde, ardında ya da ayraçta", () => {
  test.each([
    "6362 Sermaye Piyasası Kanunu",
    "(6362) Sermaye Piyasası Kanunu",
    "6362 - Sermaye Piyasası Kanunu",
    "6362 s. Sermaye Piyasası Kanunu",
    "Sermaye Piyasası Kanunu 6362",
    "Sermaye Piyasası Kanunu - 6362",
    "Sermaye Piyasası Kanunu (6362)",
    "Sermaye Piyasası Kanunu (6362 sayılı)",
    "Sermaye Piyasası Kanunu (6362 sayılı Kanun)",
    "Sermaye Piyasası Kanunu, 6362 sayılı",
    "Sermaye Piyasası Kanunu (Kanun No: 6362)",
    "Sermaye Piyasası Kanunu No: 6362",
  ])("%s", (metin) => {
    expect(adOku(metin)).toMatchObject({ numaralar: [{ no: "6362", tamAd: false }], ad: "Sermaye Piyasası Kanunu", atif: null });
    expect(adOku(metin).numaralar[0]!.olasi).toBeUndefined(); // 2100'den büyük sayı kanun numarasıdır
  });

  test("tür sözcüğü numaradan sonraysa adla kalır", () => {
    expect(adOku("Amme Alacaklarının Tahsil Usulü Hakkında 6183 sayılı Kanun")).toMatchObject({ numaralar: [{ no: "6183" }], ad: "Amme Alacaklarının Tahsil Usulü Hakkında Kanun" });
    expect(adOku("Amme Alacaklarının Tahsil Usulü Hakkında 6183 sayılı Kanun'un 48. maddesi")).toMatchObject({ numaralar: [{ no: "6183" }], atif: { madde: "48" } });
    expect(nolar("CUMHURBAŞKANLIĞI TEŞKİLATI HAKKINDA 1 SAYILI CUMHURBAŞKANLIĞI KARARNAMESİ")).toEqual(["1"]);
    expect(nolar("Türk Ceza Kanunu ile 5271 sayılı Kanun")).toEqual([]); // iki kanun
    expect(adOku("Bazı Kanunlarda Değişiklik Yapılmasına Dair 7194 sayılı Kanun")).toMatchObject({ numaralar: [{ no: "7194", tamAd: true }], ad: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun" });
    expect(adOku("Sermaye Piyasası (6362 sayılı Kanun)")).toMatchObject({ numaralar: [{ no: "6362" }], ad: "Sermaye Piyasası" });
    for (const metin of ["kira 6098 sayılı Kanun", "KHK ve 5271 sayılı Kanun", "Türk Ceza Kanunu ve 6136", "asgari ücret (2024)", "Gelir Vergisi Kanunu asgari ücret 2024", "6098 kira sözleşmesi"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], metin, atif: null }); // konu ya da ikinci kanun
  });

  test("2100'den küçük numara da açık yazılmışsa ya da maddesi ayrıca yazılmışsa kesindir", () => {
    for (const metin of ["Gelir Vergisi Kanunu No: 193", "Gelir Vergisi Kanunu 193 sayılı", "Gelir Vergisi Kanunu (193)", "Gelir Vergisi Kanunu 193 madde 40", "XYK 193 m. 40", "Vergi Usul Kanunu 213", "2004 İcra ve İflas Kanunu", "Muhtar Ödenek ve Sosyal Güvenlik Yasası 2108"])
      expect(adOku(metin).numaralar, metin).toEqual([{ no: /[0-9]{3,}/u.exec(metin)![0], tamAd: false }]);
    expect(adOku("Merkezi Yönetim Bütçe Kanunu (2024)")).toMatchObject({ numaralar: [{ no: "2024", olasi: "madde" }], atif: { yazilan: "2024", madde: null } }); // yıl
    expect(adOku("Kanunların Sureti Neşir ve İlanı Hakkında Kanun 5")).toMatchObject({ numaralar: [{ no: "5", olasi: "madde" }] });
  });

  test("iki sayıdan hangisi numara?", () => {
    for (const [metin, no, ad] of [
      ["193 Gelir Vergisi Kanunu (193)", "193", "Gelir Vergisi Kanunu"],
      ["6098 sayılı Türk Borçlar Kanunu (6098)", "6098", "Türk Borçlar Kanunu"],
      ["193 sayılı Gelir Vergisi Kanunu (6098)", "193", "Gelir Vergisi Kanunu 6098"], // ilki açıkça yazılmış
      ["5018 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun (2024)", "5018", "5018 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun 2024"],
      ["657 sayılı ve 5434 sayılı Kanunların Bazı Maddelerinde Değişiklik Yapılması Hakkında Kanun (4000)", "4000", "657 sayılı ve 5434 sayılı Kanunların Bazı Maddelerinde Değişiklik Yapılması Hakkında Kanun"],
    ] as const) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no }], ad });
    expect(adOku("4857 İş Kanunu 1475")).toMatchObject({ numaralar: [{ no: "4857" }], ad: "İş Kanunu", atif: { madde: "1475" } });
    expect(adOku("6362 Sermaye Piyasası Kanunu 40")).toMatchObject({ numaralar: [{ no: "6362" }], ad: "Sermaye Piyasası Kanunu", atif: { madde: "40" } });
  });

  test("mevzuat_no ayrıca verilmişse ifadedeki aynı sayı numaradır, başkası denenmez", () => {
    expect(adOku("Gelir Vergisi Kanunu 193", { mevzuatNo: "193" })).toMatchObject({ numaralar: [{ no: "193" }], ad: "Gelir Vergisi Kanunu", atif: null });
    expect(adOku("193 Gelir Vergisi Kanunu", { mevzuatNo: "193" })).toMatchObject({ numaralar: [{ no: "193" }], ad: "Gelir Vergisi Kanunu", atif: null });
    expect(adOku("Kanun 344", { mevzuatNo: "6098" })).toMatchObject({ numaralar: [{ no: "6098" }], atif: { madde: "344" } });
    const okul = adOku("130 Okul Kurulması Hakkında Kanun", { mevzuatNo: "3645" });
    expect(okul).toMatchObject({ numaralar: [{ no: "3645" }], ad: "130 Okul Kurulması Hakkında Kanun" });
    expect(okul.numaralar).toHaveLength(1);
  });

  test("yalnız tür adıyla", () => {
    for (const metin of ["KHK 375", "KHK/375", "375 KHK", "Kanun Hükmünde Kararname 375"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "375" }], ad: null });
    for (const metin of ["Kanun No: 6098", "Kanun 6098", "6098 s.K."]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "6098" }], ad: null, tur: { ad: "Kanun" } });
    expect(adOku("CBK 1")).toMatchObject({ numaralar: [{ no: "1" }], ad: null });
    for (const metin of ["22/5/2003 tarihli ve 4857 sayılı Kanun", "22.5.2003 tarih ve 4857 sayılı", "22/5/2003 tarihli 4857 sayılı Kanun'un"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "4857", tamAd: false }], ad: null }); // tarih ad değildir
  });

  test("türün önündeki sayı numara, ardındaki maddedir; öndeki yılsa numara ardındakidir", () => {
    for (const [metin, no, madde] of [["375 KHK 28", "375", "28"], ["(375) KHK 28. madde", "375", "28"], ["4 CBK 5/1", "4", "5"], ["6284 Kanun 5", "6284", "5"], ["703 KHK 2018", "703", null], ["2004 Kanun 72", "2004", "72"], ["1980 Yasa 7", "1980", "7"]] as const) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no }], ad: null, atif: { madde } });
    for (const [metin, no] of [["2018 KHK 703", "703"], ["2018 CBK 1", "1"], ["1965 Kanun 657", "657"], ["1979 Kanun 7", "7"], ["2003 Kanun 4857", "4857"]] as const) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no }], atif: null });
  });

  test("baştaki tarih, ardında `N sayılı` ve tek türlü bir ad varsa atılır", () => {
    for (const tarih of ["22 Mayıs 2003 tarihli ve", "22 MAYIS 2003 TARİHLİ VE", "22/5/2003 TARİHLİ VE", "22/5/2003 tarihli,", "22 Mayıs 2003 tarih", "22.05.2003 gün ve", "22.05.2003 GÜNLÜ VE", "22-05-2003 tarihli ve", "22/5/2003 T. ve", "2003 tarihli ve", "2003 tarihli"])
      for (const anilan of ["4857 sayılı Kanun", "4857 sayılı İş Kanunu", "4857 sayılı İş Kanununun 17. maddesi", "4857 sayılı Kanun (İş Kanunu) m. 17", "703 sayılı KHK"]) expect(adOku(`${tarih} ${anilan}`), `${tarih} ${anilan}`).toEqual({ ...adOku(anilan), yil: 2003 });
    expect(adOku("22/5/2003 tarihli ve 4857 sayılı Kanun").metin).toBe("22/5/2003 tarihli ve 4857 sayılı Kanun"); // numarasıyla birlikte tanınan tarih metinde de aranır
    // Adın kendisi tarihle başlayabilir, numara adda anılan kanunun olabilir; numara yoksa kanunu tarih ayırt eder (1475 ve 4857'nin adı aynı). Okuma değişmez, tarih adda kalır.
    for (const metin of [
      "3 Mart 1340 tarihli ve 431 sayılı Kanunla Hazineye Kalan Taşınmaz Malların Devri Hakkında", "3 Mart 1340 tarihli ve 431 sayılı Kanunla Hazineye Kalan Taşınmaz Malların Devri Hakkında Kanun",
      "22 Mayıs 2003 tarihli ve 4857 sayılı İş Kanununda Değişiklik Yapılması Hakkında Kanun", "22 Mayıs 2003 tarihli ve 4857 sayılı Kanun kıdem tazminatı", "25 Ağustos 1971 tarihli İş Kanunu", "2 Temmuz 1993 tarihli ve 485 sayılı, 30/9/1983 tarihli ve 90 sayılı Kanun Hükmünde Kararname",
    ]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], ad: expect.stringMatching(/^(?:3 Mart 1340|22 Mayıs 2003|25 Ağustos 1971|2 Temmuz 1993) /u) });
  });

  test("numara ile türden sonra ayrıca yazılmış ad numaranın adıdır", () => {
    for (const metin of ["4857 sayılı Kanun (İş Kanunu)", "4857 no'lu Kanun'un (İş Kanunu)", "4857 sayılı Kanunun (İş Kanunu)", "4857 sayılı Kanun: İş Kanunu", "4857 sayılı Kanun – İş Kanunu", "22/5/2003 tarihli ve 4857 sayılı Kanun (İş Kanunu)", "İş Kanunu Kanun No: 4857", "İş Kanunu, Kanun No 4857"])
      expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "4857", tamAd: false }], ad: "İş Kanunu", atif: null });
    expect(adOku("5809 sayılı Kanun (Elektronik Haberleşme Kanunu) madde 51")).toMatchObject({ numaralar: [{ no: "5809", tamAd: false }], ad: "Elektronik Haberleşme Kanunu", atif: { madde: "51" } }); // tabloda olmayan ad
    for (const metin of ["4857 sayılı Kanun (fesih)", "4857 sayılı Kanun: fesih", "4857 sayılı Kanun - madde 17"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "4857", tamAd: false }], ad: null }); // konu ya da atıf
    expect(adOku("6100 sayılı Kanun (1086 sayılı Hukuk Usulü Muhakemeleri Kanunu)")).toMatchObject({ numaralar: [{ no: "6100", tamAd: true }] }); // başka mevzuat
    expect(nolar("Basın Kanun No: 5187")).toEqual(["5187"]); // `Kanun` adın kendi türü
  });

  test("kısaltmayla; tabloda olmayan kısaltmada yalnız madde olamayacak kadar büyük sayı numaradır", () => {
    for (const metin of ["TCK 5237", "5237 TCK", "TCK (5237)", "5237 s. TCK", "TCK/5237"]) expect(nolar(metin), metin).toEqual(["5237"]);
    expect(nolar("Türk Ceza Kanunu (TCK)")).toEqual([]);
    for (const [metin, ad] of [["Türk Ceza Kanunu (TCK)", "Türk Ceza Kanunu"], ["TÜRK CEZA KANUNU (TCK)", "TÜRK CEZA KANUNU"], ["GELİR VERGİSİ KANUNU (XYK)", "GELİR VERGİSİ KANUNU XYK"]] as const) expect(adOku(metin).ad).toBe(ad); // tümü büyük yazılmış resmî adda ayraç adın parçası olabilir
    for (const metin of ["SPK 6362", "6362 SPK", "SPK (6362)"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "6362" }], tur: { ad: "Kanun" } });
    expect(adOku("XYK", { mevzuatNo: "34109" }).tur).toBeNull(); // tebliğin kısaltması da olabilir
    expect(adOku("XYK 40")).toMatchObject({ numaralar: [], ad: "XYK", atif: { madde: "40" } }); // uydurma: tablo büyüse de tanınmaz
    for (const metin of ["XYK 2024", "XUAK 17", "40 XYK", "KİRA MADDE 344"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], ad: metin, atif: null }); // yıl; kısaltma olduğu yazımından anlaşılmayan sözcük
    for (const metin of ["34109 XUAK 17", "34109 XUAK MADDE 17"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "34109" }], ad: "XUAK", atif: { madde: "17" } }); // önünde kesin numara varsa anlaşılır
    for (const metin of ["40 XUAK 17", "34109 xuak 17"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], ad: metin, atif: null }); // küçük sayı numara olmayabilir; küçük harfli sözcük kısaltma değildir
    for (const [metin, yazilan, madde] of [["34109 MADDE 17", "MADDE 17", "17"], ["34109 17. MADDE", "17. MADDE", "17"], ["34109 GEÇİCİ MADDE 17", "GEÇİCİ MADDE 17", null], ["34109 EK 17", "EK 17", null]] as const) expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: "34109" }], ad: null, atif: { yazilan, madde } }); // atıf sözcüğü ad değildir: geçici 17'nin adresi m17 olmaz
  });

  test("tablodaki adın numarası bellidir: öbür sayı önünde çelişki, ardında madde ya da yıldır", () => {
    expect(adOku("İş Kanunu (1475)").numaralar).toEqual([{ no: "1475", tamAd: false }]); // adı aynı eski kanun
    expect(adOku("TMK 743")).toMatchObject({ numaralar: [{ no: "743", olasi: "eski" }, { no: "4721" }], atif: { madde: "743" } }); // çıplak yazılmışsa maddesi de olabilir
    for (const metin of ["6098 Türk Ceza Kanunu", "193 Türk Ceza Kanunu", "Türk Ceza Kanunu 6098", "Türk Ceza Kanunu (6098)", "Türk Ceza Kanunu (193 sayılı)"]) {
      expect(adOku(metin), metin).toMatchObject({ numaralar: [{ no: /193/u.test(metin) ? "193" : "6098" }], ad: "Türk Ceza Kanunu", atif: null });
      expect(adOku(metin).numaralar[0]!.olasi, metin).toBeUndefined();
    }
    for (const metin of ["Türk Ceza Kanunu 141", "Türk Ceza Kanunu (141)"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], ad: "Türk Ceza Kanunu", atif: { yazilan: "141", madde: "141" } });
    for (const metin of ["Türk Ceza Kanunu 2024", "2024 Türk Ceza Kanunu"]) expect(adOku(metin), metin).toMatchObject({ numaralar: [], ad: "Türk Ceza Kanunu", atif: { yazilan: "2024", madde: null } });
    expect(adOku("5237 sayılı Türk Ceza Kanunu 2024")).toMatchObject({ numaralar: [{ no: "5237" }], ad: "Türk Ceza Kanunu", atif: { yazilan: "2024", madde: null } });
  });

  test("tabloda olmayan adda çıplak küçük sayı denenir, ama başka bir şey de olabilir", () => {
    const okul = "Okul Kurulması Hakkında Kanun";
    expect(adOku(`130 ${okul}`)).toMatchObject({ numaralar: [{ no: "130", olasi: "adda" }], ad: `130 ${okul}`, yedekAd: okul, metin: `130 ${okul}` });
    expect(adOku(`130 ${okul} 2022`)).toMatchObject({ numaralar: [{ no: "2022", olasi: "madde" }], ad: `130 ${okul}`, yedekAd: null });
    expect(adOku("1994 Ara Seçim Kanunu")).toMatchObject({ numaralar: [{ no: "1994", olasi: "adda" }], ad: "1994 Ara Seçim Kanunu", yedekAd: null }); // yıl atılırsa başka yılın belgesi gelir
    expect(adOku("5 ve 6 sayılı Kanun")).toMatchObject({ numaralar: [], ad: "5 ve 6 sayılı Kanun", yedekAd: null });
    expect(adOku("Damga Vergisi Kanunu 40")).toMatchObject({ numaralar: [{ no: "40", olasi: "madde" }], ad: "Damga Vergisi Kanunu", atif: { yazilan: "40", madde: "40" } });
    expect(adOku("488 Damga Vergisi Kanunu 40")).toMatchObject({ numaralar: [{ no: "488", olasi: "adda" }], atif: { yazilan: "40", madde: "40" } }); // büyüğü numaradır
  });

  test("sayının neyi saydığı ardındaki sözcükten belliyse numara değildir, ad olduğu gibi okunur", () => {
    const adlar = [
      "2006 YILI PROGRAMININ HAZIRLANMASINA DAİR KANUN",
      "23 Nisan 1999 Tarihine Kadar İşlenen Suçlara Dair Kanun",
      "1924 Tarih ve 491 sayılı Kanunun Bazı Hükümlerinin Kaldırılması Hakkında Kanun",
      "65 YAŞINI DOLDURMUŞ MUHTAÇ GÜÇSÜZ VE KİMSESİZ TÜRK VATANDAŞLARINA AYLIK BAĞLANMASI HAKKINDA KANUN",
      "65 yaş aylığı kanunu",
      "130 İLÇE KURULMASI HAKKINDA KANUN",
      "130 ilçenin kurulması kanunu",
      "4 İL VE 5 İLÇE KURULMASI HAKKINDA KANUN",
    ];
    for (const metin of adlar) expect(adOku(metin), metin).toMatchObject({ numaralar: [], ad: metin, yedekAd: null });
    for (const no of ["193", "81"]) expect(nolar(`${no} Yasası`)).toEqual([no]);
    expect(nolar("552 Yaş Sebze ve Meyve Ticaretinin Düzenlenmesi ve Toptancı Halleri Hakkında KHK")).toEqual(["552"]); // yaş iki hanelidir
    expect(nolar("5442 İl İdaresi Kanunu")).toEqual(["5442"]);
  });

  test("adın başındaki sayı ya da numara ardındaki kanun numarasını gizlemez", () => {
    expect(adOku("3 Mart 1340 Tarihli Kanunla Kalan Mallar Hakkında Kanun (4071)")).toMatchObject({ numaralar: [{ no: "4071" }], ad: "3 Mart 1340 Tarihli Kanunla Kalan Mallar Hakkında Kanun" });
    expect(adOku("4044 4 Aralık 1994 Günü Ara Seçim Yapılması Hakkında Kanun")).toMatchObject({ numaralar: [{ no: "4044" }], ad: "4 Aralık 1994 Günü Ara Seçim Yapılması Hakkında Kanun" });
    expect(adOku("477 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması Hakkında KHK (698)")).toMatchObject({ numaralar: [{ no: "698" }], ad: "477 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname" });
  });

  test("tür süzgeci kanunu dışlıyorsa çıplak sayı olduğu gibi kalır", () => {
    expect(adOku("Gelir Vergisi Kanunu 40", { numaraYolu: false })).toMatchObject({ numaralar: [], ad: "Gelir Vergisi Kanunu", atif: { yazilan: "40" } });
    expect(adOku("130 Okul Kurulması Hakkında Kanun", { numaraYolu: false })).toMatchObject({ numaralar: [], ad: "130 Okul Kurulması Hakkında Kanun", atlanan: null });
  });
});

describe("adOku: addan sonraki madde atfı aramaya girmez", () => {
  test.each([
    ["TCK 141", "5237", "141"],
    ["TCK 141/2", "5237", "141"],
    ["CMK 231/5", "5271", "231"],
    ["CMK 231/5-14", "5271", "231"],
    ["KVKK 5/2-f", "6698", "5"],
    ["TBK m. 344", "6098", "344"],
    ["TBK md.344/1", "6098", "344"],
    ["TBK m344", "6098", "344"],
    ["TBK 344. md.", "6098", "344"],
    ["TBK'nın 344'üncü maddesi", "6098", "344"],
    ["TCK 53/A", "5237", "53/A"],
    ["TCK madde 141, fıkra 2", "5237", "141"],
    ["KVKK 5 inci maddesinin ikinci fıkrasının (f) bendi", "6698", "5"],
    ["İİK m. 72/son", "2004", "72"],
    ["İş K. 17", "4857", "17"],
    ["4857 sayılı İş Kanunu md. 25/II-g", "4857", "25"], // Romen rakamı fıkradır
    ["İş Kanunu 1475/14", "1475", "14"],
    ["İş Kanunu 1475 / 14", "1475", "14"],
    ["İş Kanunu 25/I", "", "25"],
    ["Anayasa 90", "2709", "90"],
    ["Anayasanın 90. maddesi", "2709", "90"],
    ["5237 sayılı TCK 141", "5237", "141"],
    ["TCK 5237 m. 141", "5237", "141"],
    ["TCK (5237) madde 141/2", "5237", "141"],
    ["4857 İş Kanunu madde 17", "4857", "17"],
    ["İş Kanunu (4857 sayılı Kanun) m. 17", "4857", "17"],
    ["5651 sayılı Kanun'un 8/A maddesinin", "5651", "8/A"],
    ["5651 sayılı Kanunun 8. maddesi", "5651", "8"],
    ["5237 m. 141", "5237", "141"],
    ["CBK 1 m. 5", "1", "5"],
    ["CBK 1/5", "1", "5"],
    ["375 sayılı KHK 5/2", "375", "5"],
    ["193 sayılı Gelir Vergisi Kanunu 40", "193", "40"],
    ["4/12/2004 tarihli ve 5271 sayılı CMK 231/5", "5271", "231"],
    ["İş K. m. 17/2", "4857", "17"],
    ["TCK 5237 141/2", "5237", "141"],
    ["TCK 5237 madde 2. fıkra", "5237", "2"], // 5237 madde olamaz
    ["Gelir Vergisi Kanunu 193 m40", "193", "40"],
    ["Gelir Vergisi Kanunu 193 madde 40 fıkra 1", "193", "40"],
    ["İş Kanunu 4857, 17. maddesi", "4857", "17"],
    ["İş Kanunu (4857) 17 nci maddesi", "4857", "17"],
    ["İş Kanunu (4857) 17 nci madde 1 ve 2. fıkra", "4857", "17"],
    ["Sermaye Piyasası Kanununun (6362) 5. maddesi", "6362", "5"],
    ["Türk Ceza Kanununun 141", "", "141"],
    ["TCK mad. 141", "5237", "141"],
    ["TBK 344 md", "6098", "344"],
    ["TBK 344. madde 1 ve 2. fıkra", "6098", "344"],
    ["TCK 141 madde 2. fıkra", "5237", "141"],
    ["TCK 141 maddesinin 1 ve 2. fıkraları", "5237", "141"],
    ["TCK 141 inci maddesinin 2 numaralı fıkrası", "5237", "141"],
    ["TCK 141. maddesinin 2, 3 ve 4. fıkraları", "5237", "141"],
    ["TCK 141, 2. fıkra", "5237", "141"],
    ["TCK 141/2 ve 3", "5237", "141"],
    ["HMK 353/1 son cümle", "6100", "353"],
    ["HMK 353/1 b 6", "6100", "353"],
    ["İş Kanunu 25 II", "", "25"],
  ])("%s → numara %s, madde %s", (metin, no, madde) => {
    const o = adOku(metin);
    expect(o.numaralar.map((n) => n.no)).toEqual(no === "" ? [] : [no]);
    expect(o.atif).toMatchObject({ madde });
    expect(`${o.ad ?? ""} ${o.metin}`).not.toMatch(/m(?:d|adde)?\b.*\d|141|344/u);
  });

  test.each([
    ["Gelir Vergisi Kanunu madde 5", "Gelir Vergisi Kanunu", "madde 5"],
    ["Gelir Vergisi Kanunu'nun 5. maddesi", "Gelir Vergisi Kanunu", "5. maddesi"],
    ["Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun m. 5", "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", "m. 5"],
    ["İdarenin Teşkilatı Hakkında KHK madde 5", "İdarenin Teşkilatı Hakkında Kanun Hükmünde Kararname", "madde 5"],
    ["Mesafeli Sözleşmeler Yönetmeliği madde 9", "Mesafeli Sözleşmeler Yönetmeliği", "madde 9"],
    ["Gelir Vergisi Kanunu 40, 41. maddeleri", "Gelir Vergisi Kanunu", "40, 41. maddeleri"],
  ])("numarası bilinmeyen adda da: %s", (metin, ad, yazilan) => {
    expect(adOku(metin)).toMatchObject({ numaralar: [], ad, metin: metin.slice(0, metin.indexOf(yazilan)).trim(), atif: { yazilan } });
  });

  test("tebliğin adındaki numara adla kalır", () => {
    expect(adOku("Vergi Usul Kanunu Genel Tebliği (Sıra No: 538) madde 5")).toMatchObject({ kendi: { no: "538" }, ad: "Vergi Usul Kanunu Genel Tebliği Sıra No 538", atif: { yazilan: "madde 5", madde: "5" } });
  });

  test("tamlayan eki addan ayrılır: kaynak `Kanununun`u `KANUNU` ile eşitlemez, mülga hükümler belgesini getirir", () => {
    for (const [metin, ad] of [
      ["Türk Ticaret Kanununun 5. maddesi", "Türk Ticaret Kanunu"],
      ["TÜRK TİCARET KANUNUNUN 5. MADDESİ", "TÜRK TİCARET KANUNU"],
      ["Aile Bakanlığının Teşkilatı Hakkında Kanunun 5. maddesi", "Aile Bakanlığının Teşkilatı Hakkında Kanun"],
      ["Bağış Hakkında Kararnamenin 5. maddesi", "Bağış Hakkında Kararname"],
      ["Mesafeli Sözleşmeler Yönetmeliğinin 9. maddesi", "Mesafeli Sözleşmeler Yönetmeliği"],
      ["Mesafeli Sözleşmelere Dair Yönetmeliğin 9. maddesi", "Mesafeli Sözleşmelere Dair Yönetmelik"],
      ["MESAFELİ SÖZLEŞMELERE DAİR YÖNETMELİĞİN 9. MADDESİ", "MESAFELİ SÖZLEŞMELERE DAİR YÖNETMELİK"],
      ["Mesafeli Sözleşmelere Dair Tebliğin 5. maddesi", "Mesafeli Sözleşmelere Dair Tebliğ"],
      ["Amme Alacaklarının Tahsil Usulü Hakkında 6183 sayılı Kanunun 48. maddesi", "Amme Alacaklarının Tahsil Usulü Hakkında Kanun"],
      ["Türk Ticaret Kanununun", "Türk Ticaret Kanunu"],
      ["Türk Ticaret Kanununun (6102)", "Türk Ticaret Kanunu"],
      ["Türk Ticaret Kanununun 18", "Türk Ticaret Kanunu"],
      ["Is Yasasinin", "Is Kanunu"],
    ] as const)
      expect(adOku(metin), metin).toMatchObject({ ad });
    expect(adOku("Türk Ticaret Kanununun Yürürlüğü").ad).toBe("Türk Ticaret Kanununun Yürürlüğü");
    expect(adOku("Anayasa Mahkemesinin").ad).toBe("Anayasa Mahkemesinin");
  });

  test("ek, geçici, mükerrer ve birden çok maddenin adresi yoktur", () => {
    for (const metin of ["TMK geçici madde 3", "TMK ek m. 2", "VUK mükerrer 257", "TCK 141 ve 142", "TCK 141-142", "TCK 141, 142", "TCK 141 vd.", "TCK fıkra 2 madde 141", "TCK 5. ek maddesi", "TCK 5 ve 6", "TCK 5-6. maddeleri", "TCK 141/2 ve 142", "TCK m. 141 ve m. 142", "TCK 141 madde 2"])
      expect(adOku(metin), metin).toMatchObject({ ad: metin.slice(0, 3), atif: { yazilan: metin.slice(4).replace(/\.$/u, ""), madde: null } });
    expect(adOku("KHK 375 ek madde 2")).toMatchObject({ numaralar: [{ no: "375" }], atif: { yazilan: "ek madde 2", madde: null } });
  });

  test("atıf olmayan ek ve başka türdeki yalın sayı kalır", () => {
    for (const metin of ["Vergi Usul Kanunu Genel Tebliği 538", "34109 Gelir Vergisi Genel Tebliği", "Mesafeli Sözleşmeler Yönetmeliği ek 2", "İş Kanunu madde 17 ihbar süresi", "kira sözleşmesi madde 344", "madde 141", "TCK madde", "TCK m. 12345", "KVKK 2019/10"]) expect(adOku(metin), metin).toMatchObject({ metin, atif: null });
    expect(adOku("madde 141", { mevzuatNo: "5237" })).toMatchObject({ numaralar: [{ no: "5237" }], ad: null, atif: { madde: "141" } }); // numara ayrıca verilmiş
  });
});

describe("islecli: ajan kaynağın diliyle mi süzüyor?", () => {
  test("numarasıyla anılan mevzuatta son tür sözcüğüne kadarki tırnak adın yazımıdır", () => {
    for (const ifade of [
      '2779 sayılı Bazı Kanunlardaki "Devlet Başkanı" Unvanının "Cumhurbaşkanı" Olarak Değiştirilmesi Hakkında Kanun',
      '4762 sayılı "İstanbul Elektrik, Tramvay ve Tünel İşletmeleri İdaresi"ne Devrine Dair Kanun',
      '6098 sayılı "Türk Borçlar Kanunu"',
      "6098 sayılı “Türk Borçlar Kanunu”nun 344. maddesi",
      "6098 sayılı Türk Borçlar Kanunu",
      '2779 Bazı Kanunlardaki "Devlet Başkanı" Unvanının Değiştirilmesi Hakkında Kanun',
      'Bazı Kanunlardaki "Devlet Başkanı" Unvanının Değiştirilmesi Hakkında Kanun (2779)',
      '"İş Kanunu" 4857',
      '310 sayılı "Gelir Vergisi Genel Tebliği"',
      '2012/3305 sayılı "Yatırımlarda Devlet Yardımları Hakkında Karar"',
    ])
      expect(islecli(ifade), ifade).toBe(false);
  });

  test("numaranın yanındaki tırnaklı kısaltma da adın yazımıdır; numarasız ya da başka sözcükle birlikteyse işleçtir", () => {
    for (const ifade of ['5237 sayılı "TCK"', '5237 "TCK"', '6362 sayılı "SPK"']) expect(islecli(ifade), ifade).toBe(false);
    for (const ifade of ['"TCK"', '"SPK"', '5237 sayılı "TCK" tahrik', '5237 sayılı "tahrik"', '5237 sayılı "TCK" -tahrik']) expect(islecli(ifade), ifade).toBe(true);
  });

  test("ondan sonraki tırnak, numarasız ifadedeki tırnak ve `+`, `-` işleçtir", () => {
    for (const ifade of ['6098 sayılı Kanun "kira sözleşmesi"', '6098 sayılı "Türk Borçlar Kanunu" "kira sözleşmesi"', '5237 sayılı TCK "haksız tahrik"', '"Türk Borçlar Kanunu"', '6098 sayılı "Türk Borçlar Kanunu" -tahliye', "6098 sayılı +kira", '"Gelir Vergisi Kanunu" 40', '4857 "kıdem tazminatı"'])
      expect(islecli(ifade), ifade).toBe(true);
  });
});

describe("adOku: `yasa`, KHK ve CBK; kısaltma tablosu", () => {
  test.each([
    ["İş Yasası", "İş Kanunu"],
    ["İŞ YASASI", "İŞ KANUNU"],
    ["Basın Yasasında Değişiklik Yapılmasına Dair Yasa", "Basın Kanununda Değişiklik Yapılmasına Dair Kanun"],
    ["Olağanüstü Hal Kapsamında Alınması Gereken Tedbirler Hakkında KHK", "Olağanüstü Hal Kapsamında Alınması Gereken Tedbirler Hakkında Kanun Hükmünde Kararname"],
    ["Üst Kademe Kamu Yöneticileri Hakkında CBK", "Üst Kademe Kamu Yöneticileri Hakkında Cumhurbaşkanlığı Kararnamesi"],
    ["Anayasa Mahkemesinin Kuruluşu", "Anayasa Mahkemesinin Kuruluşu"], // ayrı sözcük
    ["yasama dokunulmazlığı", "yasama dokunulmazlığı"],
    ["yasal faiz", "yasal faiz"],
  ])("%s → ad: %s", (metin, ad) => {
    expect(adOku(metin)).toMatchObject({ numaralar: [], ad, metin });
  });

  test.each([
    ["KVKK", "6698"],
    ["kvkk'nın", "6698"],
    ["T.C.K.", "5237"],
    ["IYUK", "2577"],
    ["İş K.", "4857"],
    ["Elektronik Ticaret Kanunu", "6563"],
    ["E-Ticaret Yasası", "6563"],
    ["İnternet Yasası", "5651"],
    ["Anayasa", "2709"],
  ])("%s → %s", (metin, no) => {
    expect(adOku(metin).numaralar).toMatchObject([{ no, karsilik: { yazilan: metin } }]);
  });

  test.each([
    ["Turk Borclar Kanunu", "6098"],
    ["TURK CEZA KANUNU", "5237"],
    ["Is Kanunu", "4857"],
    ["Is Yasasi", "4857"],
    ["IIK", "2004"],
    ["Icra ve Iflas Kanunu", "2004"],
    ["İcra ve İflâs Kanunu", "2004"], // kaynak şapkalı yazımı da ayrı sayar
    ["Vergi Usûl Kanunu", "213"],
  ])("Türkçe karaktersiz ya da şapkalı yazılmış ad kaynakta bulunmaz, numarası aranır: %s → %s", (metin, no) => {
    expect(adOku(metin).numaralar).toMatchObject([{ no, karsilik: { yazilan: metin } }]);
    expect(adOku(metin, { numaraYolu: false }).numaralar).toEqual([]);
  });

  test("tablodaki her ad ve kısaltma Türkçe karaktersiz yazımıyla da yalnız kendi kanununu gösterir", () => {
    const karaktersiz = (ad: string): string => ad.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
    const yazimlar = KANUN_ADLARI.flatMap((g) => [g.ad, ...(g.digerAdlar ?? []), ...g.kisaltmalar].map((ad) => ({ ad, no: g.no })));
    expect(yazimlar.length).toBeGreaterThanOrEqual(62);
    expect(new Set(yazimlar.map(({ ad }) => karaktersiz(ad).toLowerCase().replace(/[^a-z]/gu, ""))).size).toBe(yazimlar.length); // çakışan kısaltma başka kanunu gösterirdi
    for (const { ad, no } of yazimlar) {
      const yazim = karaktersiz(ad);
      if (yazim !== ad) expect(nolar(yazim), yazim).toEqual(no === null ? [] : [no]);
    }
  });

  test("resmî ad, çok anlamlı kısaltma ve başka sözcüklerle yazılmış kısaltma ad yolunda kalır", () => {
    for (const metin of ["Türk Borçlar Kanunu", "Kişisel Verilerin Korunması Kanunu", "BK", "MK", "BK 344", "TBK kira sözleşmesi"]) expect(nolar(metin), metin).toEqual([]);
  });

  test("numaranın yanındaki kısaltma başka kanununsa onun numarası da denenir", () => {
    expect(nolar("213 sayılı VUK")).toEqual(["213"]);
    expect(nolar("213 sayılı KVKK")).toEqual(["213", "6698"]);
  });
});

describe("yazimOnerisi: ifade bulunamadıysa nasıl yazılacağı", () => {
  const TANINMAYAN = (kisaltmalar: string) => `tanınmayan kısaltma: ${kisaltmalar}; kanunun adını ya da numarasını yazın`;
  const HARF = "ifadede Türkçe karakter (ç, ğ, ı, İ, ö, ş, ü) yok, kaynak onları ayrı harf sayar; adda varsa Türkçe karakterlerle yazın";

  // `XYK`, `XEK`, `XİK` uydurmadır: tablo büyüse de tanınmaz.
  test.each([
    ["XYK", [TANINMAYAN("XYK")]],
    ["XYK'nın", [TANINMAYAN("XYK")]],
    ["XYK m. 107", [TANINMAYAN("XYK")]],
    ["XYK Kanunu", [TANINMAYAN("XYK")]],
    ["XYK KANUNU", [TANINMAYAN("XYK")]],
    ["XYK ve XEK, XYK", [TANINMAYAN("XYK, XEK")]],
    ["KVKK Kanunu", ["kısaltma açılmadan arandı, açık adıyla yazın: KVKK = Kişisel Verilerin Korunması Kanunu"]],
    ["TCK ve CMK", ["kısaltma açılmadan arandı, açık adıyla yazın: TCK = Türk Ceza Kanunu, CMK = Ceza Muhakemesi Kanunu"]],
    ["BK", ["birden çok kanunun kısaltması: BK (818, 6098); numarasını yazın"]],
    ["Kamu Ihale Kanunu", [HARF]],
    ["KAMU IHALE KANUNU", [HARF]],
    ["is sagligi", [HARF]],
    ["XYK Teblig", [TANINMAYAN("XYK"), HARF]],
    ["XİK", [TANINMAYAN("XİK")]], // ünlüsü var: ancak tek başınaysa kısaltmadır
    ["XİK 22/D", [TANINMAYAN("XİK")]],
    ["XEK", [TANINMAYAN("XEK")]], // kısaltmada Türkçe karakter aranmaz
  ])("%s", (metin, oneriler) => expect(yazimOnerisi(metin, true)).toEqual(oneriler));

  test("tebliğin, kararın, yönetmeliğin numarası istenmez", () => {
    expect(yazimOnerisi("XYK Tebliği", false)).toEqual(["tanınmayan kısaltma: XYK; açık adını yazın"]);
  });

  test("olağan yazım öneri doğurmaz: tümü büyük ad, KHK ve CBK, Romen rakamı, yalnız tür", () => {
    for (const metin of ["Kamu İhale Kanunu", "KAMU İHALE KANUNU", "Sağlık KHK", "Sağlık Hakkında CBK", "Bütçe Kanunu XII. Bölüm", "9999 sayılı Kanun", "Kanun", "2024/7"]) expect(yazimOnerisi(metin, true), metin).toEqual([]);
  });
});

describe("numarayiDenetle: numaranın belgesi, aranan mevzuat mı?", () => {
  const belge = (tur: string, ad: string): MevzuatKunye => ({ tip: "mevzuat", kaynak: "bedesten", kimlik: `bedesten_mevzuat:${tur}-${ad.length}`, mevzuat_no: "1", ad, tur, tertip: null, rg_tarihi: null, rg_sayisi: null, gerekce_id: null, resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/1", tr_uri: null, validity_signal: null, bayatlik: null, consensus_signal: null });
  const denetle = (metin: string, belgeler: MevzuatKunye[], secenek?: Parameters<typeof adOku>[1]) => {
    const okuma = adOku(metin, secenek);
    return numarayiDenetle(belgeler, okuma.numaralar[0]!, okuma);
  };
  const TBK = belge("KANUN", "TÜRK BORÇLAR KANUNU");

  test("adın hiçbir ayırt edici sözcüğü tutmuyorsa uymuyordur; biri tutuyorsa eksikler söylenir", () => {
    expect(denetle("6098 sayılı Türk Borçlar Kanunu", [TBK])).toMatchObject({ uyum: "tutuyor", eksik: [] });
    expect(denetle("6098 sayılı İş Kanunu", [TBK]).uyum).toBe("tutmuyor");
    expect(denetle("6098 sayılı İŞ KANUNU", [TBK]).uyum).toBe("tutmuyor"); // tümü büyük yazılmış ad kısaltma değildir
    expect(denetle("4734 sayılı Kamu Görevlileri Kanunu", [belge("KANUN", "KAMU İHALE KANUNU")])).toMatchObject({ uyum: "kismi", eksik: ["Görevlileri"] });
  });

  test("ek, şapka, Türkçe karakter ve yaygın ad farkı uymazlık değildir", () => {
    for (const [metin, ad] of [
      ["6502 sayılı Tüketiciyi Koruma Kanunu", "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN"],
      ["6706 sayılı Cezai Konularda Adli İş Birliği Kanunu", "CEZAÎ KONULARDA ULUSLARARASI ADLÎ İŞ BİRLİĞİ KANUNU"],
      ["6098 sayili Turk Borclar Kanunu", "TÜRK BORÇLAR KANUNU"],
      ["5411 sayılı Banka Kanunu", "BANKACILIK KANUNU"],
      ["6698 sayılı Veri Koruma Kanunu", "KİŞİSEL VERİLERİN KORUNMASI KANUNU"],
    ] as const)
      expect(denetle(metin, [belge("KANUN", ad)]).uyum, metin).not.toBe("tutmuyor");
    expect(denetle("6446 sayılı Elektronik Kanunu", [belge("KANUN", "ELEKTRİK PİYASASI KANUNU")]).uyum).toBe("tutmuyor"); // benzeyen sözcük aynı sözcük değildir
  });

  test("tablo: numaraya bağlı kısaltma ve ad uyar, başka numaraya bağlı olan ortak sözcüğe karşın uymaz", () => {
    const vuk = belge("KANUN", "VERGİ USUL KANUNU");
    expect(denetle("213 sayılı VUK", [vuk]).uyum).toBe("tutuyor");
    expect(denetle("765 sayılı TCK", [belge("MULGA", "TÜRK CEZA KANUNU")]).uyum).toBe("tutuyor");
    expect(denetle("213 sayılı KVKK", [vuk]).uyum).toBe("tutmuyor");
    expect(denetle("6098 sayılı Türk Ticaret Kanunu", [TBK]).uyum).toBe("tutmuyor"); // «Türk» ikisinde de var
    expect(denetle("6100 sayılı BK", [belge("KANUN", "HUKUK MUHAKEMELERİ KANUNU")]).uyum).toBe("tutmuyor");
    expect(denetle("3713 sayılı Türk Medeni Kanunu", [belge("KANUN", "TERÖRLE MÜCADELE KANUNU")]).uyum).toBe("tutmuyor"); // 3713 yalnız TMK kısaltmasıyla ortaktır
    expect(denetle("KVKK", [belge("KANUN", "KİŞİSEL VERİLERİN KORUNMASI KANUNU")]).uyum).toBe("tutuyor");
    expect(denetle("3713 sayılı TMK", [belge("KANUN", "TERÖRLE MÜCADELE KANUNU")]).uyum).toBe("tutuyor"); // adda `TMK`nin açılımı yok, bağı tablo kurar
  });

  test("kısaltmanın numarası kanun ya da mülga kayıt değilse belge o kanun değildir", () => {
    const karar = belge("CB_KARAR", "BAKÜ-TİFLİS-CEYHAN HAM PETROL BORU HATTI PROJESİ HAKKINDA KARAR");
    const mulga = belge("MULGA", "CEZA MUHAKEMELERİ USULÜ KANUNU");
    for (const baskaTur of [karar, belge("CB_KARAR", "CEZA İNFAZ KURUMLARININ YERLERİ HAKKINDA KARAR")]) expect(denetle("CMUK", [baskaTur]).uyum, baskaTur.ad).toBe("tutmuyor"); // ortak sözcük yetmez
    expect(denetle("1412 sayılı CMUK", [karar]).uyum).toBe("tutmuyor");
    expect(denetle("CMUK", [karar, mulga])).toMatchObject({ uyum: "tutuyor", ogeler: [mulga, karar] }); // 1412'nin canlıdaki iki kaydı
  });

  test("tabloda olmayan kısaltma, madde atfı ve türden sonra yazılan konu denetlenmez", () => {
    for (const metin of ["5809 sayılı EHK", "5809 sayılı EHK 51. maddesi", "5809 sayılı Kanunun 51. maddesi", "5809 sayılı Kanun kişisel verilerin işlenmesi", "5809 sayılı"]) expect(denetle(metin, [belge("KANUN", "ELEKTRONİK HABERLEŞME KANUNU")]).uyum, metin).toBe("tutuyor");
  });

  test("birden çok türlü ad: belgenin adı ifadenin bütün sözcüklerini taşımalı", () => {
    const metin = "7194 sayılı Dijital Hizmet Vergisi ile Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun";
    expect(denetle(metin, [belge("KANUN", "DİJİTAL HİZMET VERGİSİ İLE BAZI KANUNLARDA VE 375 SAYILI KANUN HÜKMÜNDE KARARNAMEDE DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN")]).uyum).toBe("tutuyor");
    expect(denetle("3194 sayılı İmar Kanununda Değişiklik Yapılması Hakkında Kanun", [belge("KANUN", "İMAR KANUNU")]).uyum).toBe("tutmuyor");
    expect(denetle("3194 sayılı İmar Kanununa İlişkin Kanun", [belge("KANUN", "İMAR KANUNU")]).uyum).toBe("tutmuyor"); // ayırt edici sözcüğü tutar, ama belge içteki kanunun kendisidir
  });

  test("ad yalın türden sonra yazılmışsa belge, adı ifadedekinin kendisiyse odur", () => {
    for (const metin of ["6098 sayılı Kanun, Türk Borçlar Kanunu", "6098 sayılı Kanun Türk Borçlar Kanunu m. 49"]) expect(denetle(metin, [TBK]).uyum, metin).toBe("tutuyor");
    for (const [metin, ad] of [["4735 sayılı Kanun, Kamu İhale Kanunu", "KAMU İHALE SÖZLEŞMELERİ KANUNU"], ["4857 sayılı Kanun, İş Mahkemeleri Kanunu", "İŞ KANUNU"]] as const) expect(denetle(metin, [belge("KANUN", ad)]).uyum, metin).toBe("tutmuyor");
  });

  test("sıra: önce adı tutan, sonra ifadenin söylediği tür, sonra mülgası; öbürleri kalır", () => {
    const karar = belge("CB_KARAR", "BAZI ALANLARIN RİSKLİ ALAN İLANI HAKKINDA KARAR");
    const mulga = belge("MULGA", "BORÇLAR KANUNU");
    const kanun = belge("KANUN", "YÜRÜRLÜKTEKİ KANUN");
    const khk = belge("KHK", "BİR KANUN HÜKMÜNDE KARARNAME");
    const cbk = belge("CB_KARARNAME", "BİR CUMHURBAŞKANLIĞI KARARNAMESİ");
    const sira = (metin: string, belgeler: MevzuatKunye[]) => denetle(metin, belgeler).ogeler.map((o) => o.tur);
    expect(sira("818 sayılı Kanun", [karar, mulga, kanun])).toEqual(["KANUN", "MULGA", "CB_KARAR"]);
    expect(sira("818 sayılı Borçlar Kanunu", [karar, kanun, mulga])).toEqual(["MULGA", "KANUN", "CB_KARAR"]);
    expect(sira("2 sayılı Cumhurbaşkanlığı Kararnamesi", [khk, kanun, mulga, belge("MULGA_CBK", "KALKMIŞ BİR CUMHURBAŞKANLIĞI KARARNAMESİ"), cbk])).toEqual(["CB_KARARNAME", "MULGA_CBK", "KHK", "KANUN", "MULGA"]); // kalkmış kanun kararname isteğinde başka türdendir
    expect(sira("2 sayılı KHK", [kanun, cbk, khk])).toEqual(["KHK", "KANUN", "CB_KARARNAME"]);
    expect(sira("2 sayılı Kararname", [kanun, cbk, khk])).toEqual(["CB_KARARNAME", "KHK", "KANUN"]);
    expect(sira("2 sayılı", [karar, khk, kanun])).toEqual(["CB_KARAR", "KHK", "KANUN"]); // tür söylenmedi: kaynağın sırası
  });

  test("ifade yalnız tür söylüyorsa ve o türde belge yoksa bu bilinir", () => {
    expect(denetle("6098 sayılı KHK", [TBK]).uyum).toBe("tur_yok");
    expect(denetle("818 sayılı Kanun", [belge("MULGA", "BORÇLAR KANUNU")]).uyum).toBe("tutuyor"); // kalkmış kanun da kanundur
    expect(denetle("818 sayılı Kanun", [belge("", "BORÇLAR KANUNU")]).uyum).toBe("tutuyor"); // tür okunamadı
  });
});

describe("aranmayanNumaralar: türü yazılmamış adın yanındaki sayı", () => {
  const bak = (ifade: string, ilk?: { ad: string; mevzuat_no: string }) => aranmayanNumaralar(ifade, adOku(ifade), ilk);

  test("2100'den büyük sayı nerede yazılırsa yazılsın, küçük sayı yalnız adın önündeyse kanun numarası olabilir", () => {
    for (const ifade of ["4734 kamu ihale", "kamu ihale 4734", "kamu 4734 ihale", "kamu ihale (4734)", "4734/10 kamu ihale", "4734 kamu ihale 10", "4734 kamu ihale 4734"]) expect(bak(ifade), ifade).toEqual(["4734"]);
    expect(bak("4734 4735 kamu ihale")).toEqual(["4734", "4735"]);
    for (const no of ["100", "657", "1899", "2101", "20237"]) expect(bak(`${no} deneme konusu`), no).toEqual([no]);
    expect(bak("4857 25/II")).toEqual(["4857"]);
    for (const ifade of ["6698 veri ihlali", "5490 nüfus hizmetleri", "5510 prim borcu", "4857 işçi alacağı", "5302 il özel idaresi"]) expect(bak(ifade), ifade).toEqual([ifade.slice(0, 4)]); // birim ve sayılan değil, ad
  });

  test("yıl, sıra, miktar, madde ve sayılan şey numara değildir", () => {
    for (const ifade of ["1900 deneme konusu", "2100 deneme konusu", "2023 bütçe", "99 deneme konusu", "100. yıl kutlaması", "344'üncü kira", "130 ilçe kurulması", "1453 yılı", "devlet memurları 657", "yükseköğretim 5", "158 madde dolandırıcılık", "158/1 nitelikli dolandırıcılık", "123 456 deneme", "657"]) expect(bak(ifade), ifade).toEqual([]);
    for (const ifade of ["3600 ek gösterge", "7200 prim günü", "7200 gün prim", "5000 TL ceza", "2500 m² arsa", "10000 euro", "12345678901 kimlik", "5000a deneme"]) expect(bak(ifade), ifade).toEqual([]);
  });

  test("tür yazılmışsa, numara okunduysa, ilk sonuç o numaranınsa ya da adında yazıyorsa girmez", () => {
    for (const ifade of ["iş kanunu 4857 ihbar", "5809 EHK", "4734 sayılı kamu ihale"]) expect(bak(ifade), ifade).toEqual([]);
    expect(bak("4734 kamu ihale", { ad: "KAMU İHALE KANUNU", mevzuat_no: "4734" })).toEqual([]);
    expect(bak("4734 4735 kamu ihale", { ad: "KAMU İHALE SÖZLEŞMELERİ KANUNU", mevzuat_no: "4735" })).toEqual([]);
    const DEGISTIREN = { ad: "4734 SAYILI KAMU İHALE KANUNUNDA VE 2942 SAYILI KANUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", mevzuat_no: "4964" };
    expect(bak("4734 ihale değişiklik", DEGISTIREN)).toEqual([]);
    expect(bak("4734 4735 ihale değişiklik", DEGISTIREN)).toEqual(["4735"]);
    for (const ifade of ["4734 kamu ihale", "ihale 4734", "4734 kamu ihale 5", "4734 kamu ihale madde 5"]) expect(bak(ifade, DEGISTIREN), ifade).toEqual(["4734"]); // ad, içte anılan kanunun
    expect(bak("2942 acele kamulaştırma", DEGISTIREN)).toEqual(["2942"]); // içte yalnız numarası yazıyor
    expect(bak("130 okul", { ad: "130 OKUL KURULMASI HAKKINDA KANUN", mevzuat_no: "3645" })).toEqual([]); // sayı belgenin kendi adından
    expect(bak("4734 kamu ihale", { ad: "KAMU İHALE SÖZLEŞMELERİ KANUNU", mevzuat_no: "4735" })).toEqual(["4734"]);
  });
});

// --- birden çok kanun ---------------------------------------------------------------------------------------------------------

describe("ifadede ayrı ayrı anılan kanunlar", () => {
  /** Her kanunun numarası (yoksa adı) ve varsa madde atfı. */
  const ayri = (ifade: string) => ayriKanunlar(ifade).map((o) => [o.numaralar[0]?.no ?? o.ad, ...(o.atif === null ? [] : [o.atif.yazilan])].join(" "));

  test.each([
    ["6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu", ["6098", "6102"]],
    ["4734 sayılı Kamu İhale Kanunu ve 4735 sayılı Kamu İhale Sözleşmeleri Kanunu", ["4734", "4735"]],
    ["4857 SAYILI İŞ KANUNU, 5510 SAYILI SOSYAL SİGORTALAR VE GENEL SAĞLIK SİGORTASI KANUNU", ["4857", "5510"]],
    ["6098 sayılı Türk Borçlar Kanunu 6102 sayılı Türk Ticaret Kanunu", ["6098", "6102"]],
    ["11/1/2011 tarihli ve 6098 sayılı Türk Borçlar Kanunu ile 13 Ocak 2011 tarihli ve 6102 sayılı Türk Ticaret Kanunu", ["6098", "6102"]],
    ["6098 sayılı Türk Borçlar Kanunu (TBK) ile 6102 sayılı Türk Ticaret Kanunu (TTK)", ["6098", "6102"]],
    ["6100 sayılı Kanun (Hukuk Muhakemeleri Kanunu) ile 2004 sayılı Kanun (İcra ve İflas Kanunu)", ["6100", "2004"]],
    ["4857 sayılı Kanun ile 5510 sayılı Kanun", ["4857", "5510"]],
    ["657 sayılı Devlet Memurları Kanunu ve 375 sayılı KHK", ["657", "375"]],
    ["6362 sayılı SPK ile 6102 sayılı TTK", ["6362", "6102"]],
    // madde atıfları kendi kanununda kalır
    ["6098 sayılı Türk Borçlar Kanunu madde 49 ve 6102 sayılı Türk Ticaret Kanunu madde 18", ["6098 madde 49", "6102 madde 18"]],
    ["4734 sayılı Kamu İhale Kanununun 5. maddesi ile 4735 sayılı Kanunun 7. maddesi", ["4734 5. maddesi", "4735 7. maddesi"]],
    ["TBK m. 49 ve 50 ile TTK m. 18", ["6098 m. 49 ve 50", "6102 m. 18"]],
    // numarası tablodan bilinen ad ve kısaltma
    ["Türk Borçlar Kanunu ile Türk Ticaret Kanunu", ["6098", "6102"]],
    ["İcra ve İflas Kanunu ve Hukuk Muhakemeleri Kanunu", ["2004", "6100"]],
    ["6098 sayılı Türk Borçlar Kanunu ve TTK", ["6098", "6102"]],
    ["TBK ile 4734 sayılı Kamu İhale Kanunu", ["6098", "4734"]],
    // numarası bilinmeyen ad adıyla aranacaktır
    ["Deniz İş Kanunu ile 5510 sayılı Kanun", ["Deniz İş Kanunu", "5510"]],
    ["5510 sayılı Kanunun 4. maddesi ve Deniz İş Kanununun 20. maddesi", ["5510 4. maddesi", "Deniz İş Kanunu 20. maddesi"]],
    ["Kamu İhale Kanunu ve Kamu İhale Sözleşmeleri Kanunu", ["Kamu İhale Kanunu", "Kamu İhale Sözleşmeleri Kanunu"]],
    ["4857 sayılı Kanun ve İş Mahkemeleri Kanunu", ["4857", "İş Mahkemeleri Kanunu"]],
    // üç kanun; tür sözcüğü ortak
    ["4857 sayılı İş Kanunu, 6098 sayılı Türk Borçlar Kanunu ve 5510 sayılı Kanun", ["4857", "6098", "5510"]],
    ["4857 ve 5510 sayılı Kanunlar", ["4857", "5510"]],
    ["5510 sayılı, 506 sayılı ve 1479 sayılı Kanunlar", ["5510", "506", "1479"]],
    // aynı kanun iki kez anılmışsa birdir
    ["TBK m. 49 ve 6098 sayılı Kanun m. 50", ["6098 m. 49", "6098 m. 50"]],
  ])("%s", (ifade, beklenen) => expect(ayri(ifade)).toEqual(beklenen));

  test("tek mevzuat bölünmez: adında bağlaç ya da başka kanunların numarası olan ad, değişiklik kanunu, konu, liste, çok anlamlı kısaltma", () => {
    for (const ifade of [
      "6098 sayılı Türk Borçlar Kanunu", "2004 sayılı İcra ve İflas Kanunu", "TBK m. 49 ve 50", "4734 sayılı Kamu İhale Kanununun 5 ve 6. maddeleri",
      "6493 sayılı Ödeme ve Menkul Kıymet Mutabakat Sistemleri, Ödeme Hizmetleri ve Elektronik Para Kuruluşları Hakkında Kanun",
      "657 sayılı Devlet Memurları Kanunu ile 926 sayılı Türk Silahlı Kuvvetleri Personel Kanununda Değişiklik Yapılması Hakkında Kanun",
      "14.7.1965 tarihli ve 657 sayılı, 8.6.1949 tarihli ve 5434 sayılı Kanunların Bazı Maddelerinde Değişiklik Yapılması Hakkında Kanun",
      "4353, 5539, 6200 ve 6760 sayılı Kanunlarda Yer Alan Parasal Sınırların Saptanmasına Dair Kanun",
      "477 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması Hakkında KHK", "Türk Borçlar Kanunu ve kira", "TBK ve kira sözleşmesi", "BK ile MK", "4734 sayılı Kamu İhale Kanunu ve Kamu İhale Genel Tebliği",
      "iş ve sosyal güvenlik", "2012/3305 sayılı Karar ve 2011/1 sayılı Karar", "",
      // virgülden ya da çizgiden sonraki ad numaranın adıdır
      "4857 sayılı Kanun, İş Mahkemeleri Kanunu", "5237 sayılı Kanun, Türk Ceza Kanunu m. 157", "4734 sayılı Kanun - Kamu İhale Kanunu",
      // adı büyük, `sayılı`sı küçük yazılmış tek kanun: `İCRA`, `KAN`, `TÜRK` kısaltma değildir
      "2004 sayılı İCRA VE İFLAS KANUNU", "5624 sayılı KAN VE KAN ÜRÜNLERİ KANUNU", "4733 sayılı TÜTÜN, TÜTÜN MAMULLERİ VE ALKOL PİYASASININ DÜZENLENMESİNE DAİR KANUN",
      // bir parçası kanun değil
      "Eğitim Hizmetleri Vergisinin İhdası ile 3074 sayılı Akaryakıt Tüketim Vergisi Kanunu, Deniz İş Kanunu",
      // yarım bırakılmış ad: çekimli tür, türden sonra süren söz, büyük harfli metinde sıradan sözcük
      "213 SAYILI VERGİ USUL KANUNU VE 3065 SAYILI KATMA DEĞER VERGİSİ KANUNUNDA", "657 sayılı Devlet Memurları Kanununun 1327 sayılı Kanunla", "MÜLGA 2613 VE 766 SAYILI KANUNLARLA HAZİNE ADINA TESCİL",
      "2613 sayılı Kanun ve 766 sayılı Kanun kapsamında tescil", "bu Kanun ile diğer kanun hükümleri", "657 SAYILI DEVLET MEMURLARI KANUNU, 926 SAYILI TÜRK",
    ]) expect(ayri(ifade), ifade).toEqual([]);
  });

  test("bir parçası `eski kanun` gibi adsızsa belli kanun yine ayrılır; hiçbiri belli değilse ifade bölünmez", () => {
    for (const [ifade, beklenen] of [
      ["Türk Ceza Kanunu ile eski kanun", ["5237", "eski kanun"]], ["eski kanun ile Türk Ceza Kanunu", ["eski kanun", "5237"]], ["4857 sayılı İş Kanunu ile mülga kanun", ["4857", "mülga kanun"]], ["mülga kanun ile 4857 sayılı İş Kanunu", ["mülga kanun", "4857"]],
      ["Türk Borçlar Kanunu m. 49 ile eski kanun m. 41", ["6098 m. 49", "eski kanun m. 41"]], ["yeni kanun ve 818 sayılı Kanun", ["yeni kanun", "818"]], ["818 sayılı Kanun ve yürürlükteki kanun", ["818", "yürürlükteki kanun"]], ["Deniz İş Kanunu ve önceki kanun", ["Deniz İş Kanunu", "önceki kanun"]],
      ["TCK, CMK ve mevcut kanun", ["5237", "5271", "mevcut kanun"]], ["Türk Ceza Kanunu ile eski kanun arasındaki farklar", ["5237", "eski kanun"]], ["İş Kanunu ile eski yasa", ["4857", "eski kanun"]], ["TBK ile mülga KHK", ["6098", "mülga Kanun Hükmünde Kararname"]],
      ["657 sayılı Devlet Memurları Kanunu ile bu Kanun", ["657", "bu Kanun"]], ["4734 sayılı Kamu İhale Kanunu ve diğer bazı kanun", ["4734", "diğer bazı kanun"]], ["2918 sayılı Karayolları Trafik Kanunu ile diğer kanun", ["2918", "diğer kanun"]], ["aynı kanun ile TMK", ["aynı kanun", "4721"]],
    ] as const) expect(ayri(ifade), ifade).toEqual(beklenen);
    for (const ifade of ["eski ve yeni kanun", "eski ve yeni kanun hükümleri", "eski kanun ile yeni kanun", "eski kanun ile yeni kanun arasındaki farklar", "önceki kanun ve yürürlükteki kanun", "mülga kanun, mevcut kanun", "eski yasa ile yeni yasa", "eski KHK ile yeni KHK", "eski kararname ile yeni kararname", "bu kanun ile diğer kanun", "aynı kanun ve ilgili kanun"])
      expect(ayri(ifade), ifade).toEqual([]);
  });

  test("tek kanunun adı ardındaki bitiriş olmadan okunur, belge metni ifadenin aslıyla aranır; kanun değilse ya da belli değilse ifade olduğu gibi okunur", () => {
    for (const [ifade, yalin] of [
      ["İcra ve İflas Kanunu hükümleri", "İcra ve İflas Kanunu"], ["İcra ve İflas Kanunu hükümleri uyarınca", "İcra ve İflas Kanunu"], ["TBK hükümlerine göre", "TBK"], ["6098 sayılı Kanun kapsamında", "6098 sayılı Kanun"], ["Deniz İş Kanunu ile ilgili hükümler", "Deniz İş Kanunu"],
      ["Türk Borçlar Kanunu m. 49 gereğince", "Türk Borçlar Kanunu m. 49"], ["mülga Türk Ceza Kanunu hükümleri", "mülga Türk Ceza Kanunu"], ["375 sayılı KHK hükümleri uyarınca", "375 sayılı KHK"], ["TBK 49 ve 50. maddeleri uyarınca", "TBK 49 ve 50. maddeleri"],
    ] as const) {
      expect({ ...adOku(ifade), metin: "" }, ifade).toEqual({ ...adOku(yalin), metin: "" });
      expect(adOku(ifade).metin, ifade).toContain(ifade.slice(yalin.length).trim());
    }
    const yeni = "Yeni Türk Harflerinin Kabul ve Tatbiki Hakkında Kanun", { ad, metin, niteliksiz } = adOku(`${yeni} hükümleri`);
    expect([ad, metin, niteliksiz?.ad, niteliksiz?.metin]).toEqual([yeni, `${yeni} hükümleri`, yeni.slice(5), `${yeni} hükümleri`]);
    expect(adOku("4734 sayılı Kanunun 5 ve 6. maddeleri").atif?.yazilan).toBe("5 ve 6. maddeleri"); // madde atfı bitiriş değildir
    for (const ifade of ["iş sözleşmesi hükümleri", "kira sözleşmesi uyarınca", "eski kanun hükümleri", "bu Kanun hükümleri", "Kanun hükümleri", "İmar Yönetmeliği hükümleri", "Türk Ceza Kanununun Yürürlükten Kaldırılmış Hükümleri"]) expect(adOku(ifade).metin, ifade).toContain(ifade.split(" ").at(-1)!);
  });

  test("yinelenen bitiriş süreyi patlatmaz: 500 karakterde en çok 5 ms", () => {
    const uzun = `TBK${" ile ilgili hükümler".repeat(30)}`.slice(0, 498) + " x"; // sondaki söz deseni en sonda düşürür
    expect(uzun.length).toBe(500);
    const sureler = Array.from({ length: 5 }, () => { const once = performance.now(); expect(ayriKanunlar(uzun)).toEqual([]); return performance.now() - once; });
    expect(Math.min(...sureler)).toBeLessThan(5);
  });

  test("`eski ve yeni` ancak ifade başka türlü bölünmüyorsa iki kanundur: ardındaki ikinci kanun kaybolmaz", () => {
    for (const [ifade, beklenen] of [
      ["eski ve yeni TCK", ["765", "5237"]], ["eski ve yeni TCK ile Türk Medeni Kanunu", ["765", "4721"]], ["eski ve yeni TCK ve CMK", ["765", "5271"]], ["eski ve yeni Anayasa ile Vergi Usul Kanunu", ["2709", "213"]], ["eski ve yeni İcra ve İflas Kanunu", ["2004", "2004"]],
    ] as const) expect(ayri(ifade), ifade).toEqual(beklenen);
  });
});

describe("numaranın yanında yazılan tarihin yılı", () => {
  test.each([
    ["22/5/2003 tarihli ve 4857 sayılı Kanun", 2003], ["22 Mayıs 2003 tarihli ve 4857 sayılı İş Kanunu", 2003], ["02.12.1999 gün ve 4483 sayılı Kanun", 1999], ["7.3.1954 TARİH VE 6326 SAYILI KANUN", 1954],
    ["22/5/2003 T. ve 4857 S. Kanun", 2003], ["7/3/1954 tarihli, 6326 sayılı Kanunun 5. maddesi", 1954], ["1954 tarihli ve 6326 sayılı Kanun", 1954],
    ["4857 sayılı Kanun", null], ["İş Kanunu", null],
    ["16 Nisan 1340 tarih ve 486 sayılı Kanun", null], // Rumi yıl
    ["4857 sayılı Kanunun 15/5/2008 tarihli ve 5763 sayılı Kanunla değişik 4. maddesi", null], // tarih başka numaranın
  ])("%s", (ifade, yil) => expect(adOku(ifade).yil).toBe(yil));
});

describe("numaranın önündeki niteleyici: `mülga 1475 sayılı İş Kanunu`", () => {
  const ANILAN = ["1475 sayılı İş Kanunu m. 14", "6762 sayılı Kanun", "765 sayılı TCK", "743 no'lu Türk Kanunu Medenisi", "25/8/1971 tarihli ve 1475 sayılı Kanun", "2012/3305 sayılı Karar", "818 s.K. m. 125", "1475 İş Kanunu m. 14", "818 BK", "506 Sosyal Sigortalar Kanunu"];
  test.each([
    "mülga", "Mülga", "MÜLGA", "(mülga)", "(Mülga)", "mulga", "eski", "ESKİ", "yeni", "YENİ", "önceki", "ÖNCEKİ", "mevcut", "ilgili", "İLGİLİ", "anılan", "ANILAN", "söz konusu", "adı geçen", "ADI GEÇEN", "yürürlükteki", "YÜRÜRLÜKTEKİ",
    "yürürlükten kalkan", "yürürlükten kaldırılan", "YÜRÜRLÜKTEN KALDIRILMIŞ", "mer'i", "eski (mülga)", "anılan mülga", "eski, yürürlükten kaldırılan",
  ])("okumayı değiştirmez: %s", (on) => {
    for (const anilan of ANILAN) expect({ ...adOku(`${on} ${anilan}`), kalkmis: null }, `${on} ${anilan}`).toEqual(adOku(anilan));
  });

  test("ayraçta ve iki kanundan birinin önünde de", () => {
    expect(adOku("İş Kanunu (mülga 1475 sayılı Kanun) m. 14")).toEqual(adOku("İş Kanunu (1475 sayılı Kanun) m. 14"));
    expect(ayriKanunlar("4857 sayılı İş Kanunu ile mülga 1475 sayılı İş Kanunu").map((o) => o.numaralar[0]?.no)).toEqual(["4857", "1475"]);
    expect(ayriKanunlar("mülga 818 sayılı Kanun ve 6098 sayılı Kanun").map((o) => o.numaralar[0]?.no)).toEqual(["818", "6098"]);
    expect(ayriKanunlar("mülga 506 ve 1479 sayılı Kanunlar").map((o) => o.numaralar[0]?.no)).toEqual(["506", "1479"]);
    // Baştaki niteleyici ilk kanunundur, tür sözcüğü ortaksa hepsinin
    for (const [ifade, kalkmis] of [
      ["mülga 818 sayılı Kanun ve 6098 sayılı Kanun", ["mülga 818 sayılı Kanun", null]], ["mülga 818 sayılı Kanun, 6098 sayılı Kanun ve 6102 sayılı Kanun", ["mülga 818 sayılı Kanun", null, null]], ["4857 sayılı İş Kanunu ile mülga 506 sayılı Kanun", [null, "mülga 506 sayılı Kanun"]], ["mülga 506 ve 1479 sayılı Kanunlar", ["mülga 506 sayılı Kanun", "mülga 1479 sayılı Kanun"]],
      ["yürürlükteki 4857 ve 5510 sayılı Kanunlar", [null, null]], ["eski TCK ile yeni TCK", ["eski TCK", null]],
    ] as const) expect(ayriKanunlar(ifade).map((o) => o.kalkmis), ifade).toEqual(kalkmis);
  });

  test("adın ya da numaranın ardına, tarihle numaranın arasına yazılmışsa da okunur", () => {
    for (const [ifade, basta] of [
      ["Türk Ceza Kanunu (eski)", "eski Türk Ceza Kanunu"], ["Türk Borçlar Kanunu (eski) m. 125", "eski Türk Borçlar Kanunu m. 125"], ["TCK (mülga) m. 125", "mülga TCK m. 125"], ["Kurumlar Vergisi Kanunu ( MÜLGA )", "MÜLGA Kurumlar Vergisi Kanunu"], ["BK (yeni)", "yeni BK"],
      ["6085 sayılı Kanun (mülga)", "mülga 6085 sayılı Kanun"], ["6085 sayılı Kanun (yürürlükten kaldırılan) m. 3", "yürürlükten kaldırılan 6085 sayılı Kanun m. 3"], ["Planlı Alanlar İmar Yönetmeliği (mülga)", "mülga Planlı Alanlar İmar Yönetmeliği"],
      ["11/5/1953 tarihli mülga 6085 sayılı Kanun", "mülga 11/5/1953 tarihli 6085 sayılı Kanun"], ["11/5/1953 tarihli ve mülga 6085 sayılı Kanun", "mülga 11/5/1953 tarihli ve 6085 sayılı Kanun"], ["11 Mayıs 1953 tarihli eski 6085 sayılı Kanun", "eski 11 Mayıs 1953 tarihli 6085 sayılı Kanun"],
      ["765 sayılı mülga TCK", "mülga 765 sayılı TCK"], ["765 sayılı mülga Türk Ceza Kanunu m. 3", "mülga 765 sayılı Türk Ceza Kanunu m. 3"], ["6085 sayılı mülga Kanun", "mülga 6085 sayılı Kanun"], ["5422 sayılı eski Kurumlar Vergisi Kanunu", "eski 5422 sayılı Kurumlar Vergisi Kanunu"],
    ] as const) {
      const o = adOku(basta);
      expect(adOku(ifade), ifade).toEqual(o);
      expect((o.niteliksiz ?? o).kalkmis === null, basta).toBe(basta.startsWith("yeni"));
    }
    expect(adOku("11/5/1953 tarihli mülga 6085 sayılı Kanun")).toMatchObject({ yil: 1953, kalkmis: "mülga 11/5/1953 tarihli 6085 sayılı Kanun" });
    // İki kanundan yalnız yanında yazdığı
    for (const [ifade, kalkmis] of [["6098 sayılı Kanun ile 818 sayılı Kanun (mülga)", [null, "mülga 818 sayılı Kanun"]], ["TCK (mülga) ve CMK", ["mülga TCK", null]], ["4857 sayılı İş Kanunu ve 1475 sayılı mülga İş Kanunu m. 14", [null, "mülga İş Kanunu"]]] as const) expect(ayriKanunlar(ifade).map((o) => o.kalkmis), ifade).toEqual(kalkmis);
    // Gerçek adın parçası ya da başka söz yerinde kalır
    for (const ifade of ["4912 sayılı Eski Yugoslavya'da İşlenen Bazı Suçların Kovuşturulması Hakkında Kanun", "1710 sayılı Eski Eserler Kanunu", "5042 sayılı Yeni Bitki Çeşitlerine Ait Islahçı Haklarının Korunmasına İlişkin Kanun", "kira bedeli (eski) tespiti", "tapu (yeni)"]) expect(adOku(ifade), ifade).toMatchObject({ kalkmis: null, niteliksiz: null });
  });

  test("ardında yalnız sayı varsa ancak bir kanunun numarasıysa atılır", () => {
    for (const no of ["1475", "818", "506", "5042"]) expect({ ...adOku(`mülga ${no}`), kalkmis: null }, no).toEqual(adOku(`${no} sayılı Kanun`));
    for (const ifade of ["eski 5", "yeni 12", "mülga 5/2", "eski 2012/3305"]) expect(adOku(ifade).metin, ifade).toBe(ifade);
  });

  test("gerçek adın ya da konunun parçasıysa kalır", () => {
    for (const ifade of [
      "Mülga 2613 ve 766 Sayılı Kanunlarla Hazine Adına Tescil Edilen Miktar Fazlalıklarının İlgililerine Devrine Dair Kanun", "Eski Yugoslavya`da İşlenen Bazı Suçların Kovuşturulması Hakkında Kanun",
      "Yeni Bitki Çeşitlerine Ait Islahçı Haklarının Korunmasına İlişkin Kanun", "yeni 100 okul yapımı", "eski 2 katlı bina", "ilgili 5 kurum", "yeni iş arama izni", "eski hale getirme", "ilgili kişi", "yeni kanun",
    ]) expect(adOku(ifade).metin, ifade).toBe(ifade);
    expect(adOku("4072 sayılı Mülga 2613 ve 766 Sayılı Kanunlarla Hazine Adına Tescil Edilen Miktar Fazlalıklarının İlgililerine Devrine Dair Kanun").ad).toContain("Mülga 2613");
  });
});

describe("numarası yazılmamış adın önündeki niteleyici: `eski Borçlar Kanunu`", () => {
  test.each([
    ["eski Borçlar Kanunu m. 125", "818", "m. 125"], ["eski Borçlar Kanunu 125", "818", "125"], ["eski BK m. 125", "818", "m. 125"], ["eski TBK", "818", null], ["mülga Türk Ceza Kanunu", "765", null], ["MÜLGA TÜRK CEZA KANUNU", "765", null],
    ["eski TCK 125", "765", "125"], ["mülga Türk Ceza Kanununun 102. maddesi", "765", "102. maddesi"], ["mülga TTK m. 20", "6762", "m. 20"], ["eski İş Kanunu m. 14", "1475", "m. 14"], ["eski Medeni Kanun", "743", null], ["(mülga) MK", "743", null],
    ["yürürlükten kaldırılan Tüketicinin Korunması Hakkında Kanun", "4077", null], ["eski HMK", "1086", null], ["önceki CMK", "1412", null],
    ["eski Dernekler Kanunu m. 4", "2908", "m. 4"], ["mülga Dernekler Kanunu", "2908", null],
  ])("aynı adı taşıyan kalkmış kanun biliniyorsa numarası okunur: %s", (ifade, no, atif) => {
    const o = adOku(ifade);
    expect(o.numaralar).toMatchObject([{ no, tamAd: false, karsilik: { guncel: expect.any(String) } }]);
    expect(o.atif?.yazilan ?? null).toBe(atif);
    expect(o.kalkmis).not.toBeNull();
  });

  test("bağlaçla yazılmış iki niteleyici birlikte atılır; bağlacın ardında niteleyici yoksa ad bölünmez", () => {
    for (const ifade of ["eski ve yeni Türk Ceza Kanunu m. 102", "yeni ile eski TCK m. 102", "YENİ İLE ESKİ TCK m. 102", "mülga ve yürürlükteki Türk Ceza Kanunu m. 102", "MÜLGA İLE YÜRÜRLÜKTEKİ TÜRK CEZA KANUNU m. 102"])
      expect(adOku(ifade), ifade).toMatchObject({ numaralar: [{ no: "765", karsilik: { guncel: "5237" } }], atif: { yazilan: "m. 102" } });
    expect(adOku("eski ve yeni Kurumlar Vergisi Kanunu")).toMatchObject({ ad: "Kurumlar Vergisi Kanunu", kalkmis: "eski ve yeni Kurumlar Vergisi Kanunu" });
    for (const ifade of ["yeni ve yenilenebilir enerji kaynakları kanunu", "eski ve tarihi eserler kanunu"]) expect(adOku(ifade).metin, ifade).toBe(ifade);
  });

  test("numarası yazılmışsa o, kısaltma zaten kalkmış kanununsa kendisi aranır", () => {
    for (const [ifade, no] of [["eski Borçlar Kanunu 818", "818"], ["mülga İş Kanunu (1475) m. 14", "1475"], ["eski TCK 765", "765"], ["mülga TCK 765 m. 102", "765"]] as const) expect(adOku(ifade).numaralar[0], ifade).toEqual({ no, tamAd: false });
    for (const kisaltma of ["HUMK", "CMUK"]) expect(adOku(`eski ${kisaltma}`).numaralar).toEqual(adOku(kisaltma).numaralar);
  });

  test("yürürlüktekini söyleyen niteleyici adı değiştirmez, iki anlamlı adı yürürlüktekine bağlar", () => {
    for (const on of ["yeni", "yürürlükteki", "mevcut", "anılan", "ilgili"]) for (const ad of ["Türk Ceza Kanunu m. 125", "TCK", "İş Kanunu", "Gümrük Kanunu 5"]) expect(adOku(`${on} ${ad}`), `${on} ${ad}`).toEqual(adOku(ad));
    for (const [ifade, no] of [["yeni Borçlar Kanunu m. 49", "6098"], ["yürürlükteki Medeni Kanun", "4721"], ["yeni BK", "6098"]] as const) expect(adOku(ifade).numaralar, ifade).toMatchObject([{ no }]);
  });

  test("öncekisi bilinmeyen kanun adıyla aranır, kalkmış olduğu saklanır", () => {
    expect(adOku("mülga Kurumlar Vergisi Kanunu m. 5")).toMatchObject({ numaralar: [], ad: "Kurumlar Vergisi Kanunu", kalkmis: "mülga Kurumlar Vergisi Kanunu", atif: { yazilan: "m. 5" } });
    expect(adOku("eski Gümrük Kanununun 10. maddesi")).toMatchObject({ ad: "Gümrük Kanunu", kalkmis: "eski Gümrük Kanunu" });
    expect(adOku("Kurumlar Vergisi Kanunu").kalkmis).toBeNull();
  });

  test("gerçek adın başı da olabilecek niteleyici kalır, niteleyicisiz ad yedekte durur", () => {
    const REKABET = "Rekabetin Korunması Hakkında Kanun";
    expect(adOku(`yeni ${REKABET} m. 4`)).toMatchObject({ ad: `yeni ${REKABET}`, kalkmis: null, niteliksiz: { ad: REKABET, kalkmis: null, atif: { yazilan: "m. 4" } } });
    expect(adOku(`eski ${REKABET}`)).toMatchObject({ ad: `eski ${REKABET}`, kalkmis: null, niteliksiz: { ad: REKABET, kalkmis: `eski ${REKABET}` } });
    expect(adOku("mülga Planlı Alanlar İmar Yönetmeliği").niteliksiz?.ad).toBe("Planlı Alanlar İmar Yönetmeliği");
    for (const ifade of [REKABET, "eski Borçlar Kanunu", "mülga 1475 sayılı İş Kanunu", "eski hale getirme", "yeni kanun", "Yenilenebilir Enerji Kaynaklarına İlişkin Kanun"]) expect(adOku(ifade).niteliksiz, ifade).toBeNull();
  });

  test("gerçek adın ya da konunun parçasıysa kalır", () => {
    for (const ifade of ["Eski Eserler Kanunu", "ESKİ ESER", "YENİ MALİK", "YENİ MALİK madde 7", "İLGİLİ KİŞİ", "İLGİLİ KİŞİ madde 11", "eski kanun", "ilgili KHK", "yeni Türk Lirası", "eski hükümlü çalıştırma yükümlülüğü", "Eski Hükümlü Çalıştırma Yönetmeliği", "ESKİ HÜKÜMLÜLERİN İSTİHDAMI HAKKINDA YÖNETMELİK", "eski hukumlu istihdami hakkinda yonetmelik"]) {
      expect(adOku(ifade).metin, ifade).toBe(ifade);
      expect(adOku(ifade), ifade).toMatchObject({ kalkmis: null, niteliksiz: null });
    }
  });
});

describe("resmî başlık: `Kanun No. N`, `Kanun Numarası: N`", () => {
  test.each([
    ["Kanun No: 6098 Türk Borçlar Kanunu", "6098 sayılı Türk Borçlar Kanunu"],
    ["Kanun No: 6098 Türk Borçlar Kanunu madde 49", "6098 sayılı Türk Borçlar Kanunu madde 49"],
    ["Kanun No: 5237, Türk Ceza Kanunu m. 141", "5237 sayılı Türk Ceza Kanunu m. 141"],
    ["Kanun Numarası : 4734 Kamu İhale Kanunu", "4734 sayılı Kamu İhale Kanunu"],
    ["KANUN NUMARASI: 4734 - KAMU İHALE KANUNU", "4734 sayılı KAMU İHALE KANUNU"],
    ["Kanun No: 4857 madde 17", "4857 sayılı Kanun madde 17"],
    ["Kanun No: 4857/17", "4857 sayılı Kanun madde 17"],
    ["Kanun Numarası: 5187", "5187 sayılı Kanun"],
    ["Kanun No: 4857 kıdem tazminatı", "4857 sayılı Kanun kıdem tazminatı"],
    ["İş Kanunu Kanun No:4857/17", "4857 sayılı İş Kanunu madde 17"],
    ["İş Kanunu, Kanun Numarası: 4857, madde 17", "4857 sayılı İş Kanunu madde 17"],
    ["Basın Kanunu (Kanun Numarası: 5187)", "5187 sayılı Basın Kanunu"],
    ["Basın Kanunu (Kanun No: 5187) madde 11", "5187 sayılı Basın Kanunu madde 11"],
    ["TÜRK CEZA KANUNU Kanun No. 5237 Kabul Tarihi: 26.9.2004", "26.9.2004 tarihli ve 5237 sayılı TÜRK CEZA KANUNU"],
    ["İŞ KANUNU Kanun Numarası : 4857 Kabul Tarihi : 22/5/2003 Yayımlandığı R.Gazete : Tarih : 10/6/2003 Sayı : 25134", "22/5/2003 tarihli ve 4857 sayılı İŞ KANUNU"],
    ["Kanun No. 4483 Kabul Tarihi: 2 Aralık 1999", "2 Aralık 1999 tarihli ve 4483 sayılı Kanun"],
  ])("%s", (baslik, kalip) => {
    const { metin: _, ...o } = adOku(baslik);
    const { metin: __, ...beklenen } = adOku(kalip);
    expect(o).toEqual(beklenen);
    expect(o.numaralar.length).toBe(1);
  });

  test("yönetmelik ve tebliğ adının yanındaki `Kanun No` dayanağındır: ad numarasız aranır, numara söylenir", () => {
    for (const [baslik, ad, no] of [["Planlı Alanlar İmar Yönetmeliği, Kanun No: 3194", "Planlı Alanlar İmar Yönetmeliği", "3194"], ["Gümrük Genel Tebliği (Kanun No: 4458)", "Gümrük Genel Tebliği", "4458"]] as const)
      expect(adOku(baslik), baslik).toMatchObject({ numaralar: [], kendi: null, ad, metin: ad, atlanan: no });
  });

  test("ardı ardına iki başlık iki kanundur; `sayılı` ile yazılmış numaraya dokunulmaz", () => {
    expect(ayriKanunlar("Kanun No: 6098 Türk Borçlar Kanunu, Kanun No: 6102 Türk Ticaret Kanunu").map((o) => o.numaralar[0]?.no)).toEqual(["6098", "6102"]);
    for (const [ifade, nolar] of [["Kanun No: 6098 ve 6102", ["6098", "6102"]], ["Kanun No: 4857, 5510", ["4857", "5510"]], ["Kanun No: 4857 ile 5510 sayılı Kanun", ["4857", "5510"]], ["KANUN NO: 6098 İLE 4721", ["6098", "4721"]], ["KANUN NO: 6098, 4721 İLE 5237", ["6098", "4721", "5237"]]] as const) expect(ayriKanunlar(ifade).map((o) => o.numaralar[0]?.no), ifade).toEqual(nolar);
    expect(karsilanmayanKanunlar("Kanun No: 4857 ve 5510 kıdem tazminatı", { ad: "İŞ KANUNU", mevzuat_no: "4857" })).toEqual(["4857", "5510"]);
    expect(adOku("Kanun No: 4857, 17. madde")).toMatchObject({ numaralar: [{ no: "4857" }], atif: { madde: "17" } });
    expect(adOku("4734 sayılı Kamu İhale Kanunu Kanun No: 4734").numaralar).toMatchObject([{ no: "4734" }]);
    expect(adOku("kanun no").numaralar).toEqual([]);
  });
});

describe("karsilanmayanKanunlar: ayrılamayan ifadede kısaltmayla anılan ikinci kanun", () => {
  const IS = { ad: "İŞ KANUNU", mevzuat_no: "4857" };
  test.each([
    ["4857 sayılı Kanun ve TBK ihbar tazminatı", IS, ["4857", "TBK = 6098"]],
    ["4857 sayılı kanun ve tbk ihbar tazminatı", IS, ["4857", "TBK = 6098"]],
    ["4857 sayılı Kanun ve TBK'nın 420. maddesi cezai şart", IS, ["4857", "TBK = 6098"]],
    ["4857 sayılı Kanun ve MK iyiniyet", IS, ["4857", "MK = 743 ya da 4721"]],
    // Kısaltma, numarası yazılan kanunun kendisidir
    ["6098 sayılı TBK temerrüt faizi", { ad: "TÜRK BORÇLAR KANUNU", mevzuat_no: "6098" }, []],
    ["765 sayılı TCK zamanaşımı", { ad: "TÜRK CEZA KANUNU", mevzuat_no: "765" }, []],
    ["6802 sayılı GVK istisna", { ad: "GİDER VERGİLERİ KANUNU", mevzuat_no: "6802" }, []],
    // ya da adı ilk belgenin adında geçer
    ["5252 sayılı Kanun ve TCK lehe kanun", { ad: "TÜRK CEZA KANUNUNUN YÜRÜRLÜK VE UYGULAMA ŞEKLİ HAKKINDA KANUN", mevzuat_no: "5252" }, []],
    // Ardındaki söz kurumu gösterir; `3 ay` Anayasa (AY) değildir
    ["5651 sayılı Kanun ve KVKK kararı", { ad: "İNTERNET ORTAMINDA YAPILAN YAYINLARIN DÜZENLENMESİ HAKKINDA KANUN", mevzuat_no: "5651" }, []],
    ["4857 sayılı Kanun ve SPK tebliği halka arz", IS, []],
    // `tebligat` ve `kuruluş` kurumu değil konuyu söyler
    ["6183 sayılı Kanun ve VUK tebligat", { ad: "AMME ALACAKLARININ TAHSİL USULÜ HAKKINDA KANUN", mevzuat_no: "6183" }, ["6183", "VUK = 213"]],
    ["1163 sayılı Kanun ve TTK kuruluş", { ad: "KOOPERATİFLER KANUNU", mevzuat_no: "1163" }, ["1163", "TTK = 6102"]],
    ["5411 sayılı Kanun ve SPK kurulu", { ad: "BANKACILIK KANUNU", mevzuat_no: "5411" }, []],
    // Kısaltma kurumun da olabilir: o da söylenir
    ["4735 sayılı Kanun kapsamında KİK itirazen şikayet", { ad: "KAMU İHALE SÖZLEŞMELERİ KANUNU", mevzuat_no: "4735" }, ["4735", "KİK = 4734 ya da Kamu İhale Kurumu"]],
    ["6102 sayılı Kanun ve SPK denetimi", { ad: "TÜRK TİCARET KANUNU", mevzuat_no: "6102" }, ["6102", "SPK = 6362 ya da 2820 ya da Sermaye Piyasası Kurulu"]],
    ["4857 sayılı Kanun, KİK ve SPK denetimi", IS, ["4857", "KİK = 4734 ya da Kamu İhale Kurumu", "SPK = 6362 ya da 2820 ya da Sermaye Piyasası Kurulu"]],
    ["4857 sayılı Kanun ve KİK itirazen şikayet", { ad: "KAMU İHALE KURUMU İTİRAZEN ŞİKAYET KANUNU", mevzuat_no: "4857" }, []],
    ["4857 sayılı Kanun ve 3 ay ihbar", IS, []],
    // `1 sayılı liste` kanun değildir, büyük harfle de
    ["4760 sayılı Kanun ve 1 sayılı liste ihraç", { ad: "ÖZEL TÜKETİM VERGİSİ KANUNU", mevzuat_no: "4760" }, []],
    ["4760 SAYILI KANUN VE 1 SAYILI LİSTE İHRAÇ", { ad: "ÖZEL TÜKETİM VERGİSİ KANUNU", mevzuat_no: "4760" }, []],
    ["492 SAYILI KANUN VE 3 SAYILI TARİFE HARÇ", { ad: "HARÇLAR KANUNU", mevzuat_no: "492" }, []],
  ])("%s", (ifade, ilk, anilan) => {
    expect(karsilanmayanKanunlar(ifade, ilk)).toEqual(anilan);
  });
});

describe("numarası adına bitişik yazılmamış kanun", () => {
  test.each([
    ["vergi usul 213", "213", null], ["213 vergi usul", "213", null], ["Vergi Usul (213)", "213", null], ["657 devlet memurları", "657", null], ["borçlar 6098", "6098", null], ["6098 borçlar", "6098", null],
    ["icra iflas 2004", "2004", null], ["2004 icra ve iflas", "2004", null], ["kat mülkiyeti 634", "634", null], ["765 ceza", "765", null],
    ["vergi usul 213 madde 359", "213", "madde 359"], ["213 vergi usul 359", "213", "359"], ["borçlar 6098 m. 49", "6098", "m. 49"], ["6098 borçlar 49/2", "6098", "49/2"],
    ["vergi usul 213 359", "213", "359"], ["DEVLET MEMURLARI 657 5", "657", "5"], ["devlet memurları 657 125/B", "657", "125/B"], ["Türkiye Cumhuriyeti Anayasası 2709 5", "2709", "5"],
  ])("türü yazılmamış ad ve numara tablodaki aynı kanunun: %s", (ifade, no, atif) => {
    const o = adOku(ifade);
    expect(o.numaralar).toEqual([{ no, tamAd: false }]);
    expect(o.atif?.yazilan ?? null).toBe(atif);
  });

  test("sözcüklerden biri kanunun adında yoksa ya da numara başkaysa sayı numara sayılmaz", () => {
    for (const ifade of ["vergi usul 214", "vergi usul 214 ceza", "213 usul ekonomisi", "borçlar 6100 kira", "ceza 102", "213"]) expect(adOku(ifade).numaralar.filter((n) => n.no !== ifade), ifade).toEqual([]);
  });

  test("kısa ad ile konunun arasındaki numara, ad ve numara tablodaki aynı kanunsa onundur", () => {
    for (const [no, onunde, konu] of [["1136", "avukatlık", "vekalet ücreti"], ["634", "kat mülkiyeti", "aidat"], ["2004", "icra iflas", "haciz"], ["213", "vergi usul", "ceza"], ["6098", "borçlar", "kira"], ["657", "Devlet memurları", "disiplin 125"]] as const)
      for (const ifade of [`${onunde} ${no} ${konu}`, `${onunde} (${no}) ${konu}`]) expect({ ...adOku(ifade), metin: "" }, ifade).toEqual({ ...adOku(`${no} sayılı ${onunde} ${konu}`), metin: "", numaralar: [{ no, tamAd: false, onunde }] });
  });

  test("madde sözcüğünün ardındaki sayı maddedir, numara diye denenmez", () => {
    for (const ifade of ["taşınmaz madde 237 satış", "kira md. 344 tahliye", "miras m. 237 paylaşma"]) expect(adOku(ifade).numaralar, ifade).toEqual([]);
  });

  test("niteleyici kısa adın ardında, `sayılı` ile kısaltmanın arasında da okunur; gerçek adın parçası yerinde kalır", () => {
    expect(adOku("avukatlık (eski) 1136").numaralar).toMatchObject([{ no: "1136" }]);
    expect(adOku("avukatlık (eski) 1136")).toEqual(adOku("eski avukatlık 1136"));
    for (const [ifade, no, madde] of [["6102 sayılı yeni TTK", "6102", null], ["6100 sayılı yeni HMK m. 107", "6100", "107"], ["5237 sayılı yeni Türk Ceza Kanunu", "5237", null], ["6098 sayılı yürürlükteki TBK", "6098", null]] as const) {
      const o = adOku(ifade);
      expect([o.numaralar.map((n) => n.no), o.atif?.madde ?? null, o.kalkmis], ifade).toEqual([[no], madde, null]);
      expect(o.ad, ifade).not.toMatch(/yeni|yürürlükteki/u);
    }
    expect(adOku("5042 sayılı Yeni Bitki Çeşitlerine Ait Islahçı Haklarının Korunmasına İlişkin Kanun").ad).toContain("Yeni Bitki");
    expect(adOku("1353 sayılı Yeni Türk Harflerinin Kabul ve Tatbiki Hakkında Kanun").numaralar).toMatchObject([{ no: "1353" }]);
  });

  test("büyük harfle yazılmış tek sözcüklü kısa ad küçük harflisi gibi okunur, gerçek kısaltma ad sayılmaz", () => {
    for (const [ifade, onunde] of [["AVUKATLIK 1136 VEKALET ÜCRETİ", "AVUKATLIK"], ["AVUKATLIK 1136 vekalet ücreti", "AVUKATLIK"], ["AVUKATLIK (1136) VEKALET ÜCRETİ", "AVUKATLIK"]] as const) expect(adOku(ifade).numaralar, ifade).toEqual([{ no: "1136", tamAd: false, onunde }]);
    for (const ifade of ["NOTERLİK 1512 SORUMLULUK", "NOTERLİK 1512"]) expect(adOku(ifade).numaralar, ifade).toMatchObject([{ no: "1512", olasi: "arada", onunde: "NOTERLİK" }]);
    for (const ifade of ["SGK 506 PRİM", "TOKİ 775 gecekondu", "KİK 141 ŞİKAYET"]) expect(adOku(ifade).numaralar, ifade).toEqual([]);
  });

  test("numarası başta yazılmış kanunun ardındaki sayı denenmez: belli olan baştakidir", () => {
    for (const [ifade, no] of [["213 Vergi Usul Kanunu 193 disiplin", "213"], ["634 Kat Mülkiyeti Kanunu 121 vekalet ücreti", "634"], ["488 Damga Vergisi Kanunu 160 tahliye", "488"], ["775 Gecekondu Kanunu 146 yıkım", "775"], ["4857 İş Kanunu 344 ihbar", "4857"]] as const)
      expect(adOku(ifade).numaralar.map((n) => n.no), ifade).toEqual([no]);
    expect(adOku("Gecekondu Kanunu 146 yıkım").numaralar).toMatchObject([{ no: "146", olasi: "arada" }]);
    // baştaki yıl, ardındaki ad ile numara tablodaki aynı kanunsa atılır; yoksa baştaki sayı kanunun numarası olabilir
    for (const [ifade, no] of [["2022 Kat Mülkiyeti Kanunu 634 aidat", "634"], ["2024 Vergi Usul Kanunu 213 ceza", "213"]] as const) expect(adOku(ifade).numaralar, ifade).toEqual([{ no, tamAd: false }]);
    for (const [ifade, no] of [["66 İstiklal Madalyası Kanunu 146 ceza", "66"], ["2022 65 Yaşını Doldurmuş Muhtaç, Güçsüz ve Kimsesiz Türk Vatandaşlarına Aylık Bağlanması Hakkında Kanun 146 ceza", "2022"]] as const) expect(adOku(ifade).numaralar.map((n) => n.no), ifade).toEqual([no]);
    // adı tabloda olmayan kanunda da; öndeki miktar, yıl ve kanun numarası olamayacak sayı engel değildir
    for (const ifade of ["2935 olağanüstü hal 121", "2935 olağanüstü hal 121 indirim", "(2935) olağanüstü hal 121", "emekli sandığı 5434 geçiş 506", "sayıştay 6085 disiplin 832"]) expect(adOku(ifade).numaralar, ifade).toEqual([]);
    for (const ifade of ["3 ay ihbar noterlik 1512", "2012 noterlik 1512 ücret", "10000 nüfus noterlik 1512", "999 çalışan noterlik 1512 ücret", "noterlik 1512"]) expect(adOku(ifade).numaralar, ifade).toMatchObject([{ no: "1512", olasi: "arada" }]);
  });

  test("tablodaki kanunun numarası değilse ancak gerçek bir kanun numarası denenir; kısaltması ya da adı yazılmış kanunun ardındaki maddedir", () => {
    for (const [ifade, no] of [["Emlak Vergisi Kanunu 1319 ihbar süresi", "1319"], ["noterlik 1512 sorumluluk", "1512"], ["hırsızlık 141 şikayet", "141"]] as const) expect(adOku(ifade).numaralar, ifade).toMatchObject([{ no, olasi: "arada" }]);
    for (const ifade of ["TCK hırsızlık 141 şikayet", "Türk Ceza Kanunu 141 hırsızlık", "Türk Ceza Kanunu hırsızlık 141 şikayet", "nitelikli dolandırıcılık 158 şikayet", "kira 500 TL ceza", "İş Kanunu 1319 emlak", "madde 141 hırsızlık"]) expect(adOku(ifade).numaralar, ifade).toEqual([]);
    expect(adOku("noterlik 1512 sorumluluk", { mevzuatNo: "1136" }).numaralar.map((n) => n.no)).toEqual(["1136"]);
    expect(adOku("noterlik 1512 sorumluluk", { numaraYolu: false }).numaralar).toEqual([]);
  });

  test("tür sözcüğü ile konunun arasındaki kesin numara adınındır", () => {
    for (const [ifade, kalip] of [
      ["iş kanunu 4857 ihbar", "4857 sayılı iş kanunu ihbar"], ["İş Kanunu (4857) ihbar süresi", "4857 sayılı İş Kanunu ihbar süresi"], ["Vergi Usul Kanunu 213 değerleme ölçüleri", "213 sayılı Vergi Usul Kanunu değerleme ölçüleri"],
      ["Gümrük Kanunu 4458 dahilde işleme", "4458 sayılı Gümrük Kanunu dahilde işleme"], ["Kamu İhale Kanununun 4734 aşırı düşük teklif", "4734 sayılı Kamu İhale Kanunu aşırı düşük teklif"],
    ] as const) expect({ ...adOku(ifade), metin: "" }, ifade).toEqual({ ...adOku(kalip), metin: "" });
    for (const ifade of ["İş Kanunu 7200 gün prim", "İş Kanunu 17 ihbar", "Bütçe Kanunu 2024 ödenekleri", "Gümrük Yönetmeliği 4458 dahilde işleme", "Türk Ticaret Kanunu 6102 Türk Borçlar Kanunu 6098 karşılaştırma", "Türk Ceza Kanununa 5560 eklenen"]) expect(adOku(ifade).numaralar, ifade).toEqual([]);
  });
});

describe("numarayla aranmadığı söylenen sayılar: yıla benzeyen numara, içte anılan numara, küçük sayı", () => {
  const bak = (ifade: string, ilk?: { ad: string; mevzuat_no: string }) => aranmayanNumaralar(ifade, adOku(ifade), ilk);

  test("tablodaki kanunun numarası yıla benzese de söylenir; yıl olduğu yazılmışsa söylenmez", () => {
    for (const ifade of ["2004 ihtiyati haciz", "2004 icra takibi"]) expect(bak(ifade), ifade).toEqual(["2004"]);
    for (const ifade of ["2004 yılı bütçesi", "ihtiyati haciz 2004", "2005 ihtiyati haciz"]) expect(bak(ifade), ifade).toEqual([]);
  });

  test("adında o numarayı anan belge ancak ifade değişikliği anlatıyorsa arananın kendisidir", () => {
    const MUADDIL = { ad: "UMURU BELEDİYEYE MÜTEALLİK AHKAMI CEZAİYE HAKKINDA 16 NİSAN 1340 TARİH VE 486 NUMARALI KANUNUN BAZI MADDELERİNİ MUADDİL KANUN", mevzuat_no: "1608" };
    expect(bak("486 umuru belediye", MUADDIL)).toEqual(["486"]);
    expect(bak("486 umuru belediye muaddil", MUADDIL)).toEqual([]);
    const TORBA = { ad: "BAZI VERGİ KANUNLARINDA VE 474 SAYILI KANUNA EKLİ GÜMRÜK GİRİŞ TARİFE CETVELİNDE DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN", mevzuat_no: "3824" };
    expect(bak("474 gümrük giriş 5", TORBA)).toEqual(["474"]);
    expect(bak("474 gümrük giriş değişiklik", TORBA)).toEqual([]);
  });

  test("küçük sayı gerçek bir kanunun numarası olabilir ya da olamaz", () => {
    for (const no of ["213", "486", "506", "743", "765", "818", "1050", "1086", "1111", "1412", "1475", "1580", "2004", "4734", "375", "556", "573"]) expect(kanunNosuOlabilir(no), no).toBe(true); // son üçü KHK
    for (const no of ["7999", "8000", "10000"]) expect(kanunNosuOlabilir(no), no).toBe(no === "7999");
    for (const no of ["103", "112", "125", "142", "158", "314"]) expect(kanunNosuOlabilir(no), no).toBe(false); // TCK maddeleri (125 ve 142 birer Cumhurbaşkanlığı kararnamesi de), acil çağrı 112
  });
});
