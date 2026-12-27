// Kanunun adıyla birlikte yazılan konunun okunması (`adliKonu`; tur 6, şerit N). Aramaya bağlanması `mevzuat-konusu.test.ts`te ve `arsiv/mevzuat-araclari.workers.test.ts`tedir.

import { describe, expect, test } from "vitest";

import { adliKonu, kanununAdiMi } from "../src/adli-konu";
import { KANUN_ADLARI } from "../src/kanun-adlari";

/** `no | ad | konu`; okunamadıysa `null`. */
const oku = (ifade: string): string | null => {
  const a = adliKonu(ifade);
  return a === null ? null : [a.no ?? "–", a.ad ?? "–", a.konu].join(" | ");
};
const TBK = "6098 | Türk Borçlar Kanunu";
const IS = "4857 | İş Kanunu";

describe("kanun ve konu ayrılır", () => {
  const hepsi = (ornekler: Record<string, string>): void => {
    for (const [ifade, beklenen] of Object.entries(ornekler)) expect(oku(ifade), ifade).toBe(beklenen);
  };

  test("kısaltma: büyük, küçük, noktalı, ekli; başta, ortada, sonda", () => {
    hepsi({
      "TBK kira bedelinin tespiti": `${TBK} | kira bedelinin tespiti`,
      "tbk kira tespiti": `${TBK} | kira tespiti`,
      "TBK'da kira tespiti": `${TBK} | kira tespiti`,
      "TBK’ya göre kira artışı": `${TBK} | kira artışı`,
      "T.B.K. kira tespiti": `${TBK} | kira tespiti`,
      "TBK: kira tespiti": `${TBK} | kira tespiti`,
      "HMK'ya göre istinaf süresi": "6100 | Hukuk Muhakemeleri Kanunu | istinaf süresi",
      "KVKK kapsamında açık rıza": "6698 | Kişisel Verilerin Korunması Kanunu | açık rıza",
      "KVKK AÇIK RIZA": "6698 | Kişisel Verilerin Korunması Kanunu | AÇIK RIZA",
      "IIK menfi tespit": "2004 | İcra ve İflas Kanunu | menfi tespit",
      "İş K. toplu işçi çıkarma": `${IS} | toplu işçi çıkarma`,
      "iş k toplu işçi çıkarma": `${IS} | toplu işçi çıkarma`,
      "kira tespiti TBK": `${TBK} | kira tespiti`,
      "kira tespiti (TBK)": `${TBK} | kira tespiti`,
      "kiracının TBK'ya göre tahliyesi": `${TBK} | kiracının tahliyesi`,
      "AY ifade özgürlüğü": "2709 | Türkiye Cumhuriyeti Anayasası | ifade özgürlüğü",
    });
  });

  test("ad: hâl ekleri, `Yasası`, Türkçe karaktersiz ve büyük yazım; başta, ortada, sonda", () => {
    hepsi({
      "İş Kanunu kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "İş Kanununa göre kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "İş Kanunu'na göre kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "İş Kanununda kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "İş Kanunu uyarınca kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "İş Yasası kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "İş Yasası'na göre kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "is kanunu kidem tazminati": `${IS} | kidem tazminati`,
      "İŞ KANUNU KIDEM TAZMİNATI": `${IS} | KIDEM TAZMİNATI`,
      "kıdem tazminatı İş Kanunu": `${IS} | kıdem tazminatı`,
      "alt işveren sorumluluğu (İş Kanunu)": `${IS} | alt işveren sorumluluğu`,
      "işçinin İş Kanunu kapsamındaki kıdem tazminatı": `${IS} | işçinin kıdem tazminatı`,
      "Türk Borçlar Kanunu (TBK) kira tespiti": `${TBK} | kira tespiti`,
      "yeni Türk Ticaret Kanunu haksız rekabet": "6102 | Türk Ticaret Kanunu | haksız rekabet",
      "Tüketicinin Korunması Hakkında Kanun cayma hakkı": "6502 | Tüketicinin Korunması Hakkında Kanun | cayma hakkı",
      "cayma hakkı Tüketicinin Korunması Hakkında Kanun": "6502 | Tüketicinin Korunması Hakkında Kanun | cayma hakkı",
      "Tüketici Kanunu cayma hakkı": "6502 | Tüketicinin Korunması Hakkında Kanun | cayma hakkı",
      "Anayasa mülkiyet hakkı": "2709 | Türkiye Cumhuriyeti Anayasası | mülkiyet hakkı",
      "Anayasa'ya göre mülkiyet hakkı": "2709 | Türkiye Cumhuriyeti Anayasası | mülkiyet hakkı",
      "E-Ticaret Kanunu ticari ileti onayı": "6563 | Elektronik Ticaretin Düzenlenmesi Hakkında Kanun | ticari ileti onayı",
      "KTK hız sınırı": "2918 | Karayolları Trafik Kanunu | hız sınırı",
    });
  });

  test("tabloda olmayan kanun: adıyla aranacak, numarası bilinmiyor", () => {
    hepsi({
      "Çek Kanunu karşılıksız çek cezası": "– | Çek Kanunu | karşılıksız çek cezası",
      "Çek Kanununa göre karşılıksız çek": "– | Çek Kanunu | karşılıksız çek",
      "Sendikalar ve Toplu İş Sözleşmesi Kanunu sendikal tazminat": "– | Sendikalar ve Toplu İş Sözleşmesi Kanunu | sendikal tazminat",
      "Harçlar Kanununda yargı harcı muafiyeti": "– | Harçlar Kanunu | yargı harcı muafiyeti",
      "İmar Yasası yapı ruhsatı": "– | İmar Kanunu | yapı ruhsatı",
      "Ailenin Korunması ve Kadına Karşı Şiddetin Önlenmesine Dair Kanun uzaklaştırma": "– | Ailenin Korunması ve Kadına Karşı Şiddetin Önlenmesine Dair Kanun | uzaklaştırma",
      "Deniz İş Kanunu kıdem tazminatı": "– | Deniz İş Kanunu | kıdem tazminatı", // `İş Kanunu` değil
      "gemi adamının kıdem tazminatı Deniz İş Kanunu": "– | Deniz İş Kanunu | gemi adamının kıdem tazminatı",
      "Deniz İş K. kıdem tazminatı": "– | Deniz İş Kanunu | kıdem tazminatı",
      "fazla mesai Basın İş K.": "– | Basın İş Kanunu | fazla mesai",
      "sendikal tazminat Sendikalar ve Toplu İş Sözleşmesi Kanunu": "– | Sendikalar ve Toplu İş Sözleşmesi Kanunu | sendikal tazminat", // adın başını büyük harf söyler
      "yapı ruhsatı (imar kanunu)": "– | imar kanunu | yapı ruhsatı", // ya da ayraç
      "Emlak Vergisi Kanunu 1319 ihbar süresi": "1319 | Emlak Vergisi Kanunu | ihbar süresi", // dört haneli sayı madde değil numarasıdır
      "Askeri Ceza Kanunu 153 disiplin": "– | Askeri Ceza Kanunu | madde 153 disiplin",
      "Harçlar Kanunu 1000 lira harç": "– | Harçlar Kanunu | 1000 lira harç",
    });
  });

  test("numara: `sayılı` ile her numara, yalın yazılanı ancak kanun numarasıysa", () => {
    hepsi({
      "4857 kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "1475 kıdem tazminatı": "1475 | İş Kanunu | kıdem tazminatı",
      "kıdem tazminatı 1475": "1475 | İş Kanunu | kıdem tazminatı",
      "6356 sendikal tazminat": "6356 | – | sendikal tazminat",
      "193 değer artışı": "193 | Gelir Vergisi Kanunu | değer artışı",
      "6098 sayılı Kanun kira tespiti": `${TBK} | kira tespiti`,
      "6098 sayılı Kanun'a göre kira tespiti": `${TBK} | kira tespiti`,
      "6098 sayılı Kanunun kira tespitine ilişkin hükümleri": `${TBK} | kira tespitine`,
      "6098 sayılı Türk Borçlar Kanunu kira tespiti": `${TBK} | kira tespiti`,
      "6098 sayılı TBK kira tespiti": `${TBK} | kira tespiti`,
      "11/1/2011 tarihli ve 6098 sayılı Türk Borçlar Kanunu kira tespiti": `${TBK} | kira tespiti`,
      "kira tespiti 6098 sayılı Kanun": `${TBK} | kira tespiti`,
      "1475 sayılı İş Kanunu kıdem tazminatı": "1475 | İş Kanunu | kıdem tazminatı",
      "2004 sayılı Kanun haciz": "2004 | İcra ve İflas Kanunu | haciz",
      "6331 sayılı Kanun risk değerlendirmesi": "6331 | – | risk değerlendirmesi",
      "6331 sayılı İş Sağlığı ve Güvenliği Kanunu risk değerlendirmesi": "6331 | İş Sağlığı ve Güvenliği Kanunu | risk değerlendirmesi",
      "6284 sayılı Yasa uzaklaştırma": "6284 | – | uzaklaştırma",
    });
    expect(adliKonu("5651 sayılı Kanun kapsamında erişim engelleme")).toMatchObject({ no: "5651", konu: "erişim engelleme" });
    // Numara tablodaki kanunun, yazılan ad başka bir kanunun: ad tablodakiyle değiştirilmez. Tablodaki adın kısası tablodaki kanundur.
    expect(adliKonu("4760 sayılı Toprak Bayramı Kanunu tatil günü")).toEqual({ no: "4760", ad: "Toprak Bayramı Kanunu", konu: "tatil günü" });
    // Numarayı iki kanun taşımıyorsa numara kesindir: ad yanlış da yazılsa konu o kanunun maddelerinde aranır.
    expect(adliKonu("6769 sayılı Marka Kanunu itiraz süresi")).toEqual({ no: "6769", ad: "Sınai Mülkiyet Kanunu", konu: "itiraz süresi" });
    expect(adliKonu("5411 sayılı Bankalar Kanunu zimmet")).toEqual({ no: "5411", ad: "Bankacılık Kanunu", konu: "zimmet" });
    expect(adliKonu("6098 sayılı Borçlar Yasası kira tespiti")).toEqual({ no: "6098", ad: "Türk Borçlar Kanunu", konu: "kira tespiti" });
  });

  test("madde de yazılmışsa konunun başına geçer: arşiv onu madde belirteciyle arar", () => {
    hepsi({
      "TBK 344 kira bedeli": `${TBK} | madde 344 kira bedeli`,
      "TBK m. 344 kira bedeli": `${TBK} | madde 344 kira bedeli`,
      "TBK m.344/2 kira bedeli": `${TBK} | madde 344 kira bedeli`,
      "TBK madde 344 kira bedeli": `${TBK} | madde 344 kira bedeli`,
      "Türk Borçlar Kanununun 344. maddesi kira bedeli": `${TBK} | madde 344 kira bedeli`,
      "TBK 344. maddesine göre kira bedeli": `${TBK} | madde 344 kira bedeli`,
      "6098 sayılı Kanun m. 344 kira bedeli": `${TBK} | madde 344 kira bedeli`,
      "CMK 100 tutuklama nedenleri": "5271 | Ceza Muhakemesi Kanunu | madde 100 tutuklama nedenleri",
      "HMK 305/A tamamlama talebi": "6100 | Hukuk Muhakemeleri Kanunu | madde 305/A tamamlama talebi",
      "kira bedeli TBK 344": `${TBK} | madde 344 kira bedeli`,
      "kira bedeli TBK m. 344": `${TBK} | madde 344 kira bedeli`,
      "TCK 158/1-f banka dolandırıcılığı": "5237 | Türk Ceza Kanunu | madde 158 banka dolandırıcılığı", // bent harfi konuya karışmaz
      "TCK m. 158/1-f, banka dolandırıcılığı": "5237 | Türk Ceza Kanunu | madde 158 banka dolandırıcılığı",
      "TBK 344 fıkra 2 kira bedeli": `${TBK} | madde 344 fıkra 2 kira bedeli`,
    });
  });

  test("birden çok madde ve kitap, kısım, bölüm, fıkra numarası tek madde diye okunmaz", () => {
    hepsi({
      "TBK 344 ve 345 kira bedeli": `${TBK} | 344 ve 345 kira bedeli`,
      "TBK 344-345 kira bedeli": `${TBK} | 344-345 kira bedeli`,
      "Türk Ceza Kanunu 2. kitap": "5237 | Türk Ceza Kanunu | 2. kitap",
      "Türk Ceza Kanunu 2. kitap hırsızlık": "5237 | Türk Ceza Kanunu | 2. kitap hırsızlık",
      "TBK 1. kısım genel hükümler": `${TBK} | 1. kısım`,
      "TTK 4 üncü kısım limited şirket": "6102 | Türk Ticaret Kanunu | 4 üncü kısım limited şirket",
      "TMK 3. bölüm velayet": "4721 | Türk Medeni Kanunu | 3. bölüm velayet",
      "TBK 2. ayırım kira": `${TBK} | 2. ayırım kira`,
      "TBK 2. fıkra kira": `${TBK} | 2. fıkra kira`,
      "TBK m. 2 bölüm": `${TBK} | madde 2 bölüm`, // `m.` yazılmışsa maddedir
    });
  });

  test("baştaki bağlaç konuya girmez", () => {
    hepsi({ "Anayasa ve idare hukuku": "2709 | Türkiye Cumhuriyeti Anayasası | idare hukuku", "TBK ve kira tespiti": `${TBK} | kira tespiti` });
  });

  test("kısaltmanın ardındaki sayı: ardında birim varsa miktar, birime benzeyen söz (`aydınlatma`, `kişisel`) varsa maddedir", () => {
    const konusu = (ifade: string): string | undefined => adliKonu(ifade)?.konu;
    for (const [ifade, madde] of [
      ["KVKK 10 aydınlatma yükümlülüğü", "10"], ["TKHK 8 ayıplı mal", "8"], ["KVKK 5 kişisel veri işleme şartları", "5"], ["TMK 24 kişilik hakkının korunması", "24"], ["İş K. 17 işçinin bildirim süresi", "17"], ["TKHK 52 abonelik sözleşmesi", "52"],
      ["TTK 616 ortaklar kurulu", "616"], ["TBK 620 ortaklık sözleşmesi", "620"], ["KMK 20 ortak gider", "20"], ["TMK 336 ortak velayet", "336"], ["KTK 65 yasak yükleme", "65"], ["TTK 776 senet unsurları", "776"], ["KMK 19 kat malikleri", "19"], ["KMK 44 kat ilavesi", "44"],
      ["TBK 253 taksitle satış", "253"], ["İş Kanunu 53 yıllık izin", "53"], ["İş K. 46 hafta tatili ücreti", "46"], ["İş K. 63 haftalık çalışma süresi", "63"], ["İş K. 18 işçi sayısı", "18"], ["DMK 40 üyelik", "40"],
      ["İş K. 17 ihbar tazminatı", "17"], ["TBK. 344 kira bedeli", "344"], ["TBK.m.344 kira bedeli", "344"], ["iş k. 25 haklı fesih", "25"],
    ] as const) expect(konusu(ifade), ifade).toMatch(new RegExp(`^madde ${madde} `));
    for (const ifade of [
      "TBK 2 aylık süre", "İş Kanunu 30 işçi", "İş Kanunu 30 işçi çalıştıran işyeri", "İş Kanunu 30 işçiden az", "HMK 6 ay", "HMK 15 günlük süre", "HMK 2 hafta", "HMK 2 haftalık süre", "TCK 3 yılda bir", "TCK 7 yıl hapis", "İş Kanunu 18 yaşından küçük", "İş Kanunu 15 yaş sınırı",
      "TTK 5 ortak bulunması", "TCK 3 kat artırım", "TBK 10 bin lira", "KVKK 100 kişilik işyeri", "İş Kanunu 45 saatlik çalışma", "HMK 3 aya kadar", "TTK 50 üye", "İş Kanunu 50 işçi çalıştırma",
    ]) expect(konusu(ifade), ifade).toMatch(/^[0-9]+ /);
    expect(konusu("İş Kanunu. 17 ihbar tazminatı")).toBe("17 ihbar tazminatı"); // cümle noktası
    expect(oku("5510 yaşlılık aylığı")).toBe("5510 | Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu | yaşlılık aylığı");
  });

  test("tümü büyük yazılmış ifade küçük yazılmışıyla aynı okunur (`İLE`, `SAYILI`, `TARİHLİ`)", () => {
    for (const ifade of [
      "TBK 344 ile 345 kira bedeli", "TBK 344 ve 345 kira bedeli", "TBK 344/son kira bedeli", "TBK m. 344 kira bedeli", "TBK geçici 2 kira bedeli", "6098 sayılı Kanun ile ilgili kira tespiti", "6098 sayılı Türk Borçlar Kanununa göre kira tespiti",
      "11 Ocak 2011 tarihli ve 6098 sayılı Türk Borçlar Kanunu kira tespiti", "11.1.2011 tarih ve 6098 sayılı Kanun kira tespiti", "Kanun Numarası: 4857 kıdem tazminatı", "mülga 743 yasal mal rejimi", "İİK ihalenin feshi ve iptali", "5941 karşılıksız çek",
      "4857 sayılı Kanun ve BK hükümleri", "İş Kanunu ile ilgili kıdem tazminatı", "3 Mart 1340 tarihli ve 431 sayılı Kanunla Hazineye Kalan Taşınmaz Malların Devri Hakkında",
    ]) {
      expect(oku(ifade.toLocaleUpperCase("tr"))?.split(" | ").at(-1)?.toLocaleLowerCase("tr"), ifade).toBe(oku(ifade)?.split(" | ").at(-1)?.toLocaleLowerCase("tr"));
    }
  });

  test("konudaki tür sözcüğü sıradan anlamındaysa konudur", () => {
    hepsi({
      "CMK kanun yararına bozma": "5271 | Ceza Muhakemesi Kanunu | kanun yararına bozma",
      "HMK istinaf kanun yoluna başvuru": "6100 | Hukuk Muhakemeleri Kanunu | istinaf kanun yoluna başvuru",
      "TMK kanuni temsilci": "4721 | Türk Medeni Kanunu | kanuni temsilci",
      "CMK tutuklama kararı": "5271 | Ceza Muhakemesi Kanunu | tutuklama kararı",
      "Tebligat Kanunu usulsüz tebliğ": "7201 | Tebligat Kanunu | usulsüz tebliğ",
      "HMK eski hale getirme": "6100 | Hukuk Muhakemeleri Kanunu | eski hale getirme",
      "İş Kanunu eski hükümlü çalıştırma": `${IS} | eski hükümlü çalıştırma`,
    });
  });

  test("`kanun` konunun sözü de olur; kısaltmanın ardındaki `kanunu` kısaltmanındır", () => {
    hepsi({
      "TBK sözleşmeye uygulanacak kanun": `${TBK} | sözleşmeye uygulanacak kanun`,
      "TCK lehe kanun uygulaması": "5237 | Türk Ceza Kanunu | lehe kanun uygulaması",
      "CMK kanuna aykırı delil": "5271 | Ceza Muhakemesi Kanunu | kanuna aykırı delil",
      "TBK kanunu kira tespiti": `${TBK} | kira tespiti`,
      "4857 hafta tatili ücreti": `${IS} | hafta tatili ücreti`,
      "657 yıllık izin hakkı": "657 | Devlet Memurları Kanunu | yıllık izin hakkı",
      "HMK 305/A maddesine göre kararın tebliğinden itibaren tamamlama talebi": "6100 | Hukuk Muhakemeleri Kanunu | madde 305/A kararın tebliğinden itibaren tamamlama talebi",
      "İcra ve İflas Kanunu ödeme emrinin tebliği": "2004 | İcra ve İflas Kanunu | ödeme emrinin tebliği",
      "22/5/2003 tarihli ve 4857 sayılı Kanun kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "2003 tarihli ve 4857 sayılı Kanun kıdem tazminatı": `${IS} | kıdem tazminatı`,
      "anılan 4857 sayılı Kanun fazla mesai": `${IS} | fazla mesai`,
      "yürürlükteki Türk Ceza Kanunu hakaret suçu": "5237 | Türk Ceza Kanunu | hakaret suçu",
      "7223 sayılı Kanun ürün güvenliği tedbirleri": "7223 | – | ürün güvenliği tedbirleri",
    });
  });
});

describe("yürürlükteki iki kanunun ortak kısaltması", () => {
  test("öbür kanun da bildirilir: hangisinin arandığını konu söyler", () => {
    expect(adliKonu("TMK 7/2 terör örgütü propagandası")).toEqual({ no: "4721", ad: "Türk Medeni Kanunu", konu: "madde 7 terör örgütü propagandası", obur: { no: "3713", kisaltma: "TMK" } });
    expect(adliKonu("kaçak sigara kmk")).toEqual({ no: "634", ad: "Kat Mülkiyeti Kanunu", konu: "kaçak sigara", obur: { no: "5607", kisaltma: "kmk" } });
  });

  test("tablodaki bütün kısaltmalardan yalnız dördü böyledir; önceki kanunlar (743, 6762, 1475, 2675) bu sınıfta değildir", () => {
    const ortak = KANUN_ADLARI.flatMap(({ no, kisaltmalar }) => (no === null ? [] : kisaltmalar)).flatMap((k) => (adliKonu(`${k} deneme konusu`)?.obur === undefined ? [] : [[k, adliKonu(`${k} deneme konusu`)!.obur!.no]]));
    expect(Object.fromEntries(ortak)).toEqual({ TMK: "3713", TTK: "2634", KMK: "5607", KTK: "4925" });
  });

  test("adı ya da numarası da yazılmışsa kanun bellidir", () => {
    for (const ifade of ["Türk Medeni Kanunu velayet", "Türk Medeni Kanunu (TMK) velayet", "TMK (Türk Medeni Kanunu) velayet", "4721 sayılı TMK velayet", "4721 TMK velayet", "TMK 4721 velayet"]) {
      expect(adliKonu(ifade), ifade).toEqual({ no: "4721", ad: "Türk Medeni Kanunu", konu: "velayet" });
    }
    expect(adliKonu("3713 sayılı TMK örgüt propagandası")).toEqual({ no: "3713", ad: null, konu: "örgüt propagandası" });
  });
});

describe("tek kanun ve konu değilse okunmaz", () => {
  const hicbiri = (...ifadeler: string[]): void => {
    for (const ifade of ifadeler) expect(oku(ifade), ifade).toBeNull();
  };

  test("başlık yazımı, tarih ve gönderme sözü (`anılan`, `yeni`) konu değildir", () => {
    hicbiri("1965 tarihli ve 2918 sayılı Kanun", "22/5/2003 tarihli ve 4857 sayılı Kanun", "Kanun No: 2547 Yükseköğretim Kanunu", "Kanun Numarası: 4857 İş Kanunu madde 5", "YÜKSEKÖĞRETİM KANUNU Kanun No. 2547 Kabul Tarihi: 4.11.1981");
    hicbiri("anılan 2547 sayılı Yükseköğretim Kanunu", "söz konusu 4857 sayılı Kanun", "SÖZ KONUSU 4857 SAYILI İŞ KANUNU", "yeni Karayolları Trafik Kanunu", "yürürlükteki Karayolları Trafik Kanunu m. 5", "eski 2547 Yükseköğretim Kanunu", "eski ve yeni Türk Ceza Kanunu", "mülga 2918 sayılı Karayolları Trafik Kanunu hız sınırı");
  });

  test("adında kanun geçen başka kanun: değişiklik, yürürlük ve uygulama kanunları", () => {
    hicbiri("Türk Borçlar Kanununun Yürürlüğü ve Uygulama Şekli", "Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun", "Ceza Muhakemesi Kanununda Değişiklik Yapılması", "Katma Değer Vergisi Kanununa Bir Geçici Madde Eklenmesine", "Harçlar Kanununun Bir Maddesinin Yürürlükten Kaldırılması", "Gelir Vergisi Kanunu ve Bazı Kanunlarda Değişiklik Yapılmasına");
    hicbiri("Mülga 2613 ve 766 Sayılı Kanunlarla Hazine Adına Tescil Edilen Miktar Fazlalıklarının Devrine Dair Kanun", "2613 ve 766 sayılı kanunlarla tescil edilen taşınmazlar", "1211 Sayılı ve 2547 Sayılı Kanunlarda Değişiklik Yapılması Hakkında Kanun", "Üç İlçe Kurulması ile 190 Sayılı Kanun Hükmünde Kararnamenin Eki Cetvellerde Değişiklik Yapılması Hakkında Kanun");
    hicbiri("16 Nisan 1340 Tarih ve 486 Numaralı Kanunun Bazı Maddelerini Muaddil Kanun", "5661 Yüksek Öğrenim Öğrenci Yurtları ve Aşevleri Hakkındaki Kanuna Ek Kanun", "3298 Uyuşturucu Maddelerle İlgili Kanun", "Expo 2016 Antalya Kanunu", "Expo 2016 Antalya Kanunu m. 5");
    hicbiri("Ceza Muhakemesi Kanunu ile Yapı Denetimi hakkında Kanun arasındaki ilişki", "Bankacılık Kanunu ile Fahri Konsolosların Aidatı Hakkında Kanun arasındaki ilişki", "Yükseköğretim Kanunu ve Ereğli Havzai Fahmiyesi Maden Amelesinin Hukukuna Müteallik Kanun");
  });

  test("tabloda olmayan adın başı bir sayıya dayanıyorsa ad okunmaz; tireli sözcük tek sözcüktür", () => {
    hicbiri("4 İl ve 5 İlçe Kurulması Hakkında Kanun", "18 Mart Gününün Şehitler Günü ve 19 Eylül Gününün Gaziler Günü İlan Edilmesi Hakkında Kanun", "Atatürk Orman Çiftliği Arazisinden 167 Dönüm Metrekarelik Kısmının Satılması Hakkında Kanun", "Atatürk Orman Çiftliği Arazisinin 8070 Dekarının Satılması Hakkında Kanun", "Atatürk Orman Çiftliği Arazisinden (1.148.576) Dekarının Satılması Hakkında Kanun m. 5");
    hicbiri("Bazı Yatırım ve Hizmetlerin Yap-işlet-devret Modeli Çerçevesinde Yaptırılması Hakkında Kanun", "İstanbul Elektrik,tramvay ve Tünel İdareleri Teşkilatının Devrine Dair Kanun", "16 Mart 1336 Tarihinden İtibaren Aktedilen Mukavelatın Addi Hakkında Kanun");
    hicbiri("yeni 130 İlçe Kurulması Hakkında Kanun", "Uyuşturucu Maddelerle İlgili Kanun ile Askeri Ceza Kanunu arasındaki ilişki", "19 Ekim 1960 Tarihli ve 105 Sayılı Kanunun Kaldırılması", "Türk Borçlar Kanunu (TBK)'nun 344. maddesi", "TÜRK BORÇLAR KANUNUNUN 344 ÜNCÜ MADDESİ");
    expect(oku("Türk Borçlar Kanunu (TBK)'nun 344. maddesi kira bedeli")).toBe(`${TBK} | madde 344 kira bedeli`);
    expect(oku("hız sınırı 2918 Karayolları Trafik Kanunu")).toBe("2918 | Karayolları Trafik Kanunu | hız sınırı");
    expect(oku("görevlendirme süresi Yap-İşlet Modeli ile Enerji Satışının Düzenlenmesi Hakkında Kanun")).toBe("– | Yap-İşlet Modeli ile Enerji Satışının Düzenlenmesi Hakkında Kanun | görevlendirme süresi");
  });

  test("baştaki sayı miktarsa ya da ardında adın kısaltması veya maddesi varsa numara + konu değildir", () => {
    hicbiri("213 gün hapis", "634 metre yükseklik", "5000 abone", "3500 işçi", "2500 kişilik toplantı", "4857 TL idari para cezası", "7338 VİVK", "7338 VİVK 5/2-f", "4483 MEMURLAR M. 5", "4483 memurlar madde 5");
  });

  test("numaranın yanındaki ad: madde ya da `değişiklik` de yazılmışsa konu değildir", () => {
    hicbiri("4734 İHALE 10", "4734 KAMU İHALE 10", "4734 kik 10", "2820 siyasi partiler 5", "6098 BORÇLAR 344", "4734 ihale değişiklik", "6098 borçlar değişikliği", "4857 değişiklik", "5393 değişiklikleri", "2004 icra iflas", "657 devlet memurları", "4734 KİK");
    expect(oku("4734 ihale yasağı")).toBe("4734 | Kamu İhale Kanunu | ihale yasağı");
    expect(oku("4857 çalışma koşullarında değişiklik")).toBe(`${IS} | çalışma koşullarında değişiklik`);
    expect(oku("4857 eski hükümlü")).toBe(`${IS} | eski hükümlü`);
    expect(oku("4734 kamu ihale")).toBe("4734 | Kamu İhale Kanunu | kamu ihale"); // yalnız adı: arama arşive gitmez (`kanununAdiMi`)
    const adiMi = (konu: string): boolean => kanununAdiMi("4734", "KAMU İHALE KANUNU", konu);
    expect(["kamu ihale", "KAMU İHALE", "kik", "ihale", "ihale yasağı", "kamu ihale 10", "kamu görevlisi"].map(adiMi)).toEqual([true, true, true, false, false, false, false]);
    expect([kanununAdiMi("6098", "TÜRK BORÇLAR KANUNU", "borçlar"), kanununAdiMi("6356", "SENDİKALAR VE TOPLU İŞ SÖZLEŞMESİ KANUNU", "toplu iş sözleşmesi")]).toEqual([true, false]);
  });

  test("numarayla anılan kanunun ardı başka bir kanunun adıysa: `… Hakkında`, `…mesine`", () => {
    hicbiri("3 MART 1340 TARİHLİ VE 431 SAYILI KANUNLA HAZİNEYE KALAN TAŞINMAZ MALLARIN DEVRİ HAKKINDA", "13.7.1956 Tarihli ve 6801 Sayılı Kanuna Göre Subaylığa Geçirilen Bazı Emekli Yarbayların Aylıklarının Düzeltilmesine");
    hicbiri("Anadolu Ajansı Türk Anonim Şirketinin 6762 Sayılı Türk Ticaret Kanununun 272 Nci Maddesinden İstisna Edilmesine", "Zeytinciliğin Islahı Hakkındaki 3573 Sayılı Kanunun Sakız ve Nevileriyle Harnupluklara Da Teşmiline");
    hicbiri("24/11/1934 Tarih ve 2587 Sayılı Kanunla Verilen Atatürk Adının Hiç Bir Kimse Tarafından Alınamıyacağını Buyuran", "16 Nisan 1340 Tarih ve 486 Numaralı Kanunun Bazı Maddelerini Muaddil", "3670 Sayılı Kanunun 4 Üncü Maddesine Bir Bent Eklenmesi");
    expect(oku("6098 sayılı Kanun kira bedelinin tespiti hakkında")).toBe(`${TBK} | kira bedelinin tespiti`);
    expect(oku("4857 sayılı İş Kanununun kıdem tazminatına ilişkin")).toBe(`${IS} | kıdem tazminatına`);
  });

  test("kalkmış kanunun yalın numarası; yanında ikinci bir kanunun iki harfli kısaltması", () => {
    hicbiri("mülga 634", "mülga 743 yasal mal rejimi", "eski 4857 kıdem tazminatı", "634 mülga");
    hicbiri("4857 sayılı Kanun ve BK hükümleri", "4857 sayılı Kanun ve MK miras payı", "HMK ve AY hak arama özgürlüğü");
  });

  test("bir kanunla başka bir şeyin ortak kısaltması (`KİK`, `KVK`, `SPK`)", () => {
    hicbiri("KİK itiraz süresi", "KVK zamanaşımı", "KVK Kurulu kararlarına itiraz", "SPK idari para cezası", "itiraz süresi (KİK)", "tbk ve spk faiz", "faiz tbk spk");
    // Numara hangisi olduğunu söyler
    expect(oku("4734 sayılı KİK itiraz süresi")).toBe("4734 | Kamu İhale Kanunu | itiraz süresi");
    expect(oku("6362 sayılı SPK bilgi suistimali")).toBe("6362 | Sermaye Piyasası Kanunu | bilgi suistimali");
  });

  test("yalnız kanun, yalnız madde, yalnız konu", () => {
    hicbiri("TBK", "İş Kanunu", "6098", "6098 sayılı Kanun", "6098 sayılı Türk Borçlar Kanunu", "Türk Borçlar Kanunu (TBK)", "Karayolları Trafik Kanunu", "KVKK'ya göre");
    hicbiri("TBK 344", "TBK m. 344", "TBK madde 344/2", "İş Kanunu madde 17", "Türk Borçlar Kanununun 344. maddesi", "6098 sayılı Kanunun 344 üncü maddesi", "5237/141", "TCK 141/2-b", "TBK geçici madde 2", "İş Kanunu ek 3", "TBK 344 ve 345");
    hicbiri("kıdem tazminatı", "kira bedelinin tespiti", "kanun yoluna başvuru süresi", "kanuni faiz", "lehe kanun uygulaması", "", "…");
  });

  test("kanunun yanında yalnız genel söz var", () => {
    hicbiri("TBK hükümleri", "KVKK metni", "6098 güncel hali", "İş Kanunu tam metin", "TBK ilgili maddeleri", "KVKK nedir", "TCK son hali pdf", "İş Kanunu maddeleri", "6098 sayılı Kanun hükümleri uyarınca", "TBK genel hükümler");
  });

  test("iki kanun", () => {
    hicbiri("TBK ve TTK faiz", "TBK TTK faiz", "İş Kanunu ve TBK kıdem tazminatı", "4857 ve 6098 sayılı Kanunlar ihbar", "6098 sayılı Kanun ile 6102 sayılı Kanun faiz", "HMK istinaf CMK istinaf", "4857 sayılı Kanun ve İş Mahkemeleri Kanunu arabuluculuk", "TBK SPK faiz");
  });

  test("konudaki dört haneli kanun numarası ikinci kanundur; yıl ve miktar değildir", () => {
    hicbiri("İş Kanunu 4447 işsizlik sigortası", "657 aylık 5510", "Zeytinciliğin Islahı Hakkındaki 3573 Sayılı Kanunun Harnupluklara Da Teşmiline 6777", "16 Nisan 1340 Tarih ve 486 Numaralı Kanunun Bazı Maddelerini Muaddil 1608 madde 5");
    expect(oku("İş Kanunu 2024 asgari ücret")).toBe(`${IS} | 2024 asgari ücret`);
    expect(oku("657 sayılı Kanun 3600 ek gösterge")).toBe("657 | Devlet Memurları Kanunu | 3600 ek gösterge");
    expect(oku("5510 sayılı Kanun 7250 gün prim")).toBe("5510 | Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu | 7250 gün prim");
  });

  test("numara ile ad çelişiyor", () => {
    hicbiri("6098 sayılı Türk Ceza Kanunu hırsızlık", "4857 TBK kira tespiti");
  });

  test("kalkmış kanun; sıradan `eski` buna girmez", () => {
    hicbiri("eski Borçlar Kanunu kira", "mülga TCK hırsızlık", "eski TTK anonim şirket", "765 sayılı mülga TCK hırsızlık", "mülga 1475 sayılı İş Kanunu kıdem tazminatı", "Türk Ceza Kanunu (eski) hırsızlık", "hırsızlık eski TCK", "yürürlükten kaldırılan İş Kanunu kıdem tazminatı");
  });

  test("adında kanun geçen başka belge", () => {
    hicbiri(
      "İş Kanununa İlişkin Çalışma Süreleri Yönetmeliği",
      "Türk Ticaret Kanununun Yürürlüğü ve Uygulama Şekli Hakkında Kanun",
      "Kamu İhale Kanunu fiyat farkı kararnamesi",
      "Gelir Vergisi Genel Tebliği",
      "Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)",
      "Türk Vatandaşlığı Kanununun Uygulanmasına İlişkin Yönetmelik",
      "Türk Vatandaşlığı Kanununun Uygulanmasına İlişkin Bazı Parasal Sınırlar Hakkında Karar",
      "4734 sayılı Kamu İhale Kanununa Göre İhalesi Yapılan İşlerde Uygulanacak Esaslar",
      "İcra ve İflas Kanunu Yönetmeliği",
      "KVKK tebliği aydınlatma",
      "Bilgi Edinme Hakkı Kanununun Uygulanmasına İlişkin Esas ve Usuller Hakkında Yönetmelik",
      "İş Kanununda Değişiklik Yapılmasına Dair Kanun",
      "İŞ KANUNUNDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN",
    );
  });

  test("adı bir kanunun ekli adıyla başlayan belge, tür sözcüğü yazılmamış olsa da: yürürlük, uygulama, `ilişkin`, `dair`", () => {
    hicbiri("Türk Medeni Kanununun yürürlüğü", "Türk Borçlar Kanununun yürürlüğü", "Türk Ticaret Kanununun yürürlüğü", "Türk Ceza Kanununun yürürlük", "Ceza Muhakemesi Kanununun yürürlük", "TÜRK TİCARET KANUNUNUN YÜRÜRLÜĞÜ", "Türk Ticaret Kanunu'nun yürürlüğü");
    hicbiri("İş Kanununa İlişkin Fazla Çalışma ve Fazla Sürelerle Çalışma", "Tebligat Kanununun Uygulanmasına Dair", "Sular Kanununun Uygulanışını Gösteren", "İcra ve İflas Kanununun Tatbikatına", "6245 sayılı Kanunun Uygulanmasına Dair");
    hicbiri("Bilgi Edinme Hakkı Kanununun Uygulanmasına İlişkin Esas ve Usuller", "Türk Medeni Kanununun Velayet, Vesayet ve Miras Hükümlerinin Uygulanmasına İlişkin", "6762 Sayılı Türk Ticaret Kanununun 272 nci Maddesinden İstisna Edilmesine Dair", "3573 Sayılı Kanunun Harnupluklara Da Teşmiline Dair");
    // Ek kanunun adında değilse ya da söz başka anlamdaysa konudur
    expect(oku("TBK yürürlük")).toBe(`${TBK} | yürürlük`);
    expect(oku("Türk Ticaret Kanununun yürürlük tarihi")).toBe("6102 | Türk Ticaret Kanunu | yürürlük tarihi");
    expect(oku("Türk Ticaret Kanununun yürürlüğe girişi")).toBe("6102 | Türk Ticaret Kanunu | yürürlüğe girişi");
    expect(oku("İş Kanununun uygulanma alanı")).toBe(`${IS} | uygulanma alanı`);
  });

  test("ekli anılış başka bir belgenin adının başı da olabilir: kaynakta önce bütünü ad olarak denensin", () => {
    for (const ifade of ["Türk Borçlar Kanununun kira hükümleri", "İş Kanununa tabi işçiler", "1475 Sayılı İş Kanununa Tabi İş Yerlerinde Çalışanlar", "107 Sayılı Kanuna Göre İhdas Edilen Muhasebe Büroları", "Türk Medeni Kanunu Hükümlerine Göre Kurulan Vakıfların Tescil ve İlanı", "6098 sayılı Kanun'un kira hükümleri"]) {
      expect(adliKonu(ifade)?.adOlabilir, ifade).toBe(true);
    }
    for (const ifade of ["Türk Borçlar Kanununa göre kira tespiti", "Türk Borçlar Kanununun 344. maddesi kira bedeli", "Türk Borçlar Kanunu kiracının ihtiyaç nedeniyle tahliyesi davası", "TBK'nın kira hükümleri", "İş Kanununda kıdem tazminatı", "6098 kira tespiti"]) {
      expect(adliKonu(ifade), ifade).not.toBeNull();
      expect(adliKonu(ifade), ifade).not.toHaveProperty("adOlabilir");
    }
  });

  test("tek anlamlı olmayan kısaltma ve ad", () => {
    hicbiri("BK kira", "MK velayet", "SPK bilgi suistimali");
  });

  test("başka bir ülkenin ya da dönemin anayasası 2709 değildir", () => {
    hicbiri("1961 Anayasası grev hakkı", "Alman Anayasası temel haklar", "grev hakkı 1961 Anayasası", "ABD Anayasası ifade özgürlüğü", "1924 Anayasası'nda yargı", "alman anayasası temel haklar", "1961 Anayasa grev hakkı", "KKTC Anayasası mülkiyet hakkı", "Azerbaycan Cumhuriyeti Anayasası mülkiyet hakkı");
    for (const ifade of ["1982 Anayasası mülkiyet hakkı", "Türk Anayasası mülkiyet hakkı", "T.C. Anayasası mülkiyet hakkı", "Türkiye Cumhuriyeti Anayasası mülkiyet hakkı", "2709 sayılı Türkiye Cumhuriyeti Anayasası mülkiyet hakkı", "2709 sayılı Anayasa mülkiyet hakkı", "mülkiyet hakkı Anayasa"]) {
      expect(oku(ifade), ifade).toBe("2709 | Türkiye Cumhuriyeti Anayasası | mülkiyet hakkı");
    }
  });

  test("`Türk Kanunu Medenisi` (743) «Türk Kanunu» değildir", () => {
    hicbiri("Türk Kanunu Medenisi yasal mal rejimi", "Türk Kanunu Medenisinin Yürürlükten Kaldırılmış Hükümleri");
  });

  test("Anayasa Mahkemesi Anayasa değildir; `ay` zaman birimidir", () => {
    hicbiri("Anayasa Mahkemesi bireysel başvuru süresi", "Anayasa Mahkemesine bireysel başvuru", "bireysel başvuru Anayasa Mahkemesi", "Anayasaya aykırılık iddiası", "anayasa hukuku", "Anayasa değişikliği halkoylaması");
    hicbiri("iki ay içinde itiraz", "İKİ AY İÇİNDE İTİRAZ", "ay sonunda ödeme", "3 AY içinde itiraz", "itiraz süresi 2 AY", "AY SONU ÖDEME");
  });

  test("kanun numarası olmayan sayı: yıl, miktar, küçük sayı, başka türün numarası", () => {
    hicbiri("2004 yılı asgari ücret", "2024 kira artış oranı", "2004 ihtiyati haciz", "2024 asgari ücret", "1994 kriz tazminatı", "7200 gün prim", "3600 ek gösterge", "5000 TL ceza", "10000 nüfus", "65 yaş aylığı", "158 nitelikli dolandırıcılık", "112 acil çağrı", "492 harç istisnası", "18 yaşından küçük işçi");
    hicbiri("375 sayılı KHK ek ödeme", "1 sayılı Cumhurbaşkanlığı Kararnamesi teşkilat", "9903 sayılı Karar yatırım teşviki", "310 seri no'lu Gelir Vergisi Genel Tebliği", "2012/3305 sayılı Karar teşvik");
  });

  test("işleçli ifade kaynağın diliyledir", () => {
    hicbiri('TBK "kira bedelinin tespiti"', "TBK kira -tahliye", "+TBK +kira");
  });
});

test("maddeden sonra uzayan ve noktalamayla kesilen konu süreyi katlamaz", () => {
  // Kalıpta sözcük arası boş da olabilirse her harf süreyi 1,8 katına çıkarır: bu iki soru dakikalar sürer.
  for (const [soru, konu] of [
    ["4857 fesih madde 18 işe iadede ispat yükü kimdedir, süre", "fesih madde 18 işe iadede ispat yükü kimdedir, süre"],
    ["4857 fesih m. 18 işe iade davasında ispat yükü (süre)", "fesih m. 18 işe iade davasında ispat yükü (süre"],
  ] as const) {
    const basla = performance.now();
    expect(adliKonu(soru)?.konu).toBe(konu);
    expect(performance.now() - basla, soru).toBeLessThan(500);
  }
  expect(adliKonu("4857 fesih m. 18 iade")).toBeNull();
});
