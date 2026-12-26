// Dönen maddenin dipnotları. Metinler kaynağın gerçek biçimindedir (HMK m.326, 5651 m.8 ve m.9 düğümleri), kısaltılmıştır.
import { describe, expect, test } from "vitest";
import { dipnotBlogu, dipnotlariBul, dipnotluMetin } from "../src/araclar/dipnot";

const AYM_39 = "Anayasa Mahkemesinin 30/11/2023 Tarihli ve E: 2023/101, K: 2023/207 Sayılı Kararı ile bu fıkra “kamulaştırmasız el atma sebebine dayalı tazminat davaları” yönünden iptal edilmiştir.";
const AYM_40 = "Anayasa Mahkemesinin 25/12/2024 tarihli ve E: 2024/29, K: 2024/226 sayılı Kararı ile bu fıkra “manevi tazminat davaları” yönünden iptal edilmiştir.";
const M326 = "MADDE 326- (1) Yargılama giderleri aleyhine hüküm verilen taraftan alınır.\n(2) Mahkeme, giderleri tarafların haklılık oranına göre paylaştırır.[39][40]\n(3) Müteselsil sorumluluğa da karar verebilir.";
const kanun = (...tanimlar: string[]): string => ["MADDE 1- (1) Amaç.[1]", M326, "MADDE 452- (1) Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "Değiştiren Kanunun Numarası", "7589", "(20/10/2026)", ...tanimlar].join("\n");
const HMK = kanun("[1] 1 inci fıkra değiştirilmiştir.", `[39] ${AYM_39}`, `[40] ${AYM_40}`);

describe("dipnotlariBul", () => {
  test("tanımlar kanunun sonundaki bloktan, imin maddedeki sırasıyla", () => {
    expect(dipnotlariBul(M326, HMK)).toEqual({
      dipnotlar: [
        { no: 39, metin: AYM_39, aymIptali: true },
        { no: 40, metin: AYM_40, aymIptali: true },
      ],
      bulunamayan: [],
    });
    expect(dipnotlariBul("(2) önce [40], sonra [1].", HMK).dipnotlar.map((d) => d.no)).toEqual([40, 1]);
  });

  test("im yoksa iki liste de boş; aynı im iki kez geçerse tanım bir kez", () => {
    expect(dipnotlariBul("MADDE 2- (1) Kapsam.", HMK)).toEqual({ dipnotlar: [], bulunamayan: [] });
    expect(dipnotlariBul("a[1] b[1] c[7] d[7]", HMK)).toEqual({ dipnotlar: [{ no: 1, metin: "1 inci fıkra değiştirilmiştir.", aymIptali: false }], bulunamayan: [7] });
  });

  test("tanımı olmayan im yalnız bulunamayandır: yakın numaraya eşlenmez, dipnot olmayan ayraç im sayılmaz", () => {
    expect(dipnotlariBul("a[38] b[41] c[4] d[139]", HMK)).toEqual({ dipnotlar: [], bulunamayan: [38, 41, 4, 139] });
    expect(dipnotlariBul("a[0] b[007] c[2019] d[39 e40] f[x] g[ 1 ]", HMK)).toEqual({ dipnotlar: [], bulunamayan: [] });
  });

  test("tanımsız kaynak (yerel tohum: imler duruyor, tanımlar yok)", () => {
    expect(dipnotlariBul(M326, `MADDE 1- (1) Amaç.[1]\n${M326}`)).toEqual({ dipnotlar: [], bulunamayan: [39, 40] });
    expect(dipnotlariBul(M326, "")).toEqual({ dipnotlar: [], bulunamayan: [39, 40] });
  });

  test("düğüm kuyruğu 1'den başlamaz, numara atlar; tanımı düğümde olmayan im bulunamayandır (5651 m.9, HMK m.326)", () => {
    const dugum = "MADDE 9- (1) a[41] b[42] c[43]\n(2) d[44] e[45] f[46] g[47]\n[41] kırk bir\n[42] kırk iki\n[43] kırk üç\n[45] kırk beş\n[46] kırk altı\n[47] kırk yedi";
    const s = dipnotlariBul(dugum, dugum);
    expect(s.dipnotlar.map((d) => [d.no, d.metin])).toEqual([[41, "kırk bir"], [42, "kırk iki"], [43, "kırk üç"], [45, "kırk beş"], [46, "kırk altı"], [47, "kırk yedi"]]);
    expect(s.bulunamayan).toEqual([44]);
    const d326 = `${M326}\n[39] ${AYM_39}`;
    expect(dipnotlariBul(M326, d326)).toEqual({ dipnotlar: [{ no: 39, metin: AYM_39, aymIptali: true }], bulunamayan: [40] });
  });

  test("imi bu metinde geçmeyen tanım öncekinin sınırıdır, kendisi tanım verilmez (5651 m.8 düğümünde [25])", () => {
    const dugum = "MADDE 8- (1) a[24] b[33]\n[24] yirmi dört\n[25] Anayasa Mahkemesinin kararı ile iptal edilmiştir.\n[33] otuz üç";
    expect(dipnotlariBul("a[24] b[33]", dugum).dipnotlar).toEqual([{ no: 24, metin: "yirmi dört", aymIptali: false }, { no: 33, metin: "otuz üç", aymIptali: false }]);
    expect(dipnotlariBul("a[25]", dugum)).toEqual({ dipnotlar: [], bulunamayan: [25] });
  });

  test("kuyrukta dizi aynı metinlerle yinelenebilir: tanım ilk dizide de bulunur (Anayasa'nın son düğümü: 1–121, ardından 2–9, 11 …)", () => {
    const dugum = "MADDE 19- a[1] b[4]\n[1] bir\n[2] iki\n[3] üç\n[4] dört\n[2] iki\n[4] dört";
    expect(dipnotlariBul("a[1] b[4]", dugum).dipnotlar.map((d) => [d.no, d.metin])).toEqual([[1, "bir"], [4, "dört"]]);
  });

  test("tanım çok satırlı olabilir: içi korunur, sonu kırpılır", () => {
    const k = "MADDE 36- a[1] b[2]\n[1]  643 sayılı KHK’nin 8 inci maddesiyle;\na) (f)  bendi\n  değiştirilmiştir.  \n\n[2] iki \u00a0\n \n";
    expect(dipnotlariBul("[1][2]", k).dipnotlar.map((d) => d.metin)).toEqual(["643 sayılı KHK’nin 8 inci maddesiyle;\na) (f)  bendi\n  değiştirilmiştir.", "iki"]);
  });

  test.each([
    ["tanımı hiç yok", "MADDE 1- a\n[2] (2) satır başına düşmüş im\nMADDE 2- b", { dipnotlar: [], bulunamayan: [2] }],
    ["satırın ortasında yineleniyor, ardından metin sürüyor", "MADDE 1- a[2] b[3]\n(2) c[2] uyarınca\n[3] üç", { dipnotlar: [], bulunamayan: [2] }],
    ["ikinci kez geçiyor, satırda tek başına", "MADDE 1- a[2]\n[2] \n(2) son fıkra", { dipnotlar: [], bulunamayan: [2] }],
    ["tanımı sonda", "MADDE 1- a[1]\n[2] (2) satır başına düşmüş im\nMADDE 2- b[3]\n[1] bir\n[2] iki\n[3] üç", { dipnotlar: [{ no: 2, metin: "iki", aymIptali: false }], bulunamayan: [] }],
    ["ikinci kez geçiyor, ardından başka im var", "MADDE 1- a[2]\n[2] (2) satır başına düşmüş im\nMADDE 2- b[3] uyarınca\n[3] üç", { dipnotlar: [], bulunamayan: [2] }],
    ["ikinci kez geçiyor, ardından tanımı boşluksuz yazılmış im var", "MADDE 1- a[2]\n[2] (2) satır başına düşmüş im\nMADDE 2- b[3]\n[3]üç", { dipnotlar: [], bulunamayan: [2] }],
    ["ikinci kez geçiyor, ardından boşluksuz düşmüş im var", "MADDE 1- a[2]\n[2] (2) satır başına düşmüş im\n[3](3) satır başına düşmüş im\n[3] üç", { dipnotlar: [], bulunamayan: [2] }],
    ["son im o, bloğun hemen önünde", "MADDE 1- a[1]\n[2] (2) satır başına düşmüş im\n[1] bir\n[2] iki", { dipnotlar: [{ no: 2, metin: "iki", aymIptali: false }], bulunamayan: [] }],
    ["ikinci kez geçiyor, imler numara sırasında değil", "MADDE 1- a[2] b[4]\n[2] (2) satır başına düşmüş im\n(3) c[3]\n[3] üç\n[4] dört", { dipnotlar: [], bulunamayan: [2] }],
    ["ikinci kez geçiyor, ardından kendi tanımı geliyor", "MADDE 1- a[2]\n[2] (2) satır başına düşmüş im\n[2] iki", { dipnotlar: [], bulunamayan: [2] }],
    ["ikinci kez geçiyor, bloğun hemen önünde", "MADDE 1- a[1] b[2]\n[2] (2) satır başına düşmüş im\n[1] bir\n[2] iki", { dipnotlar: [], bulunamayan: [2] }],
  ])("gövdedeki im tanım sanılmaz: %s", (_ad, kaynak, beklenen) => {
    expect(dipnotlariBul("a[2]", kaynak)).toEqual(beklenen);
  });

  test("belgenin son maddesi dipnot bloğunu da taşır: tanım satırları onun imi değildir (HMK geçici m.1)", () => {
    const bas = "GEÇİCİ MADDE 1- (1) Geçiş hükmü.[41]";
    const k = kanun(bas, "[1] 1 inci fıkra değiştirilmiştir.", `[39] ${AYM_39}`, `[40] ${AYM_40}`, "[41] kırk bir");
    const s = dipnotlariBul(k.slice(k.indexOf(bas)), k);
    expect(s).toEqual({ dipnotlar: [{ no: 41, metin: "kırk bir", aymIptali: false }], bulunamayan: [] });
  });

  test("düğümün kuyruğunda ilk tanımdan önce gelen, imi düğümde geçmeyen satır im sayılır: kimin olduğu düğümden anlaşılmaz (5651 m.8'de [25] kenar başlığının, 8/A'da komşunun)", () => {
    const ayniCumle = "“Başkanlık” ibareleri “Başkan” şeklinde değiştirilmiştir."; // birçok dipnotun metni aynıdır
    const dugum = `MADDE 8- (1) a[33]\n[25] ${ayniCumle}\n[33] otuz üç`;
    const tam = `MADDE 7- x[1]\nErişimin engellenmesi[25]\nMADDE 8- (1) a[33]\n[1] ${ayniCumle}\n[25] ${ayniCumle}\n[33] otuz üç`;
    expect(dipnotlariBul(dugum, tam).dipnotlar.map((d) => d.no)).toEqual([33, 25]);
    expect(dipnotlariBul(dugum, dugum)).toEqual({ dipnotlar: [{ no: 33, metin: "otuz üç", aymIptali: false }], bulunamayan: [25] });
  });

  test("maddede satır başına düşmüş im de imdir", () => {
    const m = "MADDE 1- (1) a[40]\n[1] (2) satır başına düşmüş im";
    expect(dipnotlariBul(m, HMK).dipnotlar.map((d) => d.no)).toEqual([40, 1]);
    expect(dipnotlariBul(m, m)).toEqual({ dipnotlar: [], bulunamayan: [40, 1] });
  });

  test("ardından daha büyük numara gelmeyen satırın nerede bittiği belirsizdir: o tanım verilmez, öbürleri verilir", () => {
    const k = "MADDE 1- a[2] b[3] c[4]\n[2] iki\n[3] üç: aşağıdaki şekilde\n[1] alıntılanan satır\n[4] dört";
    const s = dipnotlariBul("[2][3][4]", k);
    expect(s.dipnotlar.map((d) => [d.no, d.metin])).toEqual([[2, "iki"], [4, "dört"]]);
    expect(s.bulunamayan).toEqual([3]);
    // Aynı numara daha büyük değildir: satır birebir yinelense de.
    const yinelenen = dipnotlariBul("[2][1]", "MADDE 1- a[2] b[1]\n[2] iki\n[2] iki\n[1] bir");
    expect(yinelenen.dipnotlar.map((d) => [d.no, d.metin])).toEqual([[1, "bir"]]);
    expect(yinelenen.bulunamayan).toEqual([2]);
  });

  test.each([
    ["ardında boşluk yok", `[2] iki\n[3]${AYM_40}\n[4] dört`, [[2, "iki"], [4, "dört"]], [3]],
    ["satırda tek başına", `[2] iki\n[3]\n${AYM_40}\n[4] dört`, [[2, "iki"], [4, "dört"]], [3]],
    ["numarası küçük: öncekinin bittiği yer belirsiz", "[2] iki\n[3] üç\n[1](2) alıntılanan satır\n[4] dört", [[2, "iki"], [4, "dört"]], [3]],
    ["bloğun başında", "[3](2) satır başına düşmüş im\n[2] iki\n[4] dört", [[2, "iki"], [4, "dört"]], [3]],
  ])("satır başındaki, tanım biçiminde olmayan im tanım değildir ama öncekini bitirir: %s", (_ad, son, tanimlar, bulunamayan) => {
    const s = dipnotlariBul("a[2] b[3] c[4]", `MADDE 1- a[2] b[3] c[4]\n${son}`);
    expect(s.dipnotlar.map((d) => [d.no, d.metin])).toEqual(tanimlar);
    expect(s.dipnotlar.some((d) => d.aymIptali)).toBe(false);
    expect(s.bulunamayan).toEqual(bulunamayan);
  });

  test("tanımın içindeki im başka dipnota göndermedir: ne bloğun sınırı ne gövdenin imi", () => {
    const k = "MADDE 1- a[1] b[2] c[3]\n[1] Bu fıkraya [2] numaralı dipnottaki ibare eklenmiştir.\n[2] iki\nve [7]\n[3] üç, bkz. [1]";
    const beklenen = [[1, "Bu fıkraya [2] numaralı dipnottaki ibare eklenmiştir."], [2, "iki\nve [7]"], [3, "üç, bkz. [1]"]];
    expect(dipnotlariBul("a[1] b[2] c[3]", k).dipnotlar.map((d) => [d.no, d.metin])).toEqual(beklenen);
    expect(dipnotlariBul("a[1] b[2] c[3]", `${k}\n`).dipnotlar.map((d) => [d.no, d.metin])).toEqual(beklenen);
  });

  test.each([
    ["ikisinin de tanımları var", "MADDE 1- d[1] e[2]\n[1] ikinci metnin dipnotu\n[2] onun ikincisi", [], [1, 2, 3, 4]],
    ["ikincisininkiler daha çok", "MADDE 1- d[1] e[2] f[3] g[4]\n[1] ikinci metnin dipnotu\n[2] iki\n[3] üç\n[4] dört", [[4, "dört"]], [1, 2, 3]],
    ["ikincisinin tanımı yok", "MADDE 1- d[1]", [[2, "iki"], [3, "üç\nMADDE 1- d[1]"]], [1, 4]],
    ["ikincisinin imi satır başında", "MADDE 1- d\n[1](2) e", [[2, "iki"]], [1, 3, 4]],
    ["ikincisinin iki imi satır başına düşmüş, tanıma benziyor", "MADDE 1- d\n[1] (2) e[2]\n[3] (3) f", [], [1, 2, 3, 4]],
    ["ikincisinin satır başına düşmüş imi birincinin son numarasını yineliyor", "MADDE 1- d[1]\n[3] (2) e", [[2, "iki"]], [1, 3, 4]],
    ["ikincisinin satır başına düşmüş imi birincinin numaralarını sürdürüyor", "MADDE 1- d[1] e[2]\n[4] (2) f", [[3, "üç\nMADDE 1- d[1] e[2]"]], [1, 2, 4]],
  ])("kaynağın ardına kendi dipnotları olan metin eklenmişse iki metinde de geçen numaraya tanım verilmez: %s", (_ad, ikinci, tanimlar, bulunamayan) => {
    const s = dipnotlariBul("[1][2][3][4]", `MADDE 1- a[1] b[2] c[3]\n[1] ${AYM_40}\n[2] iki\n[3] üç\n${ikinci}`);
    expect(s.dipnotlar.map((d) => [d.no, d.metin])).toEqual(tanimlar);
    expect(s.bulunamayan).toEqual(bulunamayan);
  });
});

describe("dipnotBlogu", () => {
  test("tanım biçimindeki satırla başlar; biçimsiz satır ve imi metinde geçmeyen satır `tanim` değildir", () => {
    const m = "MADDE 1- a[1] b[2]\n[7](2) satır başına düşmüş im\n[1] bir\n[2]iki\n[3] üç";
    expect(dipnotBlogu(m).map((s) => [s.no, s.metin, s.tanim])).toEqual([[1, "bir", true], [2, "iki", false], [3, "üç", false]]);
    expect(dipnotBlogu("MADDE 1- a[1]\n[1](2) satır başına düşmüş im")).toEqual([]);
  });
});

describe("aymIptali", () => {
  test.each([
    [AYM_40, true],
    ["Anayasa Mahkemesi’nin 25/2/2010 tarihli ve E.: 2008/17, K.: 2010/44 sayılı Kararı ile “… casusluk,…” ibaresi iptal edilmiştir.", true],
    ["616 sayılı KHK ile eklenen ibareler KHK’nin Anayasa Mahkemesince iptal edilmeleri nedeniyle metinden çıkarılmıştır.", true], // iptal giderilmiş: yine söylenir
    ["Anayasa  Mahkemesinin iptal kararı üzerine bu hüküm yeniden düzenlenmiştir.", true],
    ["İptal: Anayasa Mahkemesinin 5/6/2008 tarihli Kararı.", true],
    ["Bu ibare, anayasa mahkemesinin 5/6/2008 tarihli kararıyla iptal edilmiştir.", true], // görülmedi; kaçan iptal, fazladan uyarıdan kötüdür
    ["Anayasa Mahkemesinin 6/2/2024 tarihli Kararı ile bu fıkranın yürürlüğünün durdurulmasına karar verilmiştir.", true],
    ["Yürürlüğün durdurulması: Anayasa Mahkemesinin 6/2/2024 tarihli Kararı.", true],
    // Aşağıdaki altı yazım görülmedi
    ["AYM’nin 25/12/2024 tarihli ve E: 2024/29 sayılı Kararı ile iptal edilmiştir.", true],
    ["ANAYASA MAHKEMESİNİN 25/12/2024 TARİHLİ KARARI İLE İPTAL EDİLMİŞTİR.", true],
    ["ANAYASA MAHKEMESININ 25/12/2024 TARIHLI KARARI ILE IPTAL EDILMISTIR.", true],
    ["Anayasa Mahkemesinin 25/12/2024 tarihli Kararı ile iptâl edilmiştir.", true],
    ["Bu fıkranın yürürlüğü Anayasa Mahkemesinin 6/2/2024 tarihli ve E.: 2024/1 sayılı Kararı ile durdurulmuştur.", true],
    ["BU FIKRANIN YÜRÜRLÜĞÜ ANAYASA MAHKEMESİNCE DURDURULMUŞTUR.", true],
    ["30/3/2011 tarihli ve 6216 sayılı Kanunla “Anayasa Mahkemesi Basın Müşavirliğine,” ibaresi eklenmiştir.", false],
    ["Bu paragrafta yer alan ibare “pozisyonların iptali, istihdamına dair hususlar” şeklinde değiştirilmiştir.", false],
    ["Anayasa Mahkemesi üyeleri hakkındaki hüküm 1/1/2026 tarihinde yürürlüğe girer.", false],
    ["Danıştay kararıyla yürürlüğü durdurulmuştur.", false],
    ["Bu ibare “kaymakamın onayının iptali” şeklinde değiştirilmiştir.", false], // «aym» burada kısaltma değil
    ["Anayasa Mahkemesi üyelerine ilişkin hüküm yürürlüğe girene kadar ödemeler durdurulur.", false],
    ["Anayasa Mahkemesi üyelerine ödemenin durdurulmasını öngören hükmün yürürlüğü ertelenmiştir.", false],
  ])("%s → %s", (tanim, beklenen) => {
    expect(dipnotlariBul("a[1]", `MADDE 1- a[1]\n[1] ${tanim}`).dipnotlar).toEqual([{ no: 1, metin: tanim, aymIptali: beklenen }]);
  });
});

describe("dipnotluMetin", () => {
  test("tanımlar metnin sonuna `Dipnotlar:` başlığıyla eklenir; metnin kendisi değişmez", () => {
    expect(dipnotluMetin(M326, dipnotlariBul(M326, HMK))).toBe(`${M326}\n\nDipnotlar:\n[39] ${AYM_39}\n[40] ${AYM_40}`);
  });

  test("eklenecek tanım yoksa metin aynen döner", () => {
    for (const m of ["MADDE 2- (1) Kapsam. ", "a[7]\n", ""]) expect(dipnotluMetin(m, dipnotlariBul(m, HMK))).toBe(m);
  });

  test("düğüm metni kendi kuyruğunu taşıyorsa tanım iki kez yazılmaz (HMK m.326 düğümü)", () => {
    const dugum = `${M326}\n[39] ${AYM_39}\n`;
    expect(dipnotluMetin(dugum, dipnotlariBul(dugum, HMK))).toBe(`${M326}\n\nDipnotlar:\n[39] ${AYM_39}\n[40] ${AYM_40}`);
  });

  test("bloğun hemen önünde satır başına düşmüş im kuyruktan sayılmaz: metinde kalır, tanımlar başlığın altına geçer", () => {
    const m = "MADDE 1- a[1]\n[7](2) satır başına düşmüş im";
    const kaynak = `${m}\n[1] bir`;
    expect(dipnotluMetin(kaynak, dipnotlariBul(kaynak, kaynak))).toBe(`${m}\n\nDipnotlar:\n[1] bir`);
  });

  test("kuyrukta, eklenenlerle birebir aynı olmayan tanım varsa kuyruk yerinde kalır", () => {
    const ekle = "\n\nDipnotlar:\n[1] 1 inci fıkra değiştirilmiştir.";
    // Son ikisinde [8]'in imi metinde yok: satırı yine de düşmez, metni [1]'inkiyle aynı olsa da.
    const bir = "[1] 1 inci fıkra değiştirilmiştir.";
    for (const m of ["a[1] b[8]\n[1] 1 inci fıkra eski hâli.", `a[1] b[8]\n${bir}\n[8] sekiz`, `a[1]\n${bir}\n[8] sekiz`, `a[1]\n${bir}\n[8] 1 inci fıkra değiştirilmiştir.`]) {
      expect(dipnotluMetin(m, dipnotlariBul(m, HMK))).toBe(m + ekle);
    }
  });
});

describe("büyük ve bozuk metin", () => {
  const N = 8_000_000;
  test.each([
    ["im_yigini", () => "[1]".repeat(N / 3)],
    ["acik_ayrac", () => "[".repeat(N)],
    ["yarim_im", () => "[12".repeat(N / 3)],
    ["tanim_satirlari", () => "[1] x\n".repeat(N / 6)],
    ["uzun_tanimlar", () => [Array.from({ length: 999 }, (_, i) => `[${i + 1}]`).join(""), ...Array.from({ length: 999 }, (_, i) => `[${i + 1}] ${"x".repeat(N / 1000)}`)].join("\n")],
    ["im_ve_bosluk", () => `[1]${" ".repeat(N)}`],
    ["tek_uzun_tanim", () => `a[1]\n[1] ${"Anayasa Mahkemesi yürürlüğ".repeat(N / 26)}`],
    ["bitisik_yururluk", () => `a[1]\n[1] Anayasa Mahkemesi ${"yürürlüğü".repeat(N / 9)}`],
  ])("8 milyon karakterde doğrusal: %s", (_ad, uret) => {
    // Ölçülen en uzunu 1–2 sn (yüklü makinede); karesel bir kalıp burada dakikalar sürerdi.
    const metin = uret();
    const bas = performance.now();
    dipnotluMetin(metin, dipnotlariBul(metin, metin));
    expect(performance.now() - bas).toBeLessThan(10_000);
  });

  test("on binden çok tanım satırı dipnot bloğu değildir", () => {
    const blok = (n: number): string => `a[1]\n[1] bir\n${"[2] x\n".repeat(n - 1)}`;
    expect(dipnotlariBul("[1]", blok(10_000)).dipnotlar).toHaveLength(1);
    expect(dipnotlariBul("[1]", blok(10_001))).toEqual({ dipnotlar: [], bulunamayan: [1] });
  });
});
