// Reklam Kurulu gerekçesinin kapalı sözlüğü (Tur 20): ad aranmaz, yalnız bilinen sözcük görünür. Adlar, hesaplar, şirketler ve numaralar UYDURMADIR. Ad ya da soyadı olabilen olağan sözcükler
// (`deniz`, `kaya` gibi) listedendir, bir kişiyi göstermez.

import { describe, expect, test } from "vitest";

import { gerekceyiSuz } from "../../src/kaynak/reklam-bulteni";
import sozlukJson from "../../src/kaynak/reklam-sozluk.json";

const suz = (s: string): string => gerekceyiSuz(s).replace(/\s+/g, " ");

describe("hukuki içerik olduğu gibi kalır", () => {
  test.each([
    "Dolayısıyla inceleme konusu tanıtımların;",
    "- 6502 sayılı Tüketicinin Korunması Hakkında Kanun’un 61 inci maddesi,",
    "- Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği’nin 7/1, 7/2, 7/3-a, b, c ve ç, 8/1-a/b, 26/2, 28/1 ve 32 nci maddeleri",
    "hükümlerine aykırı olduğuna, Buna göre, reklam veren hakkında, 6502 sayılı Kanun’un 63 üncü ve 77/12 nci maddeleri uyarınca 550.059 TL idari para cezası verilmesine karar verilmiştir.",
    "- 5996 sayılı Veteriner Hizmetleri, Bitki Sağlığı, Gıda ve Yem Kanunu’nun 24/3 maddesi",
    "- Sağlık Beyanı ile Satışa Sunulan Ürünlerin Sağlık Beyanları Hakkında Yönetmeliğin 5/1-a maddesi",
    "- Haksız Ticari Uygulama Olarak Kabul Edilen Örnek Uygulamalar (A) Aldatıcı Ticari Uygulamalar bölümünün 17 nci maddesi",
    "Ek Madde 1 ile Geçici 2 nci maddenin (b) bendi ve Ek-1 uyarınca",
    "anılan reklamların durdurulmasına, 1.100.118 TL idari para cezası ve reklamı durdurma cezası verilmesine",
    "01.10.2026 tarihinde ve 5 Ekim 2026 ile Kasım 2026 arasında yayınlanan reklamlarda %50 indirim",
    "2026/1001 dosya numaralı ve E. 2020/12, K. 2021/345 sayılı karar",
    "Reklam Kurulu ve Sağlık Bakanlığı ile Danıştay’ın kararları Resmi Gazete ile yayımlanan",
    "1219 sayılı Kanunu’n 24 üncü maddesi ile Tüzüğünü ve Yönetmeliğini", // `’n`: bültendeki yazım
    "Yönetmeliğin 7/5b ve 28/1 maddeleri ile Kanun’un 63 ve77/12 nci maddeleri", // arası açılmamış
    "a) reklamların ve/veya tanıtımların yanıltıcı olduğu",
    "aykırı olmadığına, inceleme konusu reklam hakkında ceza verilmesine yer olmadığına karar verilmiştir.",
  ])("%s", (metin) => {
    expect(suz(metin)).toBe(metin);
  });

  test("büyük harfli ve satır sonunda bölünmüş öbek de tanınır", () => {
    for (const m of ["TÜKETİCİNİN KORUNMASI HAKKINDA KANUN hükümleri", "Tüketicinin Korunması\nHakkında Kanun hükümleri"]) expect(gerekceyiSuz(m)).toBe(m);
    expect(gerekceyiSuz("Ticari Reklam ve Haksız Ticari Uygulamalar Yönet-\nmeliği hükümleri")).toBe("Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği hükümleri");
    expect(suz("reklamların durdurul-\nmasına")).toBe("reklamların durdurulmasına");
  });
});

describe("sözlükte olmayan sözcük görünmez", () => {
  test.each([
    ["büyük harfli ad", "reklam veren Örnekad Uydurmasoy hakkında"],
    ["bütünü büyük harfli", "reklam veren ÖRNEKAD UYDURMASOY hakkında"],
    ["küçük harfli", "reklam veren örnekad uydurmasoy hakkında"],
    ["karışık yazım", "reklam veren öRnekad uydurmaSOY hakkında"],
    ["ekli", "reklam veren Örnekad Uydurmasoy’un hakkında"],
    ["unvanlı", "reklam veren Op. Dr. Örnekad Uydurmasoy hakkında"],
    ["baş harfli", "reklam veren Ö. K. Uydurmasoy hakkında"],
    ["şirket", "reklam veren Örnekad Uydurmasoy Gıda San. ve Tic. Ltd. Şti. hakkında"],
    ["imsiz yazım", "reklam veren Ornekad Uydurmasoy hakkında"],
    ["olağan sözcük olan ad", "reklam veren Deniz Kaya hakkında"],
    ["olağan sözcük olan ad, büyük harfle", "reklam veren DENİZ KAYA hakkında"],
    ["olağan sözcük olan ad, küçük harfle", "reklam veren deniz kaya hakkında"],
    ["sözlükteki sözcüklerden kurulu unvan", "reklam veren Güzellik Merkezi hakkında"],
    ["başka yazı", "reklam veren Дениз 株式会社 hakkında"],
    ["görünmeyen işaretle bölünmüş", "reklam veren Uydur\u180Emasoy hakkında"],
    ["ayrık im", "reklam veren Uydurmasoy\u0301 hakkında"],
    ["başka rakam", "reklam veren ٠٥٣٢ hakkında"],
  ])("%s", (_ad, metin) => {
    expect(suz(metin).replace("[…] ve […]", "[…]")).toBe("reklam veren […] hakkında");
  });

  test.each([
    ["bağlı sözcüklerden biri olağan", "kampanya-uydurmasoy"],
    ["bağlı sözcüklerden ikincisi olağan", "uydurmasoy/kampanya"],
    ["bağlı sözcüklerden biri büyük harfli", "kampanya/İndirim"],
    ["kesmeden sonrası ek değil", "ürün’uydurmasoy"],
    ["kurum adının kesmeden sonrası ek değil", "Kanun’Uydurmasoy"],
    ["kurum adıyla başlayan soyadı", "Kanunoğlu"],
    ["olağan sözcüğün karışık yazımı", "kamPANYA"],
    ["özel adın küçük harflisi", "türkiye"],
    ["numara önünde baş harf", "Z."],
  ])("%s: bütünü gizlenir", (_ad, yazim) => {
    expect(suz(`ürünün ${yazim} 5 adet`)).toBe("ürünün […] 5 adet");
  });

  test("alıntıya bitişik sözcük ve bilinmeyen im de görünmez", () => {
    expect(suz("reklamda “kapak”kampanya ifadesine")).toBe("reklamda [alıntı][…] ifadesine");
    expect(suz("ürünün ★ 😀 © kampanya")).toBe("ürünün kampanya");
  });

  test("ad listesi: yan yana maskeler tektir, sayısı anlaşılmaz; cümle ve madde sınırı kalır", () => {
    expect(suz("Örnekad Uydurmasoy, Denemead Kurgusoy, Örneksoy tarafından")).toBe("[…] tarafından");
    expect(gerekceyiSuz("tarafından Örnekad\n- Denemead tarafından")).toBe("tarafından […]\n- […] tarafından");
    expect(suz("reklam veren Örneksoy. Kurgusoy tarafından")).toBe("reklam veren […]. […] tarafından");
  });

  test("gizlenen unvanın kısaltma noktası kalmaz: kişi mi şirket mi olduğu anlaşılmaz", () => {
    expect(suz("reklam veren Örnek A.Ş. hakkında")).toBe(suz("reklam veren Örnekad Uydurmasoy hakkında"));
  });

  test.each(["U Y D U R M A", "u y d u r m a", "U. Y. D. U. R. M. A.", "U-Y-D-U-R-M-A", "UYDUR-\nMASOY", "Uydur-\nmasoy", "uydur- masoy", "Kara-\nca", "deniz-\nkaya", "uydurma-soy", "deniz-kaya", "Deniz/Kaya", "uydurma/soy", "[UYDUR MASOY]", "(Uydurmasoy)"])(
    "aralıklı, bölünmüş ve bitişik yazım: %j",
    (yazim) => {
      expect(suz(`reklam veren ${yazim} hakkında`).replace(/[[(]?\[…\][\])]?/, "[…]")).toBe("reklam veren […] hakkında");
    },
  );
});

describe("ad ya da soyadı da olan olağan sözcük", () => {
  test("yanında ad yoksa küçük harflisi görünür", () => {
    for (const m of ["ürünün uzun süre kullanımı", "tüketicilere hediye verilmesi", "gerçek kişi olduğu", "insan sağlığı ve tıbbi bilgi"]) expect(suz(m)).toBe(m);
  });

  test.each([
    ["maske, solda", "örnekad deniz tarafından"],
    ["maske, sağda", "deniz uydurmasoy tarafından"],
    ["maske, bağlaçla", "deniz ve örnekad tarafından"],
    ["maske, virgülle", "örnekad, deniz tarafından"],
    ["maske, noktadan sonra", "örn. deniz tarafından"],
    ["başka bir ad sözcüğü", "deniz güneş tarafından"],
    ["hitap", "deniz hanım tarafından"],
    ["hitap, ekli", "deniz hanımın tarafından"],
    ["önde hitap", "sayın deniz tarafından"],
    ["meslek", "uzman deniz tarafından"],
    ["yakınlık", "eşi deniz tarafından"],
    ["isimli", "deniz isimli tarafından"],
    ["alıntı", "“kapak” deniz tarafından"],
    ["adres", "www.ornek.com deniz tarafından"],
    ["numara", "0532 111 22 33 deniz tarafından"],
  ])("yanında %s varsa görünmez", (_ad, metin) => {
    expect(suz(metin)).not.toMatch(/deniz/i);
    expect(suz(metin)).toMatch(/tarafından$/);
  });

  test("büyük harflisi hiçbir yerde görünmez: cümle başında da, bütünü büyük harfli metinde de", () => {
    for (const m of ["Deniz tarafından yapılan", "yapılmıştır. Deniz tarafından yapılan", "- Deniz tarafından yapılan", "Deniz’in yapılan", "DENİZ TARAFINDAN yapılan", "ürünün Deniz tarafından yapılan"]) expect(suz(m), m).not.toMatch(/deniz/iu);
  });

  test("kalıbın içindeki sözcük komşusuna bakılmadan görünür", () => {
    expect(suz("Örneksoy hesabında yer alan “kapak” ve söz konusu Örnek ürün")).toBe("[…] hesabında yer alan [alıntı] ve söz konusu […] ürün");
  });
});

describe("büyük harfle başlayan sözcük", () => {
  test("cümle ve madde başında olağan sözcükse görünür, cümle içinde görünmez", () => {
    expect(suz("Firmaya ait hesapta. Firmaya ait")).toBe("Firmaya ait hesapta. Firmaya ait");
    expect(suz("reklamda Firmaya ait")).toBe("reklamda […] ait");
    expect(gerekceyiSuz("reklamda\n- Firmaya ait")).toBe("reklamda\n- Firmaya ait");
    expect(suz("ürünün 5 gr. Firmaya ait")).toBe("ürünün 5 gr. […] ait"); // kısaltma noktası
  });

  test("cümle başındaki sözcüğün ardında gizli bir ad varsa o da gizlenir", () => {
    expect(suz("Firmaya Uydurmasoy tarafından")).toBe("[…] tarafından");
  });

  test("gizli sözcüğün noktası cümle bitirmez (`Dr. Ad`)", () => {
    expect(suz("ürün Örn. Firmaya ait")).toBe("ürün […] ait");
    expect(suz("ürün Örnekad. Buna göre")).toBe("ürün […]. Buna göre"); // açılış sözü ad olamaz
  });

  test("ay adı yalnız gün ya da yıl yanında, `Ek` ve `Madde` yalnız numara yanında", () => {
    expect(suz("Eylül tarafından 5 Eylül tarihinde, Eylül 2026 içinde")).toBe("[…] tarafından 5 Eylül tarihinde, Eylül 2026 içinde");
    expect(suz("reklamda Ek tarafından ve Ek 3 uyarınca")).toBe("reklamda […] tarafından ve Ek 3 uyarınca");
  });

  test("kurum adının parçası tek başına görünmez", () => {
    expect(suz("ürün Kurum tarafından")).toBe("ürün […] tarafından");
    expect(suz("ürün Türk tarafından")).toBe("ürün […] tarafından");
    expect(suz("ürün Türk Gıda Kodeksi uyarınca")).toBe("ürün Türk Gıda Kodeksi uyarınca");
    expect(suz("ürün Türk. Gıda Kodeksi uyarınca")).toBe("ürün […]. […] uyarınca");
    expect(suz("ürün Türk’ün Gıda Kodeksi uyarınca")).toBe("ürün […] uyarınca");
  });
});

describe("alıntı", () => {
  test.each([
    ["“Örnek kapak sözü”", "[alıntı]"],
    ["\"Örnek kapak sözü\"", "[alıntı]"],
    ["''Örnek kapak sözü''", "[alıntı]"],
    ["“Örnek kapak sözü“", "[alıntı]"],
    ["«Örnek kapak sözü»", "[alıntı]"],
    ["‘Örnek kapak sözü’", "[alıntı]"],
    ["'Örnek kapak sözü'", "[alıntı]"],
    ["“kampanya\nindirim”", "[alıntı]"],
    ["“kampanya “indirim” hediye”", "[alıntı]"],
    ["“kampanya”, “indirim”", "[alıntı]"],
    ["“kampanya”nın", "[alıntı]"],
    ["“kampanya”’nın", "[alıntı]"],
  ])("%j", (yazim, beklenen) => {
    // `''` → `"` çevrimi bölme adımındadır (`duzenle`)
    expect(suz(`reklamda ${yazim.replaceAll("''", '"')} ifadesine`)).toBe(`reklamda ${beklenen} ifadesine`);
  });

  test("kapanmayan tırnak kurulun kendi sözüne kadar gizler; öyle bir söz yoksa sona kadar", () => {
    const acik = "reklamda “kampanya indirim hediye";
    expect(gerekceyiSuz(`${acik} ürün\nBuna göre, reklamın durdurulmasına`)).toBe("reklamda [alıntı]\nBuna göre, reklamın durdurulmasına");
    expect(gerekceyiSuz(`${acik} ürün\n- 6502 sayılı Kanun`)).toBe("reklamda [alıntı]\n- 6502 sayılı Kanun");
    expect(suz(`${acik} ürün reklamın durdurulmasına`)).toBe("reklamda [alıntı]");
  });

  test("açanı kayıp tırnak cümlenin başına kadar gizler", () => {
    expect(suz("reklam yanıltıcı. kampanya indirim hediye” ifadesine")).toBe("reklam yanıltıcı. [alıntı] ifadesine");
  });

  test("kesmeyle ayrılan ek tırnak sayılmaz", () => {
    expect(suz("Kanun'un 61 inci ve Kanun'un 63 üncü maddeleri")).toBe("Kanun'un 61 inci ve Kanun'un 63 üncü maddeleri");
  });
});

describe("adres, hesap, yol", () => {
  test.each([
    "www.guzellik.com", "https://www.guzellik.com.tr/kampanya", "guzellik.com", "GUZELLIK.COM", "Guzellik.com.tr", "instagram.com/deniz", "@deniz", "@ deniz", "#denizkaya", "# deniz", "deniz_kaya", "deniz.kaya", "deniz@ornek.com", "/deniz", "deniz/kaya/urun",
    "C:\\deniz", "youtu.be/x", "(www.guzellik.com)", "deniz34", "34deniz",
    "@ kampanya", "# indirim", "@kampanya", "#indirim", "kampanya_indirim", "kampanya.indirim", "kampanya.COM", "/kampanya", "kampanya/indirim/hediye", // sözcükleri olağan olsa da
  ])("%s", (yazim) => {
    expect(suz(`ürünün ${yazim} üzerinden`).replace("([…])", "[…]")).toBe("ürünün […] üzerinden");
  });

  test("satır sonunda bölünen adresin kalanı da gizlenir; adresi anlatan söz kalır", () => {
    expect(suz("ürünün www.ornek.com/\nkampanya üzerinden")).toBe("ürünün […] üzerinden");
    expect(suz("ürünün www.ornek.com\nadresli internet sitesinde")).toBe("ürünün […] adresli internet sitesinde");
  });
});

describe("sayı", () => {
  test.each(["0532 111 22 33", "05321112233", "0 532 111 22 33", "(0212) 111 22 33", "+90 532 111 2233", "0532.111.22.33", "0532-111-22-33", "0532/111/22/33", "532/11/12/233", "532/112/33/44", "0532 111\n22 33", "444 1 222", "0 5 3 2 1 1 1 2 2 3 3", "10000000146", "1234567", "TR330006100519786457841326"])(
    "%j görünmez",
    (no) => {
      expect(suz(`ürünün ${no} üzerinden`).replace(/[(+]*\[…\]/, "[…]")).toBe("ürünün […] üzerinden");
    },
  );

  test.each(["1.234.567 TL", "12.345.678,90 TL", "1.234.567 Türk Lirası", "01.10.2026", "01.10.2026-31.10.2026", "2026/123456", "7/1, 7/2 77/12", "%50", "6502"])("%j kalır", (no) => {
    expect(suz(`toplam ${no} tutarında`)).toBe(`toplam ${no} tutarında`);
  });

  test("TL yazmayan uzun sayı görünmez", () => {
    expect(suz("ürünün 1.234.567 adet")).toBe("ürünün […] adet");
  });
});

describe("tek harf yalnız bent işaretiyse görünür", () => {
  test.each([["7/1-a", true], ["7/1-a, b ve c", true], ["5/A", true], ["(A)", true], ["a) reklam", true], ["m. 61", true], ["A. tarafından", false], ["a tarafından", false], ["x, y tarafından", false], ["A B tarafından", false]] as const)("%s → %s", (yazim, gorunur) => {
    expect(suz(`reklamın ${yazim}`)).toBe(gorunur ? `reklamın ${yazim}` : "reklamın […] tarafından");
  });
});

describe("sözlük", () => {
  const { olagan, belirsiz, obekler } = sozlukJson;
  const kume = (s: string) => s.split(" ");

  test("sıralı ve tekildir, iki küme ayrıktır, boyu 80 KiB'ın altındadır", () => {
    for (const s of [olagan, belirsiz]) expect(kume(s)).toEqual([...new Set(kume(s))].sort());
    expect(kume(olagan).filter((w) => kume(belirsiz).includes(w))).toEqual([]);
    expect(new TextEncoder().encode(JSON.stringify(sozlukJson, null, 1)).length).toBeLessThan(80 * 1024);
  });

  test("yalnız küçük harfli, şapkasız Türkçe sözcük taşır; tek harf ve rakam yoktur", () => {
    for (const w of [...kume(olagan), ...kume(belirsiz)]) expect(w).toMatch(/^[a-zçğıöşü]{2,}$/);
  });

  test("sık ön ad, soyadı, hitap ve adres sözü olağan sözcükler arasında değildir", () => {
    const o = new Set(kume(olagan));
    for (const w of "ahmet mehmet ayşe fatma mustafa emine ali hüseyin zeynep elif deniz umut barış güneş yağmur toprak yılmaz kaya demir çelik şahin yıldız öztürk aydın arslan doğan kılıç aslan çetin kara koç kurt özkan şimşek polat uzun kısa hanım bey cadde sokak mahalle".split(" "))
      expect(o.has(w), w).toBe(false);
    expect(obekler.filter((x) => !x.includes(" ")).map((x) => x.replace("+", "").toLocaleLowerCase("tr")).filter((w) => kume(belirsiz).includes(w))).toEqual([]);
  });
});
