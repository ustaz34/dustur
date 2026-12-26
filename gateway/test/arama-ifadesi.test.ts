// Kaynağa giden arama ifadesi (şerit A, A1): src/arama-ifadesi.ts. Saf mantık: Node ortamında koşar, ağ yok.
//
// Beklenen biçimler 22 Aralık 2026 canlı ölçümüne dayanır: Bedesten içtihat ve AYM aramasında düz sözcükler VEYA'dır, `+` zorunlu kılar, `"…"` tam ifadedir, `-` (yalnız Bedesten'de) dışlar; Bedesten harf, rakam ve bu üç işaret
// dışındaki her karakteri, içtihatta şapkalı harfi de reddeder («Sadece harf ve rakam içeren aramalar yapılabilir»).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

import { adYazimi, aramaIfadesi, dislananlarsiz, hukumetNotu, ifadeNotu, islecleri, konuIfadeleri, okunusNotu } from "../src/arama-ifadesi";
import { ftsSorgusu } from "../src/arsiv/normal";
import { GirdiHatasi } from "../src/girdi-hatasi";
import { trBuyuk, trKucuk } from "../src/turkce";

const zorunlu = (metin: string, azami?: number) => aramaIfadesi(metin, { kip: "zorunlu", ...(azami === undefined ? {} : { azami }) });
const temizle = (metin: string) => aramaIfadesi(metin, { kip: "temizle", alan: "ifade" });

/** Kaynağın kabul ettiği alfabe: Türkçe harf, rakam, boşluk ve üç işaret (`Nestlé` reddedildi, `Nestle` 36 karar getirdi); işaret yalnız terimin başında, tırnaklar çift. */
const HARFLER = "[a-zçğıöşüA-ZÇĞİÖŞÜ0-9]+";
const KAYNAK_ALFABESI = new RegExp(`^[+-]?(?:"${HARFLER}(?: ${HARFLER})*"|${HARFLER})(?: [+-]?(?:"${HARFLER}(?: ${HARFLER})*"|${HARFLER}))*$`, "u");

describe("aramaIfadesi zorunlu: işaretler", () => {
  test.each([
    ["itirazın iptali", "+itirazın +iptali"],
    ["+itirazın +iptali", "+itirazın +iptali"],
    ["+kira tahliye", "+kira +tahliye"], // sıralama tarihe göre: «isteğe bağlı» sözcüğün yararı yok
    ["kira -tahliye", "+kira -tahliye"],
    ['"itirazın iptali"', '+"itirazın iptali"'],
    ['+"işe iade" +"geçerli neden"', '+"işe iade" +"geçerli neden"'],
    ['"işe iade" "geçerli neden"', '+"işe iade" +"geçerli neden"'],
    ['fesih -"işe iade"', '+fesih -"işe iade"'],
    ["KİRA TAHLİYE", "+KİRA +TAHLİYE"], // büyük harf kaynakta sorun değil: dokunulmaz
  ])("%s → %s", (metin, ifade) => {
    expect(zorunlu(metin)).toMatchObject({ ifade, dusen: 0 });
  });

  test("tek başına + ve - noktalamadır; yalnız terimin başındaki işaret işleçtir", () => {
    expect(zorunlu("kira - tahliye").ifade).toBe("+kira +tahliye");
    expect(zorunlu("kira -- tahliye").ifade).toBe("+kira +tahliye");
    expect(zorunlu("+ kira").ifade).toBe("+kira");
    expect(zorunlu("kira-tahliye").ifade).toBe("+kira +tahliye"); // sözcük içindeki tire dışlama DEĞİLDİR
    expect(zorunlu("(kira)-tahliye").ifade).toBe("+kira +tahliye");
    expect(zorunlu("m.347-tahliye").ifade).toBe("+347 +tahliye");
    expect(zorunlu("kira – tahliye — dava").ifade).toBe("+kira +tahliye +dava");
  });

  test("yalnız dışlanan terim: GirdiHatasi (iki kipte de; kaynak hiçbir şey aramazdı)", () => {
    for (const metin of ["-tahliye", '-"işe iade"', "-kira -tahliye", "--tahliye"]) {
      expect(() => zorunlu(metin), metin).toThrow(GirdiHatasi);
      expect(() => zorunlu(metin), metin).toThrow(/^metin: .*dışlanan/u);
      expect(() => temizle(metin), metin).toThrow(/^ifade: .*dışlanan/u);
    }
  });
});

describe("dışlama yitmez ve hiçbir yazımda aramaya DÖNMEZ: ya dışlar ya açık hata verir", () => {
  /** Arşivde aranan terimler: dışlanan sözcük burada da görünmemeli. */
  const arsivde = (metin: string) => ftsSorgusu(dislananlarsiz(metin)).ifade;

  test.each([
    ["fesih -sendika", "+fesih -sendika"],
    ["fesih −sendika", "+fesih -sendika"], // U+2212 eksi işareti
    ["fesih ‑sendika", "+fesih -sendika"], // U+2011 bölünmez tire
    ["fesih --sendika", "+fesih -sendika"],
    ["fesih +-sendika", "+fesih -sendika"],
    ["fesih -+sendika", "+fesih -sendika"], // çelişen işaret: dışlama yitmez
    ["fesih (-sendika)", "+fesih -sendika"],
    ["fesih -(sendika)", "+fesih -sendika"],
    ["fesih -( sendika )", "+fesih -sendika"],
    ["fesih -( ( sendika ) )", "+fesih -sendika"],
    ["fesih -[sendika]", "+fesih -sendika"],
    ["fesih -sendika'nın", "+fesih -sendika"],
    ["fesih -(sendika)'nın", "+fesih -sendika"],
    ['fesih -"sendika"', '+fesih -"sendika"'],
    ["fesih -'sendika'", '+fesih -"sendika"'], // JSON içinde çift tırnaktan kaçan ajan
    ["fesih -‘sendika’", '+fesih -"sendika"'],
    ["fesih -`sendika`", '+fesih -"sendika"'],
    ['fesih -"işe iade"', '+fesih -"işe iade"'],
    ["fesih -“işe iade”", '+fesih -"işe iade"'],
    ["fesih -'işe iade'", '+fesih -"işe iade"'],
    ["fesih -'işe iade', -'sendika'", '+fesih -"işe iade" -"sendika"'],
    ['fesih (-"işe iade")', '+fesih -"işe iade"'],
    ['fesih -("işe iade")', '+fesih -"işe iade"'],
    ['fesih -( "işe iade" )', '+fesih -"işe iade"'],
    ["fesih -\"işe iade\"'nin", '+fesih -"işe iade"'],
    ["fesih -(sendika) -(grev)", "+fesih -sendika -grev"],
    // noktalamayla bitişik parçalar BİRLİKTE dışlanır: `-alt +kira` olsaydı «kira» zorunlu tutulurdu
    ["fesih -alt-kira", '+fesih -"alt kira"'],
    ["fesih -(alt-kira)", '+fesih -"alt kira"'],
    // eğik çizgi iki SÖZCÜĞÜ ayırıyorsa ikisi de ayrı dışlanır: `-"tahliye temerrüt"` yalnız yan yana geçerlerse dışlardı
    ["fesih -tahliye/temerrüt", "+fesih -tahliye -temerrüt"],
    ["fesih -(tahliye/temerrüt/grev)", "+fesih -tahliye -temerrüt -grev"],
    ["fesih -tahliye|temerrüt", "+fesih -tahliye -temerrüt"],
    ["fesih -TCK'nın/TBK'nın", "+fesih -TCK -TBK"],
    ["fesih -alt-kira/e-ticaret", '+fesih -"alt kira" -"e ticaret"'],
    ["fesih -2021/6946", '+fesih -"2021 6946"'],
    ["fesih -657/B", '+fesih -"657 B"'],
    ["fesih -md.4/1-a", '+fesih -"md 4 1 a"'],
    ["fesih -1,5", '+fesih -"1 5"'],
    ["fesih -L'Oréal", '+fesih -"L Oreal"'],
  ])("dışlar: %s → %s", (metin, ifade) => {
    expect(zorunlu(metin).ifade).toBe(ifade);
    expect(arsivde(metin)).toBe(ftsSorgusu("fesih").ifade);
  });

  test("tırnaklı ifadenin ardındaki tire de işleçtir", () => {
    expect(zorunlu('"işe iade"-sendika').ifade).toBe('+"işe iade" -sendika');
    expect(zorunlu('fesih -"işe iade"-sendika').ifade).toBe('+fesih -"işe iade" -sendika');
    expect(zorunlu('fesih ""-sendika').ifade).toBe("+fesih -sendika");
    expect(arsivde('"işe iade"-sendika')).toBe('normal:"işe iade"');
  });

  test("işaret parantezin içindeyse yalnız ardındaki terimi dışlar: dışlama grubu işaretten SONRA açılan parantezdir", () => {
    expect(zorunlu("fesih (-sendika grev)").ifade).toBe("+fesih -sendika +grev");
    expect(zorunlu("(fesih -sendika) kira").ifade).toBe("+fesih -sendika +kira");
  });

  test.each([
    ["çok terimli parantez", ["fesih -(sendika, grev)", "fesih -(sendika grev)", "fesih -(sendika OR grev)", 'fesih -("işe iade" sendika)', "fesih -('işe iade')", "fesih -( sendika grev )", "fesih -((sendika) grev)", "fesih (-(sendika grev))", "fesih -(sendika grev", 'fesih -[sendika "işe iade"]']],
    ["sözcüğe yapışık uzun tire", ["fesih –sendika", "fesih —sendika", "fesih ―sendika", "fesih ⁻sendika", "fesih (⁻sendika)", "fesih,⁻sendika", "fesih(⁻sendika)", 'fesih⁻"işe iade"', "fesih (–sendika)", "fesih *–sendika*", 'fesih –"işe iade"', "fesih –'işe iade'", "fesih –(sendika)", "fesih –( sendika )", '"işe iade"–sendika']],
    ["önceki sözcüğe noktalamayla yapışık işaret", ["fesih,-sendika", "fesih;-sendika", "fesih:-sendika", "fesih/-sendika", "fesih|-sendika", "fesih(-sendika)", "fesih,–sendika", "fesih,-( sendika )", 'fesih,-"işe iade"', "fesih,-'işe iade'", '"haksız fesih",-sendika']],
    ["küçük harfli metinde NOT", ["fesih NOT sendika", "fesih AND NOT sendika", "fesih NOT(sendika)", "fesih NOT ( sendika )", 'fesih NOT "işe iade"', "fesih NOT 'işe iade'", 'FESİH NOT "işe iade"', "NOT sendika fesih"]],
    ["ünlem (Lucene'in NOT'u)", ["fesih !sendika", 'fesih !"işe iade"', "fesih && !(sendika)", "fesih,!sendika"]],
    ["kapanmayan ya da kaymış tırnak", ['fesih -"işe iade', "fesih -'işe iade", "fesih -'sendika", "fesih -'Kanun'un 347. maddesi'", "fesih -*'sendika'*", '"fesih -"işe iade""', 'fesih -""işe iade""', 'fesih -"" işe iade', 'fesih" -"sendika"', 'kira fesih" -"işe iade"']],
    ["sözcüğe yapışık tırnaklı dışlama", ['fesih-"işe iade"', "fesih-'işe iade'", 'fesih-("işe iade")']],
    ["dışlanana boşluksuz eklenen ikinci terim", ["fesih -sendika,grev", "fesih -sendika;grev", "fesih -(sendika,grev)", "fesih -sendika+grev", "fesih -sendika(grev)", 'fesih -"işe iade",grev', 'fesih -"işe iade"/"haksız fesih"', 'fesih -sendika/"işe iade"', "fesih -sendika/'işe iade'", "fesih -2021,'işe iade'", 'fesih -"sendika"nın']],
  ])("açık hata: %s", (_ad, metinler) => {
    for (const metin of metinler) {
      expect(() => zorunlu(metin), metin).toThrow(GirdiHatasi);
      expect(() => zorunlu(metin), metin).toThrow(/^metin: dışlama \(-\) okunamadı.*-sözcük ya da -"tam ifade"/u); // ne yazılacağını söyler
      expect(() => temizle(metin), metin).toThrow(/^ifade: dışlama \(-\) okunamadı/u);
      expect(() => dislananlarsiz(metin), metin).toThrow(GirdiHatasi); // arşive de gitmez
    }
  });

  test("ileti, «not» sözcüğünü arayana da ne yapacağını söyler; söylediği yazımlar gerçekten çalışır", () => {
    expect(() => zorunlu("NOT ORTALAMASI iptal")).toThrow(/«not» sözcüğünü arıyorsanız küçük harfle ya da tırnak içinde yazın/u);
    expect(zorunlu("not ortalaması iptal").ifade).toBe("+not +ortalaması +iptal");
    expect(zorunlu('"NOT ORTALAMASI" iptal').ifade).toBe('+"NOT ORTALAMASI" +iptal');
  });

  test("hata iletisi sorgu metnini taşımaz (günlüğe ve yanıta sızmaz)", () => {
    for (const metin of ["fesih –Gizliad", "fesih NOT Gizliad", "fesih,-Gizliad"]) {
      try {
        zorunlu(metin);
        expect.unreachable(metin);
      } catch (e) {
        expect((e as Error).message).not.toMatch(/gizliad|fesih/iu);
      }
    }
  });

  test.each([
    ["kira - tahliye", "+kira +tahliye"],
    ["kira – tahliye", "+kira +tahliye"],
    ["kira—tahliye", "+kira +tahliye"],
    ["2018–2020 kira", "+2018 +2020 +kira"],
    ["Madde 5-(1) kira", "+Madde +5 +1 +kira"],
    ["Madde 5-( 1 ) kira", "+Madde +5 +1 +kira"],
    ["Madde 5.- (1) kira", "+Madde +5 +1 +kira"],
    ["kira (!) tahliye! dava", "+kira +tahliye +dava"],
    ['kira "-"tahliye', "+kira +tahliye"], // tırnak içindeki tire noktalamadır
    ['"kira NOT tahliye"', '+"kira NOT tahliye"'], // tırnak içinde işleç yoktur
    ['"kira,-tahliye –dava" fesih', '+"kira tahliye dava" +fesih'],
    ["kira +NOT tahliye", "+kira +NOT +tahliye"], // ajan sözcüğü işaretlediyse işleç değildir
    ["NOT: kira", "+NOT +kira"],
    ["(NOT) kira", "+NOT +kira"],
    ["ders not ortalaması", "+ders +not +ortalaması"],
    ["KİRA NOT TAHLİYE", "+KİRA +NOT +TAHLİYE"], // SINIR: tümü büyük harfte işleç olduğu anlaşılmaz; sözcük sayılır, dışlanan sözcük yalnız başına aranmaz
    ["+'haksız fiil' kira", '+"haksız fiil" +kira'],
    ["'işe iade','haksız fesih'", "+işe +iade +haksız +fesih"], // virgülden sonraki tırnak ek değildir
    ["Kanun'un 5. maddesi", "+Kanun +5 +maddesi"],
    ["X A.Ş.'nin iflası", "+iflası"],
    ["(X A.Ş.)'nin iflası", "+iflası"],
    ["(KVKK)'nın amacı", "+KVKK +amacı"],
    ["(\"işe iade\")'nin şartı", '+"işe iade" +şartı'],
    ["A…'nın tahliyesi", "+tahliyesi"], // adsızlaştırılmış taraf
    ["davacı ...'nın kusuru", "+davacı +kusuru"], // ad yerine yalnız nokta: `+nın` ek değil zorunlu terim olurdu (ölçüldü: 24.733 yerine 316.240 karar)
    ["davacı …’nın kusuru", "+davacı +kusuru"],
    ["(..'in) kusuru", "+kusuru"],
    ["davacı ... 'haksız fiil'", "+davacı +haksız +fiil"], // noktadan ayrı yazılan tırnak ek değildir
    ["davacı ...'kira' bedeli", "+davacı +kira +bedeli"], // kapanan tırnak çifti de
    ["100 m²'lik taşınmaz", "+100 +taşınmaz"],
    ["6˚'lik eğim", "+6 +eğim"],
    ["100 ₺'lik alacak", "+100 +alacak"],
  ])("dışlama değildir: %s → %s", (metin, ifade) => {
    expect(zorunlu(metin).ifade).toBe(ifade);
  });

  test("işaret, tırnak ve parantezin hiçbir birleşimi dışlananı aramaya çevirmez", () => {
    const oncekiler = [" ", ", ", ",", ";", " (", "(", "/"];
    const isaretler = ["-", "−", "--", "-+", "–", "—", "!", "NOT "];
    const sarmalar = [["", ""], ['"', '"'], ["“", "”"], ["'", "'"], ["‘", "’"], ["(", ")"], ["( ", " )"], ["[", "]"], ['("', '")'], ["('", "')"], ['"', ""], ["'", ""], ["(", ""], ["", ")"], ["*", "*"]] as const;
    let dislayan = 0;
    let hatali = 0;
    for (const once of oncekiler) {
      for (const isaret of isaretler) {
        for (const [ac, kapa] of sarmalar) {
          for (const terim of ["sendika", "sendika aidatı"]) {
            const metin = `fesih${once}${isaret}${ac}${terim}${kapa}`;
            let kaynakta: string;
            try {
              kaynakta = zorunlu(metin).ifade;
            } catch (e) {
              expect(e, metin).toBeInstanceOf(GirdiHatasi);
              expect(() => dislananlarsiz(metin), metin).toThrow(GirdiHatasi);
              hatali++;
              continue;
            }
            dislayan++;
            expect(kaynakta, metin).toMatch(/ -"?sendika/u);
            expect(arsivde(metin), metin).not.toMatch(/sendika/u);
            if (ac !== "" && ac !== "*") expect(kaynakta, metin).not.toMatch(/\+aidatı/u); // sarmanın içindeki ikinci sözcük de dışlanır
          }
        }
      }
    }
    expect(dislayan).toBeGreaterThan(100); // sınama boş değil: iki kol da çalıştı
    expect(hatali).toBeGreaterThan(100);
  });

  test("islecsiz (belge adı): başlıkta işleç yoktur; hiçbir yazım hata vermez, sözcük düşürmez", () => {
    const baslik = (metin: string) => aramaIfadesi(metin, { kip: "temizle", islecsiz: true }).ifade;
    expect(baslik("Sentetik Tebliğ (−Seri No: 3 -Ek +Liste)")).toBe("Sentetik Tebliğ Seri No 3 Ek Liste");
    expect(baslik("Sentetik Tebliğ –Ek NOT Liste")).toBe("Sentetik Tebliğ Ek NOT Liste");
    expect(baslik("Sentetik Kanun,-Ek -(1/2/2003 tarihli Liste)")).toBe("Sentetik Kanun Ek 1 2 2003 tarihli Liste");
    expect(baslik("-Sentetik -'Ek' Liste")).toBe("Sentetik Ek Liste");
    for (const m of ['Sentetik Tebliğ -"" Ek', 'Sentetik Tebliğ " -" Ek']) expect(baslik(m), m).toBe("Sentetik Tebliğ Ek"); // sorguda açık hatadır: dışlama boş tırnağa düşer
    expect(baslik("-Sentetik")).toBe("Sentetik"); // «yalnız dışlanan terim» sayılmaz
    expect(() => baslik("(…) — “ - ” +")).toThrow(/harf ya da rakam/u);
  });
});

describe("aramaIfadesi zorunlu: noktalama ve ekler", () => {
  test.each([
    ["6098 sayılı Kanun'un 347. maddesi", "+6098 +sayılı +Kanun +347 +maddesi"], // canlıda hata veren sorgu
    ["m.347", "+347"],
    ["md.4/1-a", "+4 +1"],
    ["T.C.", "+T +C"], // başka terim yok: tek harfler kalır
    ["T.C. Anayasası", "+Anayasası"],
    ["T.C.K. 125", "+TCK +125"], // üç ve daha çok harfli noktalı kısaltma yitmez
    ["X A.Ş.'nin iflası", "+iflası"],
    ["kira, tahliye; (temerrüt)", "+kira +tahliye +temerrüt"],
    ["kira/tahliye", "+kira +tahliye"],
    ["kira_tahliye", "+kira +tahliye"],
    ["100 m² taşınmaz", "+100 +taşınmaz"], // ² harf ya da ondalık rakam değildir
  ])("%s → %s", (metin, ifade) => {
    expect(zorunlu(metin).ifade).toBe(ifade);
  });

  test.each(["'", "’", "‘", "ʼ", "`", "´"])("kesme işareti %s ve eki atılır; kalan kesme işareti kaynağa gitmez", (k) => {
    expect(zorunlu(`TCK${k}nın 125`).ifade).toBe("+TCK +125");
    expect(zorunlu(`${k}haksız fiil${k}`).ifade).toBe("+haksız +fiil");
    expect(zorunlu(`"haksız fiil"${k}in şartları`).ifade).toBe('+"haksız fiil" +şartları');
    expect(zorunlu(`2021/6946${k}nın kira`).ifade).toBe('+"2021 6946" +kira');
  });

  test("sayının önündeki madde kısaltması düşer: karar «344. maddesi» yazar, `+md` onu elerdi", () => {
    for (const m of ["TBK md. 344", "TBK md 344", "TBK md.344", "TBK Md. 344", "TBK MD.344", "TBK mad. 344", "TBK mad 344", "TBK m. 344", "TBK m 344", "TBK m.344", "TBK md344", "TBK m344", "TBK +md.344"]) expect(zorunlu(m).ifade, m).toBe("+TBK +344");
    for (const m of ["TBK 344. md.", "TBK 344. md", "TBK 344 md.", "TBK 344. Md.", "TBK 344. mad.", "TBK 344. m."]) expect(zorunlu(m).ifade, m).toBe("+TBK +344");
    expect(zorunlu("md. 4 ve md. 5").ifade).toBe("+4 +5");
    expect(zorunlu("TBK 344. md. kira").ifade).toBe("+TBK +344 +kira");
    expect(temizle("TBK md. 344").ifade).toBe("TBK 344");
  });

  test.each([
    ["md yardımcısı", "+md +yardımcısı"], // sayıdan önce değil
    ["madde 344", "+madde +344"],
    ["100 m2 taşınmaz", "+100 +m2 +taşınmaz"], // metrekare
    ["M16 tüfek", "+M16 +tüfek"], // silah adı
    ["TBK +md 344", "+TBK +md +344"], // ajan ayrı yazıp zorunlu kıldı
    ['TBK "md. 344"', '+TBK +"md 344"'],
    ["TBK -md.344", '+TBK -"md 344"'],
    ["TBK -md344", "+TBK -md344"],
    ["TBK md. -344", "+TBK +md -344"],
    ["kira -344 md", "+kira -344 +md"], // sayı dışlanıyorsa kısaltma onun parçası sayılmaz
  ])("madde kısaltması artığı değildir: %s → %s", (metin, ifade) => {
    expect(zorunlu(metin).ifade).toBe(ifade);
  });

  test("şapkalı harf kaynağa şapkasız gider (kaynak `kâğıt`ı reddeder); fark sayılır, not düşer", () => {
    expect(zorunlu("kâğıt")).toMatchObject({ ifade: "+kağıt", degisti: true });
    expect(ifadeNotu(zorunlu("kâğıt"), "bedesten")).toBe("sorgu_dili: kaynağa giden ifade: +kağıt");
    expect(zorunlu("hâkim bağımsızlığı -lâyiha").ifade).toBe("+hakim +bağımsızlığı -layiha");
    expect(zorunlu('"rücû hakkı" îfa lêhte rôl').ifade).toBe('+"rücu hakkı" +ifa +lehte +rol');
    expect(zorunlu('"RÜCÛ HAKKI" ÎFA KÂĞIT LÊHTE RÔL').ifade).toBe('+"RÜCU HAKKI" +İFA +KAĞIT +LEHTE +ROL'); // `Î` Türkçede `İ`dir
    expect(zorunlu("ka\u0302ğıt").ifade).toBe("+kağıt"); // ayrışık yazım
    expect(temizle("Hâkimler ve Savcılar Kanunu")).toMatchObject({ ifade: "Hakimler ve Savcılar Kanunu", degisti: true });
    expect(aramaIfadesi("Sentetik İskân Tebliği", { kip: "temizle", islecsiz: true }).ifade).toBe("Sentetik İskan Tebliği");
  });

  test("Türkçe dışı Latin harfi temel harfine iner (kaynak `Nestlé`yi reddeder); Türkçe harfler ve öbür alfabeler kalır", () => {
    expect(zorunlu("Nestlé haksız rekabet")).toMatchObject({ ifade: "+Nestle +haksız +rekabet", degisti: true });
    for (const [metin, ifade] of [
      ["Citroën Škoda Peña", "+Citroen +Skoda +Pena"],
      ["Straße STRAẞE", "+Strasse +STRASSE"],
      ["Møller Øresund", "+Moller +Oresund"],
      ["Ærø æsir", "+AEro +aesir"],
      ["Œuvre cœur", "+OEuvre +coeur"],
      ["Łódź złoty", "+Lodz +zloty"],
      ["Đorđević", "+Dordevic"],
      ["Ångström", "+Angström"], // `ö` Türkçedir
      ["MARTÍNEZ Martínez", "+MARTİNEZ +Martinez"], // işaretli `I`nın küçüğü `i`dir
      ["haksız ﬁil", "+haksız +fiil"], // PDF'ten kopyalanan bitişik harf
      ["çğıiöşü ÇĞIİÖŞÜ", "+çğıiöşü +ÇĞIİÖŞÜ"],
      ["договор έργο", "+договор +έργο"], // kaynak açık hatayla reddeder; başka alfabeye çevrilmiş sözcük aranmaz
    ] as const)
      expect(zorunlu(metin).ifade, metin).toBe(ifade);
  });

  test("işaretli her Latin harfi kaynağın alfabesine iner; büyük ve küçüğü aynı sözcüğü arar", () => {
    let denenen = 0;
    for (let kod = 0xc0; kod <= 0x1eff; kod++) {
      const harf = String.fromCodePoint(kod);
      if (!/^(?=[\p{Lu}\p{Ll}\p{Lt}])\p{Script=Latin}$/u.test(harf) || !/^[A-Za-z]/u.test(harf.normalize("NFKD"))) continue;
      denenen++;
      expect(zorunlu(`k${harf}k`).ifade, harf).toMatch(KAYNAK_ALFABESI);
      expect(trKucuk(zorunlu(`k${harf}k`).ifade), harf).toBe(zorunlu(trKucuk(`k${harf}k`)).ifade);
    }
    expect(denenen).toBeGreaterThan(500);
  });

  test("`hükûmet` yaygın yazımına iner (`hükümet`), `hükumet`e değil; ajanın yazdığı `hükumet` kararlarda ayrı bir kümedir, kalır", () => {
    for (const [metin, ifade] of [
      ["hükûmet konağı", "+hükümet +konağı"],
      ["Hükûmeti'nin HÜKÛMETLERARASI", "+Hükümeti +HÜKÜMETLERARASI"],
      ['"ka\u0302ğıt hu\u0308ku\u0302metimiz"', '+"kağıt hükümetimiz"'], // ayrışık yazım
      ["hükumet HÜKUMETİ", "+hükumet +HÜKUMETİ"],
      ["hükmî mahkûmiyet", "+hükmi +mahkumiyet"], // aile dışında `û` `u`dur
    ] as const)
      expect(zorunlu(metin).ifade, metin).toBe(ifade);
    expect(temizle("Türkiye Cumhuriyeti Hükûmeti ile HÜKUMETİ").ifade).toBe("Türkiye Cumhuriyeti Hükümeti ile HÜKÜMETİ"); // mevzuatta `hükumet` hiçbir şey getirmiyor
  });

  test("dışlanan şapkalı sözcük, kaynağın ayrı aradığı iki yazımla da dışlanır; aranan sözcük tek yazımla gider", () => {
    for (const [metin, ifade] of [
      ["Savunma Bakanlığı -millî", "Savunma Bakanlığı -millî -milli"],
      ['Bakanlığı -"Millî Savunma"', 'Bakanlığı -"Millî Savunma" -"Milli Savunma"'],
      ["Bakanlığı -millî/idarî", "Bakanlığı -millî -milli -idarî -idari"],
      ["Bakanlığı -hükûmet", "Bakanlığı -hükûmet -hükümet"],
      ["Bakanlığı -Nestlé", "Bakanlığı -Nestle"],
      ["Bakanlığı -milli", "Bakanlığı -milli"],
      ["millî Bakanlığı", "milli Bakanlığı"],
    ] as const)
      expect(temizle(metin).ifade, metin).toBe(ifade);
    expect(zorunlu("kira -lâyiha").ifade).toBe("+kira -layiha"); // kararlarda kaynak şapkalı harfi reddeder
    expect(zorunlu("konak -hükûmet").ifade).toBe("+konak -hükumet -hükümet"); // kararlarda iki küme
    expect(zorunlu("konak -hükumet").ifade).toBe("+konak -hükumet");
  });

  test("`re'sen` tek sözcüktür (`resen`); öbür kesmeli sözcüklerde ek atılır", () => {
    for (const [metin, ifade] of [["re'sen araştırma", "+resen +araştırma"], ["re’sen araştırma", "+resen +araştırma"], ["RE'SEN ARAŞTIRMA", "+RESEN +ARAŞTIRMA"], ['"re\'sen araştırma"', '+"resen araştırma"'], ["araştırma -re'sen", "+araştırma -resen"]] as const) expect(zorunlu(metin).ifade, metin).toBe(ifade);
    expect(zorunlu("zamanaşımı def'i").ifade).toBe("+zamanaşımı +def"); // ölçüldü: `+"zamanaşımı def"` = `+"zamanaşımı defi"` = 33.773
    expect(zorunlu("daire'sen").ifade).toBe("+daire"); // «re» sözcüğün sonuysa kural çalışmaz
  });

  test("yıl/sıra numarası tek ifadedir", () => {
    expect(zorunlu("2021/6946")).toMatchObject({ ifade: '+"2021 6946"' });
    expect(zorunlu("2021/6946 E., 2025/8666 K.")).toMatchObject({ ifade: '+"2021 6946" +"2025 8666"' });
    expect(zorunlu("E.2021/6946").ifade).toBe('+"2021 6946"');
    expect(zorunlu("+2021/6946").ifade).toBe('+"2021 6946"');
    // yıl olmayan çift (kanun/madde) bitişik geçmeyebilir: ayrı terimler
    expect(zorunlu("6098/347").ifade).toBe("+6098 +347");
    expect(zorunlu("10/05/2021").ifade).toBe("+10 +05 +2021");
    expect(zorunlu("2021/05/10").ifade).toBe("+2021 +05 +10");
  });

  test("tireyle bağlı tek harf sözcüğün parçasıdır: «e-ticaret» «ticaret»e genişlemez", () => {
    expect(zorunlu("e-ticaret")).toMatchObject({ ifade: '+"e ticaret"' });
    expect(zorunlu("e-imza geçerliliği").ifade).toBe('+"e imza" +geçerliliği');
    expect(temizle("e-ticaret Yönetmeliği").ifade).toBe("e ticaret Yönetmeliği"); // tırnak, «Elektronik Ticaret» yazan başlıkları elerdi
    expect(temizle('-e-ticaret "e-imza" kanun').ifade).toBe('-"e ticaret" "e imza" kanun'); // işaretli ya da ajanın tırnakladığı öbek bölünmez
  });

  test("tek harften sonraki uzun parça ek değil adın kendisidir; kısa olan ektir", () => {
    for (const ad of ["L'Oréal markası", "L’ORÉAL markası", "l'oréal markası"]) expect(zorunlu(ad).ifade.toLowerCase(), ad).toBe("+oreal +markası");
    expect(zorunlu('"L\'Oréal Paris"').ifade).toBe('+"L Oreal Paris"');
    for (const ek of ["A'nın tahliyesi", "B'den tahliyesi"]) expect(zorunlu(ek).ifade, ek).toBe("+tahliyesi"); // adsızlaştırılmış taraf harfi
    expect(zorunlu("TCK'lerindeki hüküm").ifade).toBe("+TCK +hüküm");
  });

  test("tırnak içi: noktalama ve ek atılır; durak sözcük, tek harf ve sıra korunur", () => {
    expect(zorunlu("\"Kanun'un 347. maddesi\"").ifade).toBe('+"Kanun 347 maddesi"');
    expect(zorunlu('"kira ve tahliye"').ifade).toBe('+"kira ve tahliye"');
    expect(zorunlu('"m. 347"').ifade).toBe('+"m 347"');
    expect(zorunlu('"2021/6946 E."').ifade).toBe('+"2021 6946 E"');
    expect(zorunlu('"kira -tahliye"').ifade).toBe('+"kira tahliye"'); // tırnak içinde işleç yok
    expect(zorunlu('"" kira "..."').ifade).toBe("+kira"); // boş ifade düşer
  });

  test("kıvrık ve açılı tırnak tam ifadedir; kapanmayan tırnak düz metindir", () => {
    for (const metin of ["“itirazın iptali”", "„itirazın iptali‟", "«itirazın iptali»", "＂itirazın iptali＂"]) expect(zorunlu(metin).ifade, metin).toBe('+"itirazın iptali"');
    expect(zorunlu('"itirazın iptali').ifade).toBe("+itirazın +iptali");
    expect(zorunlu('"işe iade" "geçerli neden').ifade).toBe('+"işe iade" +geçerli +neden');
  });

  test("işaretsiz durak sözcük başka terim varken düşer; işaretlisi ve yalnız kalanı kalır", () => {
    expect(zorunlu("kira ve tahliye")).toMatchObject({ ifade: "+kira +tahliye" });
    expect(zorunlu("KİRA İLE TAHLİYE İÇİN").ifade).toBe("+KİRA +TAHLİYE");
    expect(zorunlu("kira +ve tahliye").ifade).toBe("+kira +ve +tahliye");
    expect(zorunlu("ve ile")).toMatchObject({ ifade: "+ve +ile" });
    expect(zorunlu("ve -tahliye").ifade).toBe("+ve -tahliye"); // yalnız dışlama kalmasın
  });

  test("tek harf işaretliyse ve tek başına yazıldıysa korunur; noktalama artığıysa düşer", () => {
    expect(zorunlu("+k kira").ifade).toBe("+k +kira");
    expect(zorunlu("+m.347").ifade).toBe("+347");
  });

  test("emoji ve denetim karakteri sözcük ayırır; görünmez karakter ve ayrışık nokta sözcüğü bölmez", () => {
    expect(zorunlu("kira😀tahliye").ifade).toBe("+kira +tahliye");
    expect(zorunlu("kira\u0000tahliye\u0007").ifade).toBe("+kira +tahliye");
    expect(zorunlu("\ud800kira").ifade).toBe("+kira"); // yetim vekil
    expect(zorunlu("itira\u00adzın\u200b iptali\ufeff").ifade).toBe("+itirazın +iptali"); // yumuşak tire, sıfır genişlikli boşluk, BOM
    expect(zorunlu("i\u0307tirazın iptali").ifade).toBe("+itirazın +iptali"); // başka dillerin `İ` küçültmesi
    expect(zorunlu("is\u0327e iade").ifade).toBe("+işe +iade"); // ayrışık yazım NFC olur
  });

  test("harf ya da rakam yoksa GirdiHatasi; ileti alanın adını taşır", () => {
    for (const metin of ["😀", "+", "-", "--", "+-", '""', '"…"', "...", "\u0000", "'"]) {
      expect(() => zorunlu(metin), JSON.stringify(metin)).toThrow(new GirdiHatasi(["metin: harf ya da rakam içermeli"]));
      expect(() => temizle(metin), JSON.stringify(metin)).toThrow(new GirdiHatasi(["ifade: harf ya da rakam içermeli"]));
    }
  });

  test("çıktı her girdide kaynağın alfabesindedir; şapkalı harf yalnız mevzuatta, yalnız dışlanan terimde kalır", () => {
    const parcalar = ["kira", "hâkim", "re'sen", "md.", "Kanun'un", "“işe iade”", '"', "-", "+", "2021/6946", "m.347", "😀", "(", ")", "e-ticaret", "T.C.K.", "ve", "ʼ", "\u0301", ",", "/", "«", "10%", "Nestlé", "Straße"];
    for (const a of parcalar) {
      for (const b of parcalar) {
        for (const ara of ["", " "]) {
          for (const kip of ["zorunlu", "temizle"] as const) {
            const metin = `dava ${a}${ara}${b}`;
            const { ifade } = aramaIfadesi(metin, { kip });
            const sapkasiz = kip === "temizle" ? ifade.replace(/-(?:"[^"]*"|\S+)/gu, (t) => t.replace(/â/gu, "a")) : ifade;
            expect(sapkasiz, `${kip}: ${metin}`).toMatch(KAYNAK_ALFABESI);
          }
        }
      }
    }
  });
});

describe("aramaIfadesi: degisti (nota düşecek fark)", () => {
  test.each(["kira", "+kira", "+kira +tahliye", '"itirazın iptali"', "kira -tahliye", "  kira  "])("%s: anlam değişmedi", (metin) => {
    expect(zorunlu(metin).degisti).toBe(false);
  });
  test.each(["kira tahliye", "+kira tahliye", "Kanun'un", "kira ve tahliye", "2021/6946", "e-ticaret"])("%s: ifade değişti", (metin) => {
    expect(zorunlu(metin).degisti).toBe(true);
  });
  test("kabul betiğinin (tools/kabul/kabul.py) sorguları aynı kalır: K2/K5 sözcükleri yalnız `+` alır, K7 nonce'ı günlükte aranabilir", () => {
    const betik = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../tools/kabul/kabul.py"), "utf-8");
    const k5 = [.../^K5_KELIMELER = \(([^)]+)\)/mu.exec(betik)![1]!.matchAll(/"([^"]+)"/gu)].map((m) => m[1]!);
    expect(k5).toHaveLength(20);
    for (const sozcuk of [...k5, "zq0123456789abcdef"]) expect(zorunlu(sozcuk)).toMatchObject({ ifade: `+${sozcuk}`, degisti: false });
  });
  test("temizle: yalnız temizlik fark sayılır", () => {
    expect(temizle("Türk Borçlar Kanunu").degisti).toBe(false);
    expect(temizle("Türk Borçlar Kanunu'nun").degisti).toBe(true);
  });
});

describe("aramaIfadesi zorunlu: azami", () => {
  const kn = (s: string): number => [...s].length;

  test("sınırı aşan ifadede sondan terim düşer ve sayısı döner", () => {
    const sozcukler = Array.from({ length: 50 }, (_, i) => `ab${String(i).padStart(2, "0")}`); // 50 × 4 + 49 boşluk = 249 kod noktası; `+`larla 299
    const metin = sozcukler.join(" ");
    expect(kn(metin)).toBe(249);
    expect(zorunlu(metin)).toMatchObject({ dusen: 0 });
    const r = zorunlu(metin, 250);
    expect(kn(r.ifade)).toBeLessThanOrEqual(250);
    expect(r.ifade).toBe(sozcukler.slice(0, 41).map((s) => `+${s}`).join(" ")); // 41 × 5 + 40 = 245; 42 terim 251 olurdu
    expect(r).toMatchObject({ dusen: 9, degisti: true });
  });

  test("tek terim sınırdaysa `+` konmaz (tek terimde anlamı aynıdır)", () => {
    const uzun = "ş".repeat(250);
    expect(zorunlu(uzun, 250)).toEqual({ ifade: uzun, degisti: false, dusen: 0 });
    const ifade = `"${"ş".repeat(120)} ${"ı".repeat(127)}"`;
    expect(kn(ifade)).toBe(250);
    expect(zorunlu(ifade, 250)).toEqual({ ifade, degisti: false, dusen: 0 });
  });

  test("aranan son terim düşmez: yalnız dışlama kalmaz", () => {
    const metin = `-${"a".repeat(121)} -${"b".repeat(121)} kira`;
    expect(kn(metin)).toBe(250); // `+kira` ile 251
    expect(zorunlu(metin, 250)).toMatchObject({ ifade: `-${"a".repeat(121)} +kira`, dusen: 1 });
  });

  test("sınır kod noktasıyla sayılır (BMP dışı harf bir karakterdir)", () => {
    const harf = "𝐚"; // U+1D41A, iki UTF-16 birimi
    expect(zorunlu(`${harf.repeat(120)} ${harf.repeat(127)}`, 250)).toMatchObject({ dusen: 0 }); // 1 + 120 + 1 + 1 + 127 = 250
    expect(zorunlu(`${harf.repeat(120)} ${harf.repeat(128)}`, 250)).toMatchObject({ ifade: `+${harf.repeat(120)}`, dusen: 1 });
  });
});

describe("ifadeNotu", () => {
  test("ifade değiştiyse kaynağa gideni aynen yazar; değişmediyse not yok", () => {
    expect(ifadeNotu(zorunlu("kira tahliye"), "bedesten")).toBe("sorgu_dili: kaynağa giden ifade: +kira +tahliye");
    expect(ifadeNotu(zorunlu("kira"), "bedesten")).toBeNull();
    expect(ifadeNotu(temizle("Türk Borçlar Kanunu'nun"), "bedesten")).toBe("sorgu_dili: kaynağa giden ifade: Türk Borçlar Kanunu");
  });
  test("terim düştüyse sayısını ve kaynağı söyler", () => {
    const r = zorunlu(`${"a".repeat(200)} ${"b".repeat(49)}`, 250);
    expect(ifadeNotu(r, "aym")).toBe(`sorgu_dili: aym karakter sınırı: sondan 1 terim gönderilmedi; kaynağa giden ifade: +${"a".repeat(200)}`);
  });
});

describe("hukumetNotu", () => {
  const not = (giden: string, oburu: string) => `yazim: kaynak «${giden}» ile «${oburu}» yazımını ayrı arar; aradığınız çıkmadıysa öbür yazımla da arayın`;

  test("aranan terimde `hükümet` ailesi varsa öbür yazımı söyler: kararlarda `hükumet`, mevzuatta `hükûmet`", () => {
    expect(hukumetNotu(zorunlu("hükûmet konağı").ifade, "u")).toBe(not("hükümet", "hükumet"));
    expect(hukumetNotu(zorunlu('"konak HÜKUMETİN" hükümet').ifade, "u")).toBe(not("HÜKUMETİN", "HÜKÜMETİN")); // ilk geçen
    expect(hukumetNotu("Türkiye Cumhuriyeti Hükümeti", "û")).toBe(not("Hükümeti", "Hükûmeti"));
    expect(hukumetNotu("Türkiye Cumhuriyeti Hükûmeti", "û")).toBe(not("Hükûmeti", "Hükümeti"));
  });

  test("yalnız dışlanan terimde geçiyorsa ya da aile yoksa not yok", () => {
    for (const metin of ["konak -hükûmet", 'konak -"hükümet konağı"', "hükmî şahıs", "hüküm"]) expect(hukumetNotu(zorunlu(metin).ifade, "u"), metin).toBeNull();
  });
});

// Kaynak büyük `I`yı hep `ı` okur (canlı ölçüm, 23 Aralık 2026: `KISMI DAVA` ilk sayfasında sözü taşıyan 3/20; arşiv 8/8). VEYA grubu olmadığından sözcük başına tek okunuş gider.
describe("aramaIfadesi zorunlu: tümü büyük harfli, `İ` geçmeyen sorguda `i` okunacak `I` `İ` yazılır", () => {
  /** `i`yi de `ı`yı da `I` yapan büyütme: Türkçe olmayan klavyenin ya da programın yazdığı. */
  const iSiz = (s: string): string => trBuyuk(s).replace(/İ/gu, "I");

  test.each([
    ["ITIRAZIN IPTALI", "+İTİRAZIN +İPTALİ"],
    ["KIRACININ TAHLIYESI", "+KİRACININ +TAHLİYESİ"], // aynı sözcükte iki harf de var
    ['"ITIRAZIN IPTALI" -SIGORTA', '+"İTİRAZIN İPTALİ" -SİGORTA'], // tırnak içi ve dışlanan da
    ["KIRA IÇIN TAHLIYE", "+KİRA +TAHLİYE"], // `IÇIN` durak sözcük olarak tanınır, düşer; zorunlu kalsaydı 0 sonuç
    ["DOSYADAKI MAHKUMIYET KABILIYETI", "+DOSYADAKİ +MAHKUMİYET +KABİLİYETİ"],
    ["SINIR DIŞI", "+SINIR +DIŞI"],
    ["TARIM ARAZISI", "+TARIM +ARAZİSİ"], // `tarih` ailesine karışmaz
    ["ILO SÖZLEŞMESI", "+ILO +SÖZLEŞMESİ"], // kaynak metnindeki «ILO»yu da `ı` okuyarak dizinler
    ["III. HUKUK DAIRESI", "+III +HUKUK +DAİRESİ"],
    ["BITIŞIK SITEDEKI IŞ KAZASI", "+BİTİŞİK +SİTEDEKİ +İŞ +KAZASI"],
  ])("%s → %s", (metin, ifade) => {
    expect(zorunlu(metin).ifade).toBe(ifade);
  });

  test("sık hukuk terimleri `İ`siz büyük yazılınca küçük yazılmışıyla aynı sözcükler aranır", () => {
    const terimler =
      "menfi tespit|istirdat|kira bedelinin tespiti|ecrimisil|muris muvazaası|tapu iptali ve tescil|elatmanın önlenmesi|ortaklığın giderilmesi|kat karşılığı inşaat|gizli ayıp|kıdem tazminatı|ihbar tazminatı|yıllık izin|işe iade|iş kazası|hizmet tespiti|velayet|katkı payı|ziynet eşyası|nişanın bozulması|vesayet|vasi tayini|vasiyetnamenin iptali|mirasın hükmen reddi|mirasçılık belgesi|hırsızlık|dolandırıcılık|cinsel istismar|uyuşturucu ticareti|resmi belgede sahtecilik|irtikap|haksız tahrik|iştirak|zamanaşımı|hak düşürücü süre|kesin hüküm|bilirkişi raporu|ıslah|istinaf|yargılamanın yenilenmesi|icra inkar tazminatı|itirazın kaldırılması|kambiyo senetleri|iflas|sıra cetveli|ihalenin feshi|depozitosu|basiretli tacir|haczedilmezlik şikayeti|anonim şirket|limited şirket|marka hakkı|sigorta|trafik kazası|manevi tazminat|maddi tazminat|aydınlatılmış onam|idari işlemin iptali|imar planı|yapı ruhsatı|disiplin cezası|vergi ziyaı|gümrük vergisi|ikamet izni|ifade özgürlüğü|adil yargılanma hakkı|kişisel verilerin korunması|özel hayatın gizliliği|bilgi edinme|gaiplik|nüfus kaydının düzeltilmesi|site yönetimi|kredi kartı|tüketici hakem heyeti|sınai mülkiyet|fikri haklar|ticari sır|siber suç|bilişim sistemi|tarih|hakim|kamu ihalesi|asliye ticaret mahkemesi|tarafların kabulü|mobbing|aihm";
    for (const t of terimler.split("|")) expect(trKucuk(zorunlu(iSiz(t)).ifade), t).toBe(zorunlu(t).ifade);
  });

  test("küçük harf ya da `İ` geçen sorguda yazan harfleri ayırıyordur: dokunulmaz; mevzuat adında (`temizle`) da", () => {
    for (const metin of ["KISMI dava", "KISMI İFLAS", "Kısmı dava", "Sınır DIŞI"]) expect(zorunlu(metin).ifade, metin).toBe(metin.split(" ").map((s) => `+${s}`).join(" "));
    expect(temizle("KIRA KANUNU").ifade).toBe("KIRA KANUNU");
  });

  // Yerel kararlarda (6,9 milyon geçiş) geçişlerinin çoğu `ı` olan biçimler: kaynak bunları zaten doğru okur, düzeltme bozmamalı.
  test("tabanda doğru okunan sözcük bozulmaz", () => {
    const dogrular =
      "ısı yalıtımı|köpek ısırması|ısıl işlem|ırza geçme|ırzına geçmek|ıssız yer|ılıca suyu|ılımlı|ızgara|ızrar|ıttıla tarihi|ıskat|ıstırap|ısmarlama|çıraklık sözleşmesi|çırak|çıta|çırılçıplak|çınlama|rıhtım|kıta sahanlığı|kıtalar|kıt|kırarak girme|kıratlı altın|kıraç|mısır|mıntıka|mıcır|mıknatıs|tıpkı|tıkanıklık|zırhlı|zıt|zımmında|nısıf|fırtına|fıtık|fırça|pırlanta|sıtma|şık|ayakkabılarının|bayıltıcı|acılar|askı|hızda|gazın|arazın|yüzyıl|halıcılık|tapu kaydı iptali|kaydı silinen|adı soyadı|adı geçen|kastı aşan adam öldürme|kastı bulunmayan|hüküm kısmı şöyle|cevabı beklenen|aslı gibidir|malı teslim|hayatı boyunca|halı yıkama|haklı mı";
    for (const t of dogrular.split("|")) expect(trKucuk(zorunlu(iSiz(t)).ifade), t).toBe(zorunlu(t).ifade);
  });

  test("iki okunuşu da sözcük olan ancak ardındaki sözcük `i`li kalıbı gösteriyorsa `i` okunur; öbür yerde kaynağın okuduğu `ı` kalır", () => {
    const ciftler = "KISMI DAVA=KISMİ DAVA|HÜKÜM KISMI=HÜKÜM KISMI|KISMI=KISMI|KISMI DAVALI=KISMI DAVALI|KISMI KABUL=KISMİ KABUL|KAYDI SERMAYE=KAYDİ SERMAYE|KASTI SUÇLAR=KASTİ SUÇLAR|ADI YAZILI ŞEKIL=ADİ YAZILI ŞEKİL|ADI KEFALET=ADİ KEFALET|CEVABI YAZI=CEVABI YAZI|VICDANI KANAAT=VİCDANİ KANAAT|MALI MÜŞAVIR=MALİ MÜŞAVİR|ASLI KUSUR=ASLİ KUSUR|ADI ORTAKLIK=ADİ ORTAKLIK|FIRMANIN ADI=FİRMANIN ADI|MALI SORUMLULUK=MALİ SORUMLULUK|EŞININ MALI=EŞİNİN MALI|ADLI YARDIM=ADLİ YARDIM|AYNI HAK=AYNİ HAK|AYNI TARAFLAR=AYNI TARAFLAR|DIŞ TICARET=DIŞ TİCARET|DIŞ HEKIMI=DİŞ HEKİMİ|HALI SAHA=HALI SAHA|MÜCBIR SEBEP HALI=MÜCBİR SEBEP HALİ|KATI TEMINAT=KATİ TEMİNAT|KATI ATIK=KATI ATIK|TIP FAKÜLTESI=TIP FAKÜLTESİ|TIP SÖZLEŞME=TİP SÖZLEŞME|DAVACI ASIL=DAVACI ASIL|ASIL ALACAK=ASIL ALACAK|HÜKÜM KISMI VE GEREKÇE=HÜKÜM KISMI GEREKÇE|IHTIYATI TEDBIR=İHTİYATİ TEDBİR|KÂĞIT=KAĞIT|MALÎ HÂKIM=MALİ HAKİM";
    for (const [metin, giden] of ciftler.split("|").map((c) => c.split("=") as [string, string])) expect(zorunlu(metin).ifade.replaceAll("+", ""), metin).toBe(giden);
  });

  test("soru eki öndeki sözcüğün ünlüsüne uyar (durak sözcüktür, yalnız tam ifadede kalır)", () => {
    for (const [metin, tam] of [["FESIH GEÇERLI MI", '+"FESİH GEÇERLİ Mİ"'], ["FESIH HAKLI MI", '+"FESİH HAKLI MI"']] as const) expect(konuIfadeleri(metin)?.tam, metin).toBe(tam);
  });
});

// Canlı ölçüm (23 Aralık 2026): `+kira +tespit +davası` 54.577 karar, ilk dördünde konu hiç geçmiyor (kaynak tarihe göre sıralar); `"kira tespit davası"` 2.137 karar, ilk üçünün üçünde geçiyor.
describe("konuIfadeleri: işleçsiz, tırnaksız 2–5 sözcüklü konunun tam ifadesi ve ilk ikilisi tırnaklı ifadesi", () => {
  test.each([
    ["kira tespit davası", '+"kira tespit davası"', '+"kira tespit" +davası'],
    ["kısmi dava", '+"kısmi dava"', "+kısmi +dava"], // iki sözcükte ikili, tam ifadenin kendisidir
    ["kat malikleri kurulu kararının iptali", '+"kat malikleri kurulu kararının iptali"', '+"kat malikleri" +kurulu +kararının +iptali'],
    ["hak ve nesafet kuralları", '+"hak ve nesafet kuralları"', "+hak +nesafet +kuralları"], // durak sözcük tam ifadede kalır; ikiliyi bozar
    ["  hâkimin   reddi istemi? ", '+"hakimin reddi istemi"', '+"hakimin reddi" +istemi'],
    ["KIRA TESPIT DAVASI", '+"KİRA TESPİT DAVASI"', '+"KİRA TESPİT" +DAVASI'],
    ["İş Kanunu'nun uygulanması", '+"İş Kanunu uygulanması"', '+"İş Kanunu" +uygulanması'],
  ])("%s", (metin, tam, ikili) => {
    expect(konuIfadeleri(metin)).toEqual({ tam, ikili });
  });

  test("tek sözcük, altı sözcük, tırnak, işleç, rakam, atıf ve noktalama konu değildir", () => {
    const olmayan = ["kira", "bu dava", "kira tespit davasında bilirkişi raporu alınması", '"kira tespiti" davası', "+kira +tespit", "kira tespiti -tahliye", "kira - tahliye", "TBK m. 344", "TBK 344", "6098 sayılı Kanun", "kira 2021/6946", "9. Hukuk Dairesi", "kira, tahliye", "kira/tahliye", "e-ticaret sözleşmesi", "kira (tahliye)", ""];
    for (const metin of olmayan) expect(konuIfadeleri(metin), metin).toBeNull();
  });

  test("tam ifade kaynağın sınırına sığmıyorsa konu sayılmaz; yalnız ikili sığmıyorsa bütün sözcükler kalır", () => {
    const uzun = `${"a".repeat(80)} ${"b".repeat(80)} ${"c".repeat(80)}`; // tam ifade `+`sız 244, `+a +b +c` 245, ikili 246 karakter
    expect(konuIfadeleri(uzun, 243)).toBeNull();
    expect(konuIfadeleri(uzun, 245)!.ikili).toBe(zorunlu(uzun, 245).ifade);
    expect(konuIfadeleri(uzun, 246)!.ikili).toMatch(/^\+"a+ b+" \+c+$/u);
  });
});

describe("okunusNotu", () => {
  const not = (metin: string) => okunusNotu(metin, zorunlu(metin).ifade);

  test("iki okunuşu da sözcük olanın hangisiyle gittiğini ve aranmayanı söyler", () => {
    expect(not("KISMI DAVA")).toBe("yazim: kaynağa giden okunuş: «KISMI» → «kısmi» («kısmı» aranmadı); öbürünü arıyorsanız küçük harfle yazın");
    expect(not("SINIR DIŞI")).toBe("yazim: kaynağa giden okunuş: «SINIR» → «sınır» («sinir» aranmadı); öbürünü arıyorsanız küçük harfle yazın"); // ifade değişmedi ama seçim yapıldı
    expect(not('"ADI ORTAKLIK" MALI HAKLAR ADI ORTAKLIK')).toBe("yazim: kaynağa giden okunuş: «ADI» → «adi» («adı» aranmadı), «MALI» → «mali» («malı» aranmadı); öbürünü arıyorsanız küçük harfle yazın");
  });

  test("tek okunuşlu, dışlanan, küçük harfli ya da `İ` geçen sorguda not yok", () => {
    for (const metin of ["ITIRAZIN IPTALI", "KIRA -MALI", "kısmı dava", "KISMI İFLAS", "Adı ortaklık", "KISMI DAVA HÜKÜM KISMI"]) expect(not(metin), metin).toBeNull();
  });
});

describe("aramaIfadesi temizle (mevzuat adı)", () => {
  test.each([
    ["Türk Borçlar Kanunu", "Türk Borçlar Kanunu"],
    ["Milletlerarası Özel Hukuk ve Usul Hukuku Hakkında Kanun", "Milletlerarası Özel Hukuk ve Usul Hukuku Hakkında Kanun"], // durak sözcük adın parçasıdır, kalır
    ["6098 sayılı Türk Borçlar Kanunu'nun", "6098 sayılı Türk Borçlar Kanunu"],
    ["Kişisel Verilerin Korunması Kanunu (KVKK)", "Kişisel Verilerin Korunması Kanunu KVKK"],
    ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 509)", "Vergi Usul Kanunu Genel Tebliği Sıra No 509"],
    ["2006/10218 sayılı Karar", '"2006 10218" sayılı Karar'],
    ["“Türk Borçlar” Kanunu", '"Türk Borçlar" Kanunu'],
    ["+borçlar -ticaret", "+borçlar -ticaret"], // ajanın işareti korunur, yenisi EKLENMEZ
  ])("%s → %s", (metin, ifade) => {
    expect(temizle(metin)).toMatchObject({ ifade, dusen: 0 });
  });
});

describe("dislananlarsiz: arşive giden metin", () => {
  /** Komşu sözcüklerin ifadesi (`kok:"kira tahli"`) çıkarılmış arşiv sorgusu: o ifade yalnız düz yazılmış, araya işaret ya da dışlanan sözcük girmemiş sorguda vardır. */
  const bitisiksiz = (metin: string): string => ftsSorgusu(metin).ifade!.split(" OR ").filter((t) => !/^kok:"[^"]* /u.test(t)).join(" OR ");

  test("ftsSorgusu + - işaretlerini bilmez, tırnağı bilir: özgün metinle dışlanan sözcük ARANIRDI", () => {
    expect(ftsSorgusu("+kira -tahliye").ifade).toBe(bitisiksiz("kira tahliye"));
    expect(ftsSorgusu('+kira +"işe iade"').ifade).toBe(ftsSorgusu('kira "işe iade"').ifade);
  });

  test("dışlanan terim arşivde aranmaz", () => {
    const kira = ftsSorgusu("kira").ifade;
    expect(ftsSorgusu(dislananlarsiz("+kira -tahliye")).ifade).toBe(kira);
    expect(ftsSorgusu(dislananlarsiz('kira -"işe iade" fesih')).ifade).toBe(bitisiksiz("kira fesih")); // ajan ikisini yan yana yazmadı
    expect(ftsSorgusu(dislananlarsiz("kira −TCK'nın")).ifade).toBe(kira); // eki de gider
    expect(ftsSorgusu(dislananlarsiz('kira -"işe iade"\'nin')).ifade).toBe(kira);
    expect(ftsSorgusu(dislananlarsiz("kira -md.4/1-a")).ifade).toBe(kira);
  });

  test("dışlama yoksa metin AYNEN döner (arşiv `m.347`, `6098 sayılı` gibi biçimlere dayanır)", () => {
    for (const metin of ["6098 sayılı Kanun'un 347. maddesi", '+kira +"işe iade"', "kira - tahliye", "alt-kira", "  m.347  ", "hâkim re'sen md. 344"]) expect(dislananlarsiz(metin)).toBe(metin);
  });

  test("kaynağa özgü yazım (şapka, `resen`, `md`) arşive giden metne uygulanmaz: arşiv kendi katlar", () => {
    expect(dislananlarsiz("hâkim re'sen md. 344 -kâğıt").trim()).toBe("hâkim re'sen md. 344");
    expect(ftsSorgusu(dislananlarsiz("hâkim -re'sen")).ifade).toBe(ftsSorgusu("hâkim").ifade);
  });

  test("dışlama varken kalan metnin biçimi korunur", () => {
    expect(dislananlarsiz("6098 sayılı Kanun'un 347. maddesi -tahliye").trim()).toBe("6098 sayılı Kanun'un 347. maddesi");
  });

  test("yeniden okununca kalan terimleri verir: işaret artığı yeni bir dışlama doğurmaz (AYM ifadesi bu metinden üretilir)", () => {
    const arananlar = (ifade: string): string => (ifade.match(/[+-](?:"[^"]*"|\S+)/gu) ?? []).filter((t) => t.startsWith("+")).join(" ");
    let denenen = 0;
    for (const once of ["fesih", '"haksız fesih"', "(fesih)", '("haksız fesih")', "-(grev) fesih", 'fesih -"grev"']) {
      for (const isaret of [" -", "-", " (-", ", -", " --", " -+"]) {
        for (const [ac, kapa] of [["", ""], ["(", ")"], ["[", "]"], ["{", "}"], ["(  ", " )"], ["( ( ", " ) )"], ['"', '"'], ["'", "'"], ['("', '")'], ['( "', '" )']] as const) {
          for (const sonra of [" kira", "kira", ", kira", ' "kira bedeli"', '"kira bedeli"', " -tahliye/temerrüt, kira", "-(tahliye) kira"]) {
            const metin = `${once}${isaret}${ac}sendika${kapa}${sonra}`;
            let ifade: string;
            try {
              ifade = zorunlu(metin).ifade;
            } catch {
              continue; // okunamayan dışlama: arşive ve AYM'ye de gitmez (yukarıda sınanır)
            }
            denenen++;
            expect(zorunlu(dislananlarsiz(metin)).ifade, metin).toBe(arananlar(ifade));
          }
        }
      }
    }
    expect(denenen).toBeGreaterThan(1000);
  });
});

// --- mevzuat adı araması (`mevzuatAdi`; docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md) -----------------------------------------

describe("adYazimi: ad olduğu gibi gider, yalnız kesme eki ve noktalama çıkar", () => {
  test.each([
    ["Hâkimler ve Savcılar Kanunu'nun", "Hâkimler ve Savcılar Kanunu"], // alan sözcükleri yan yana arar: bağlaç düşmez; şapka ayrı harf: ajanın yazdığı kalır
    ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)", "Vergi Usul Kanunu Genel Tebliği Sıra No 538"],
    ["  Mutabakat Sistemleri, Ödeme Hizmetleri  ", "Mutabakat Sistemleri Ödeme Hizmetleri"],
    ["E-Ticaret Kanunu", "E Ticaret Kanunu"], // tek harf de adın sözcüğüdür
    ["Ha\u0302kimler Kanunu", "Hâkimler Kanunu"],
    ["İş Kanunu’nun", "İş Kanunu"],
    ["Türkiye Cumhuriyeti Hükûmeti ile HÜKUMETİ'nin", "Türkiye Cumhuriyeti Hükûmeti ile HÜKÜMETİ"], // `hükumet` yazımı hiçbir adda yok
    ["(...)", ""],
  ])("%s → %s", (metin, ad) => {
    expect(adYazimi(metin)).toBe(ad);
  });
});

describe("islecleri: ifadede işaret ve tırnak", () => {
  test("`+`, `-` ve tırnak `aramaIfadesi`nin okuduğu gibi okunur", () => {
    for (const metin of ["İskan Kanunu -yönetmelik", "+iş +kanunu"]) expect(islecleri(metin), metin).toEqual({ isaret: true, tirnaktan: null });
    for (const metin of ["İş Kanunu", "E-Ticaret Kanunu", "kira - tahliye", "657 sayılı Kanunun 4/1-a maddesi", 'İş Kanunu"', "İş Kanunu'nun"]) expect(islecleri(metin), metin).toEqual({ isaret: false, tirnaktan: null });
  });

  test("son tırnaklı terim, ardındaki sözcüklerle döner", () => {
    expect(islecleri("“İş Kanunu” deniz")).toEqual({ isaret: false, tirnaktan: ["İş", "Kanunu", "deniz"] });
    expect(islecleri('"deniz iş" kanunu -"yönetmelik eki" kira')).toEqual({ isaret: true, tirnaktan: ["yönetmelik", "eki", "kira"] });
  });
});
