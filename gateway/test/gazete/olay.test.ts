// Gazete kalemi + metin → olay. `aym.ts` ve `dayanak.ts` kendi sınamalarında ölçülür; burada yalnız sonuçlarının olaya nasıl girdiği sınanır, bu yüzden sahtedirler.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { iptalleriBul } from "../../src/gazete/aym";
import { dayanakOku } from "../../src/gazete/dayanak";
import { olayKur, type KalemTuru } from "../../src/gazete/olay";
import { EK_CETVEL, type Etkilenen, type GazeteKalemi } from "../../src/gazete/tipler";

vi.mock("../../src/gazete/aym", () => ({ iptalleriBul: vi.fn() }));
vi.mock("../../src/gazete/dayanak", async (asil) => ({ ...(await asil<typeof import("../../src/gazete/dayanak")>()), dayanakOku: vi.fn() }));

beforeEach(() => {
  vi.mocked(iptalleriBul).mockReturnValue({ esasKarar: null, iptaller: [], erteleme: null, ertelemeKismi: false });
  vi.mocked(dayanakOku).mockReturnValue({ kanunlar: [], anlasildi: true });
});

const kalem = (baslik: string, o: Partial<GazeteKalemi> = {}): GazeteKalemi => ({ gun: "2026-12-10", mukerrer: null, sira: 1, baslik, resmi_link: "https://ornek.invalid/20261210-1.htm", kaynak_kalemi: null, ...o });
const TORBA = kalem("9901 Deneme Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun");
const YURURLUK = "\nMADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.\nMADDE 10 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";

describe("kanun", () => {
  it("değiştiren kanun: kimlik, tür, değiştiren, etkilenen, yürürlük", () => {
    const o = olayKur(TORBA, `MADDE 1 – 5346 sayılı Kanunun 6 ncı maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 6 – (1) a”${YURURLUK}`, "kanun");
    expect(o).toEqual({
      id: "rg:2026-12-10/0/1",
      tur: "kanun_degisikligi",
      rg: { gun: "2026-12-10", mukerrer: null, sira: 1, baslik: TORBA.baslik, resmi_link: TORBA.resmi_link },
      degistiren: { tur: "kanun", no: "9901" },
      etkilenenler: [{ adres: "tr://kanun/5346", ad: null, maddeler: ["6"], islem: "degisti", butunuyle: false, iliski: "degisen", simdi: "MADDE 6 – (1) a" }],
      yururluk: { gun: "2026-12-10", alinti: null },
      bilinmeyenler: [],
    });
  });

  it("mükerrer sayının kimliği", () => {
    expect(olayKur({ ...TORBA, mukerrer: 2, sira: 3 }, YURURLUK, "kanun")!.id).toBe("rg:2026-12-10/2/3");
  });

  it("yeni kanun; sonunda başka kanunu değiştiriyorsa o da etkilenendir", () => {
    const o = olayKur(kalem("9902 Deneme Usulü Kanunu"), `MADDE 1 – (1) Bu Kanunun amacı denemedir.\nMADDE 2 – 5346 sayılı Kanunun 6 ncı maddesi yürürlükten kaldırılmıştır.${YURURLUK}`, "kanun")!;
    expect(o.tur).toBe("yeni_kanun");
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/5346", maddeler: ["6"], islem: "kaldirildi" }]);
    expect(o.bilinmeyenler).toEqual([]);
  });

  it("numara başlıkta yoksa metinden okunur; değiştirilen kanunun numarası değiştirenin sanılmaz", () => {
    expect(olayKur(kalem("Deneme Kanunu"), `Kanun No. 9903 Kabul Tarihi: 1/12/2026\nMADDE 1 – (1) a${YURURLUK}`, "kanun")!.degistiren).toEqual({ tur: "kanun", no: "9903" });
    expect(olayKur(kalem("5346 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun"), null, "kanun")!.degistiren).toBeNull();
    expect(olayKur(kalem("2027 Yılı Merkezi Yönetim Bütçe Kanunu"), `Kanun No. 9907 Kabul Tarihi: 21/12/2026\nMADDE 1 – (1) a${YURURLUK}`, "kanun")!.degistiren).toEqual({ tur: "kanun", no: "9907" });
    expect(olayKur(kalem("2025 Mali Yılı Kesin Hesap Kanunu"), null, "kanun")!.degistiren).toBeNull();
  });
});

describe("bilinmeyenler", () => {
  it("metin yok: başlıktan bilinen yazılır, olay düşmez", () => {
    const o = olayKur(kalem("9901 Deneme Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"), null, "kanun")!;
    expect(o).toMatchObject({ tur: "kanun_degisikligi", degistiren: { tur: "kanun", no: "9901" }, yururluk: { gun: null, alinti: null } });
    expect(o.etkilenenler).toMatchObject([{ adres: null, ad: "Deneme Kanunu", maddeler: null, islem: "degisti", simdi: null }]);
    expect(o.bilinmeyenler).toEqual(["madde", "duzenleme", "metin", "yururluk"]);
  });

  it("metin yok, başlık numaralı: adresi bilinir", () => {
    const o = olayKur(kalem("9904 6502 Sayılı Tüketicinin Korunması Hakkında Kanunda Değişiklik Yapılmasına Dair Kanun"), null, "kanun")!;
    expect(o.degistiren).toEqual({ tur: "kanun", no: "9904" });
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/6502", ad: "Tüketicinin Korunması Hakkında Kanun", maddeler: null }]);
    expect(o.bilinmeyenler).toEqual(["madde", "metin", "yururluk"]);
  });

  it("boş metin yok sayılır", () => {
    expect(olayKur(TORBA, "  \n ", "kanun")!.bilinmeyenler).toContain("metin");
  });

  it("maddesi anlaşılamayan ve düzenlemesi anlaşılamayan ayrılır; kimliksiz kayıt listeye girmez", () => {
    const madde = olayKur(TORBA, `MADDE 1 – 5018 sayılı Kanunun muhtelif maddelerinde geçen “a” ibareleri “b” şeklinde değiştirilmiştir.${YURURLUK}`, "kanun")!;
    expect(madde.bilinmeyenler).toEqual(["madde"]);
    const duzenleme = olayKur(TORBA, `MADDE 1 – Ekli çizelgede yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.\nMADDE 2 – 5346 sayılı Kanunun 6 ncı maddesi yürürlükten kaldırılmıştır.${YURURLUK}`, "kanun")!;
    expect(duzenleme.bilinmeyenler).toEqual(["duzenleme"]);
    expect(duzenleme.etkilenenler.map((e) => e.adres)).toEqual(["tr://kanun/5346"]);
  });

  it("tek başına değişen ek cetvelin maddesi bilinmeyen değildir", () => {
    const o = olayKur(TORBA, `MADDE 1 – 5018 sayılı Kanuna ekli (I) sayılı cetvelde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.${YURURLUK}`, "kanun")!;
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/5018", maddeler: [EK_CETVEL], islem: "degisti", butunuyle: false }]);
    expect(o.bilinmeyenler).toEqual([]);
  });

  it("bütünüyle kalkan düzenlemenin maddesi bilinmeyen değildir", () => {
    const o = olayKur(TORBA, `MADDE 1 – 5253 sayılı Dernekler Kanunu yürürlükten kaldırılmıştır.${YURURLUK}`, "kanun")!;
    expect(o.etkilenenler).toMatchObject([{ butunuyle: true, maddeler: null }]);
    expect(o.bilinmeyenler).toEqual([]);
  });

  it("başlıkta numarasıyla yazan kanun metinde bulunamadıysa düşmez", () => {
    const o = olayKur(kalem("9905 6502 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun"), `MADDE 1 – 5346 sayılı Kanunun 6 ncı maddesi yürürlükten kaldırılmıştır.${YURURLUK}`, "kanun")!;
    expect(o.etkilenenler.map((e) => [e.adres, e.maddeler])).toEqual([["tr://kanun/5346", ["6"]], ["tr://kanun/6502", null]]);
    expect(o.bilinmeyenler).toEqual(["madde"]);
  });

  it("değişiklik diyen başlığın metninde hiçbir şey bulunamadı", () => {
    expect(olayKur(kalem("9906 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"), `MADDE 1 – (1) a${YURURLUK}`, "kanun")!.bilinmeyenler).toEqual(["duzenleme"]);
  });

  it("yürürlük maddesi alıntılandıysa bilinmeyen değildir; hiç yoksa bilinmeyendir", () => {
    const M = "MADDE 1 – 5346 sayılı Kanunun 6 ncı maddesi yürürlükten kaldırılmıştır.";
    const alintili = olayKur(TORBA, `${M}\nMADDE 2 – (1) Bu Kanun yayımından altı ay sonra yürürlüğe girer.`, "kanun")!;
    expect(alintili.yururluk).toEqual({ gun: null, alinti: "MADDE 2 – (1) Bu Kanun yayımından altı ay sonra yürürlüğe girer." });
    expect(alintili.bilinmeyenler).toEqual([]);
    expect(olayKur(TORBA, M, "kanun")!.bilinmeyenler).toEqual(["yururluk"]);
  });
});

describe("öbür türler", () => {
  it.each<[KalemTuru, string, string | null, string, { tur: string; no: string } | null]>([
    ["khk", "KHK/799 Deneme Hakkında Kanun Hükmünde Kararname", null, "khk", { tur: "khk", no: "799" }],
    ["cbk", "Bazı Cumhurbaşkanlığı Kararnamelerinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 299)", null, "cbk", { tur: "cbk", no: "299" }],
    ["cbk", "299 Deneme Hakkında Cumhurbaşkanlığı Kararnamesi", null, "cbk", { tur: "cbk", no: "299" }],
    ["cb_karari", "Deneme Hakkında Karar (Karar Sayısı: 10999)", null, "cb_karari", null],
    ["yonetmelik", "Deneme Yönetmeliği", null, "yonetmelik", null],
    ["teblig", "Deneme Tebliği (No: 2026/1)", null, "teblig", null],
    ["kurul_karari", "Deneme Kurulunun 1/12/2026 Tarihli ve 2026/1 Sayılı Kararı", null, "kurul_karari", null],
  ])("%s: %s", (tur, baslik, metin, olayTuru, degistiren) => {
    expect(olayKur(kalem(baslik), metin, tur)).toMatchObject({ tur: olayTuru, degistiren, bilinmeyenler: expect.arrayContaining(["metin"]) });
  });

  it.each<KalemTuru>(["universite", "atama", "ilan", "yargi", "diger"])("%s olay değildir", (tur) => {
    expect(olayKur(kalem("Deneme"), "MADDE 1 – 5346 sayılı Kanunun 6 ncı maddesi yürürlükten kaldırılmıştır.", tur)).toBeNull();
    expect(olayKur(kalem("Deneme"), null, tur)).toBeNull();
  });

  it("yönetmelik: değişen yönetmelik adıyla, dayanağı kanun numarasıyla; dayanağın maddesi bilinmeyen sayılmaz", () => {
    vi.mocked(dayanakOku).mockReturnValue({ kanunlar: ["6502"], anlasildi: true });
    const o = olayKur(
      kalem("Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"),
      "MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan Sentetik Taşıma Yönetmeliğinin 5 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 2 – Bu Yönetmelik yayımı tarihinde yürürlüğe girer.",
      "yonetmelik",
    )!;
    expect(o.etkilenenler).toEqual([
      { adres: null, ad: "Sentetik Taşıma Yönetmeliği", maddeler: ["5"], islem: "kaldirildi", butunuyle: false, iliski: "degisen", simdi: null },
      { adres: "tr://kanun/6502", ad: null, maddeler: null, islem: "eklendi", butunuyle: false, iliski: "dayanak", simdi: null },
    ]);
    expect(o.bilinmeyenler).toEqual([]);
  });

  it("dayanak yönetmelik, tebliğ ve kurul kararında aranır", () => {
    vi.mocked(dayanakOku).mockReturnValue({ kanunlar: ["6502"], anlasildi: false });
    for (const tur of ["yonetmelik", "teblig", "kurul_karari"] as const) expect(olayKur(kalem("Deneme"), `Dayanak${YURURLUK}`, tur), tur).toMatchObject({ etkilenenler: [{ adres: "tr://kanun/6502", iliski: "dayanak" }], bilinmeyenler: ["duzenleme"] });
    for (const tur of ["cb_karari", "cbk"] as const) expect(olayKur(kalem("Deneme"), YURURLUK, tur), tur).toMatchObject({ etkilenenler: [], bilinmeyenler: [] });
  });

  it("dayanağından söz etmeyen: yönetmelik ve tebliğde bilinmeyen, kurul kararında değil", () => {
    vi.mocked(dayanakOku).mockReturnValue({ kanunlar: [], anlasildi: false });
    expect(olayKur(kalem("Deneme"), YURURLUK, "teblig")).toMatchObject({ etkilenenler: [], bilinmeyenler: ["duzenleme"] });
    expect(olayKur(kalem("Deneme"), YURURLUK, "kurul_karari")).toMatchObject({ etkilenenler: [], bilinmeyenler: [] });
  });

  it.each<[KalemTuru, string]>([
    ["yonetmelik", "Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["teblig", "Sentetik Taşıma Tebliğinde Değişiklik Yapılmasına Dair Tebliğ"],
  ])("%s kanunu, KHK’yi ve kararnameyi değiştiremez: başlıkta yazan düzenleme yazılır", (tur, baslik) => {
    const M = "MADDE 1 – 4925 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 2 – 633 sayılı Kanun Hükmünde Kararnamenin 7 nci maddesi değiştirilmiştir.\nMADDE 3 – 1 sayılı Cumhurbaşkanlığı Kararnamesinin 9 uncu maddesi değiştirilmiştir.\nMADDE 4 – Türk Borçlar Kanununun 3 üncü maddesi değiştirilmiştir.";
    vi.mocked(dayanakOku).mockReturnValue({ kanunlar: ["4925"], anlasildi: true });
    const o = olayKur(kalem(baslik), M + YURURLUK.replaceAll("Kanun", "Düzenleme"), tur)!;
    expect(o.etkilenenler.map((e) => [e.adres ?? e.ad, e.iliski])).toEqual([
      [tur === "teblig" ? "Sentetik Taşıma Tebliği" : "Sentetik Taşıma Yönetmeliği", "degisen"],
      ["tr://kanun/4925", "dayanak"],
    ]);
  });

  it("başlıkta yazan yönetmelik gövdede okunamadıysa yine listededir", () => {
    const baslik = kalem("Sentetik Taşıma Yönetmeliği ile Örnek Satış Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik");
    const adlar = (metin: string): (string | null)[] => olayKur(baslik, metin, "yonetmelik")!.etkilenenler.map((e) => e.ad);
    expect(adlar("MADDE 1 – Ekli çizelgede yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.")).toEqual(["Sentetik Taşıma Yönetmeliği", "Örnek Satış Yönetmeliği"]);
    expect(adlar("MADDE 1 – SENTETİK TAŞIMA YÖNETMELİĞİNİN 5 inci maddesi yürürlükten kaldırılmıştır.")).toHaveLength(2);
    expect(adlar("MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan Örnek Satış Yönetmeliğinin 5 inci maddesi yürürlükten kaldırılmıştır.")).toEqual(["Örnek Satış Yönetmeliği", "Sentetik Taşıma Yönetmeliği"]);
  });

  it("dayanak listesi eksik olabilirse okunan kanun yazılır, düzenleme bilinmeyendir", () => {
    vi.mocked(dayanakOku).mockReturnValue({ kanunlar: ["6502"], anlasildi: false });
    const o = olayKur(kalem("Deneme Tebliği"), YURURLUK, "teblig")!;
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/6502", iliski: "dayanak" }]);
    expect(o.bilinmeyenler).toEqual(["duzenleme"]);
  });

  describe("dayanağı bulunamayan yönetmelik ve tebliğ", () => {
    const DEGISIKLIK = kalem("Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik");
    const MADDE = "MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan Sentetik Taşıma Yönetmeliğinin 5 inci maddesi yürürlükten kaldırılmıştır.";
    const SON = "\nMADDE 3 – Bu Yönetmelik yayımı tarihinde yürürlüğe girer.";
    const bilinmeyenler = (k: GazeteKalemi, metin: string, secenek?: { tam: boolean }): string[] => olayKur(k, metin, "yonetmelik", secenek)!.bilinmeyenler;
    beforeEach(() => void vi.mocked(dayanakOku).mockReturnValue({ kanunlar: [], anlasildi: false }));

    it("değişiklik dayanağından hiç söz etmiyorsa olağandır, bilinmeyen değildir", () => {
      expect(bilinmeyenler(DEGISIKLIK, MADDE + SON)).toEqual([]);
      expect(bilinmeyenler(DEGISIKLIK, `${MADDE}\nMADDE 2 – Aynı Yönetmeliğin 6 ncı maddesinin birinci fıkrasında yer alan “görevli” ibaresi “dayanıklı malzeme” şeklinde değiştirilmiş, dayanışma fonu eklenmiştir.${SON}`)).toEqual([]);
    });

    it.each([
      ["Dayanak başlığı", "Dayanak\nMADDE 2 – (1) Bu Yönetmelik ilgili mevzuata göredir."],
      ["büyük harfle", "DAYANAK\nMADDE 2 – (1) Bu Yönetmelik ilgili mevzuata göredir."],
      ["dayanağın değişmesi", "MADDE 2 – Aynı Yönetmeliğin dayanağını gösteren 3 üncü maddesi yürürlükten kaldırılmıştır."],
      ["dayanılarak", "MADDE 2 – Bu Yönetmelik, İmar Kanununa dayanılarak hazırlanmıştır."],
      ["büyük harfle dayanılarak", "BU YÖNETMELİK İMAR KANUNUNA DAYANILARAK HAZIRLANMIŞTIR."],
      ["satır sonunda bölünmüş", "MADDE 2 – Bu Yönetmelik, İmar Kanununa dayanı-\nlarak hazırlanmıştır."],
      ["istinaden", "MADDE 2 – Bu Yönetmelik, İmar Kanununa istinaden çıkarılmıştır."],
      ["uyarınca hazırlanmıştır", "MADDE 2 – Bu Yönetmelik, İmar Kanununun ilgili hükümleri uyarınca Bakanlıkça hazırlanmıştır."],
      ["gereğince çıkarılmıştır", "MADDE 2 – Bu Yönetmelik, İmar Kanunu gereğince çıkarılmıştır."],
    ])("dayanak sözü var ama kanun okunamadı: %s", (_, soz) => expect(bilinmeyenler(DEGISIKLIK, `${MADDE}\n${soz}${SON}`)).toEqual(["duzenleme"]));

    it("yeni yönetmelikte dayanağın bulunmaması okuma eksiğidir, eskisini kaldırsa da", () => {
      expect(bilinmeyenler(kalem("Sentetik Satış Yönetmeliği"), `MADDE 1 – (1) Bu Yönetmeliğin amacı denemedir.${SON}`)).toEqual(["duzenleme"]);
      expect(bilinmeyenler(kalem("Sentetik Satış Yönetmeliği"), `${MADDE}${SON}`)).toEqual(["duzenleme"]);
    });

    it("değişen yönetmelik okunamadıysa ya da metin kesikse yine yazılır", () => {
      expect(bilinmeyenler(kalem("Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik"), `MADDE 1 – Ekli çizelgede yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.${SON}`)).toEqual(["duzenleme"]);
      expect(bilinmeyenler(DEGISIKLIK, MADDE + SON, { tam: false })).toEqual(["duzenleme", "metin"]);
    });

    it("yalnız kanun okunduysa değişen yönetmelik okunmuş sayılmaz", () => {
      const M = "MADDE 1 – (1) 6502 sayılı Kanunun 5 inci maddesinde bu husus hükme bağlanmıştır.\nMADDE 2 – (1) Ekli listede gösterilen yönetmelikler ekteki şekilde değiştirilmiştir.";
      expect(bilinmeyenler(kalem("Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik"), M + SON)).toEqual(["duzenleme"]);
    });
  });

  it("kesik metin: okunanlar yazılır, metin bilinmeyendir", () => {
    const o = olayKur(TORBA, `MADDE 1 – 5346 sayılı Kanunun 6 ncı maddesi yürürlükten kaldırılmıştır.${YURURLUK}`, "kanun", { tam: false })!;
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/5346", maddeler: ["6"] }]);
    expect(o.bilinmeyenler).toEqual(["metin"]);
  });
});

describe("Anayasa Mahkemesi", () => {
  const AYM = kalem("Anayasa Mahkemesinin 1/10/2026 Tarihli ve E: 2026/901, K: 2026/902 Sayılı Kararı");
  const iptal: Etkilenen = { adres: "tr://kanun/5271", ad: null, maddeler: ["250"], islem: "iptal", butunuyle: false, iliski: "degisen", simdi: null };

  it("iptal olaydır; ertelenen yürürlük alıntılanır", () => {
    vi.mocked(iptalleriBul).mockReturnValue({ esasKarar: "E: 2026/901, K: 2026/902", iptaller: [iptal], erteleme: "Kararın dokuz ay sonra yürürlüğe girmesine", ertelemeKismi: false });
    expect(olayKur(AYM, "metin", "aym")).toMatchObject({
      tur: "aym_iptal",
      degistiren: { tur: "aym", no: "E: 2026/901, K: 2026/902" },
      etkilenenler: [iptal],
      yururluk: { gun: null, alinti: "Kararın dokuz ay sonra yürürlüğe girmesine" },
      bilinmeyenler: [],
    });
  });

  it("ret kararı olay değildir", () => expect(olayKur(AYM, "metin", "aym")).toBeNull());

  it("iptal var ama düzenleme okunamadı (hepsi null): olay düşmez, kimliksiz kayıt listeye girmez", () => {
    vi.mocked(iptalleriBul).mockReturnValue({ esasKarar: null, iptaller: [{ ...iptal, adres: null, maddeler: null }], erteleme: null, ertelemeKismi: false });
    const o = olayKur(AYM, "metin", "aym")!;
    expect(o).toMatchObject({ tur: "aym_iptal", etkilenenler: [] });
    expect(o.bilinmeyenler).toEqual(["duzenleme", "yururluk"]);
  });

  it("okunamayan iptal okunanın yanındaysa okunan aynen kalır, düzenleme bilinmeyendir", () => {
    vi.mocked(iptalleriBul).mockReturnValue({ esasKarar: null, iptaller: [iptal, { ...iptal, adres: null, maddeler: null }], erteleme: "a", ertelemeKismi: false });
    const o = olayKur(AYM, "metin", "aym")!;
    expect(o.etkilenenler).toEqual([iptal]);
    expect(o.bilinmeyenler).toEqual(["duzenleme"]);
  });

  it("erteleme iptallerin bir bölümü içinse alıntılanır ama yürürlük bilinmeyendir", () => {
    vi.mocked(iptalleriBul).mockReturnValue({ esasKarar: null, iptaller: [iptal], erteleme: "Kararın dokuz ay sonra yürürlüğe girmesine", ertelemeKismi: true });
    const o = olayKur(AYM, "metin", "aym")!;
    expect(o.yururluk).toEqual({ gun: null, alinti: "Kararın dokuz ay sonra yürürlüğe girmesine" });
    expect(o.bilinmeyenler).toEqual(["yururluk"]);
  });

  it("metnin kesik olduğu okuyucuya söylenir", () => {
    olayKur(AYM, "metin", "aym");
    expect(iptalleriBul).toHaveBeenLastCalledWith("metin", { tam: true });
    olayKur(AYM, "metin", "aym", { tam: false });
    expect(iptalleriBul).toHaveBeenLastCalledWith("metin", { tam: false });
  });

  it("düzenleme belli, madde değil", () => {
    vi.mocked(iptalleriBul).mockReturnValue({ esasKarar: null, iptaller: [{ ...iptal, maddeler: null }], erteleme: "a", ertelemeKismi: false });
    expect(olayKur(AYM, "metin", "aym")!.bilinmeyenler).toEqual(["madde"]);
  });

  it("metin okunamadıysa ret mi iptal mi bilinmez: olay düşmez, sayısı başlıktan gelir", () => {
    const o = olayKur(AYM, null, "aym")!;
    expect(o).toMatchObject({ tur: "aym_iptal", degistiren: { tur: "aym", no: "E: 2026/901, K: 2026/902" }, etkilenenler: [] });
    expect(o.bilinmeyenler).toEqual(["duzenleme", "metin", "yururluk"]);
    expect(iptalleriBul).not.toHaveBeenCalled();
  });

  it("bireysel başvuru kararı kanun iptal etmez", () => {
    expect(olayKur(kalem("Anayasa Mahkemesinin 1/10/2026 Tarihli ve 2023/99999 Başvuru Numaralı Kararı"), null, "aym")).toBeNull();
  });
});

it("200.000 karakterlik düşmanca başlık ve metin 1 saniyenin altında", () => {
  for (const p of ["5346 Sayılı Kanunda ", "Kanun Hükmünde ", "E: 2026/", "9", " ", "Değişiklik "]) {
    const s = p.repeat(Math.ceil(200_000 / p.length)).slice(0, 200_000);
    const bas = performance.now();
    olayKur(kalem(s), null, "kanun");
    olayKur(kalem(s), null, "aym");
    olayKur(TORBA, s, "kanun");
    expect(performance.now() - bas, JSON.stringify(p)).toBeLessThan(1000);
  }
});
