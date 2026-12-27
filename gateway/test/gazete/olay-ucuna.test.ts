// `olayKur` uçtan uca: `degisiklik.ts`, `yururluk.ts`, `aym.ts` ve `dayanak.ts` gerçek gövdeleriyle. Metinler gerçek kalıpta, uydurma içeriklidir; üye adları uydurmadır.
import { describe, expect, it } from "vitest";

import { olayKur } from "../../src/gazete/olay";
import type { GazeteKalemi } from "../../src/gazete/tipler";

const kalem = (baslik: string): GazeteKalemi => ({ gun: "2026-12-10", mukerrer: null, sira: 4, baslik, resmi_link: "https://ornek.invalid/20261210-4.htm", kaynak_kalemi: null });

describe("Anayasa Mahkemesi", () => {
  const AYM = kalem("Anayasa Mahkemesinin 16/7/2026 Tarihli ve E: 2025/901, K: 2026/902 Sayılı Kararı");
  const karar = (hukum: string): string =>
    [
      "ANAYASA MAHKEMESİ KARARI",
      "Esas Sayısı : 2025/901",
      "Karar Sayısı : 2026/902",
      "Karar Tarihi : 16/7/2026",
      "İTİRAZIN KONUSU: 4/12/2004 tarihli ve 5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin (3) numaralı fıkrasının iptaline karar verilmesi talebidir.",
      "III. ESASIN İNCELENMESİ",
      "1. Başvuru kararında 6100 sayılı Kanun’un 5. maddesine de değinilmiştir.",
      "VI. HÜKÜM",
      hukum,
      "16/7/2026 tarihinde karar verildi.",
      "Başkan",
      "Ayşe ÖRNEK",
    ].join("\n");
  const KURAL = "4/12/2004 tarihli ve 5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin (3) numaralı fıkrasının";

  it("iptal", () => {
    expect(olayKur(AYM, karar(`${KURAL} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE`), "aym")).toEqual({
      id: "rg:2026-12-10/0/4",
      tur: "aym_iptal",
      rg: { gun: "2026-12-10", mukerrer: null, sira: 4, baslik: AYM.baslik, resmi_link: AYM.resmi_link },
      degistiren: { tur: "aym", no: "E: 2025/901, K: 2026/902" },
      etkilenenler: [{ adres: "tr://kanun/5271", ad: "Ceza Muhakemesi Kanunu", maddeler: ["250"], islem: "iptal", butunuyle: false, iliski: "degisen", simdi: null }],
      yururluk: { gun: null, alinti: null },
      bilinmeyenler: ["yururluk"],
    });
  });

  it("ertelenen iptal", () => {
    const o = olayKur(AYM, karar(`A. ${KURAL} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE,\nB. İptal hükmünün, kararın Resmî Gazete’de yayımlanmasından başlayarak dokuz ay sonra yürürlüğe girmesine OYBİRLİĞİYLE`), "aym")!;
    expect(o.yururluk.alinti).toContain("dokuz ay sonra");
    expect(o.bilinmeyenler).toEqual([]);
  });

  it("iptallerin bir bölümü ertelenir: alıntı var, yürürlük yine bilinmeyen", () => {
    const o = olayKur(AYM, karar(`A. ${KURAL} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE,\nB. 251. maddesinin (1) numaralı fıkrasının Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE, iptal hükmünün, kararın Resmî Gazete’de yayımlanmasından başlayarak dokuz ay sonra yürürlüğe girmesine OYBİRLİĞİYLE`), "aym")!;
    expect(o.etkilenenler.length).toBeGreaterThan(0);
    expect(o.yururluk.gun).toBeNull();
    expect(o.yururluk.alinti).toContain("dokuz ay sonra");
    expect(o.bilinmeyenler).toContain("yururluk");
  });

  it("okunamayan iptal okunanın yanında: okunan aynen kalır", () => {
    const o = olayKur(AYM, karar("5271 sayılı Kanun’un;\nA. 250. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,\nB. 251. maddesinde yer alan “…kesin… ibaresinin Anayasa’ya aykırı olduğuna ve İ P T A L İ N E,\nC. 252. maddesindeki …her…” ibaresinin itirazın REDDİNE,"), "aym")!; // B'de açılan tırnak C'de kapanıyor
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/5271", maddeler: ["250"], islem: "iptal" }]);
    expect(o.bilinmeyenler).toContain("duzenleme");
  });

  it("kesik olduğu bilinen karar: okunan iptal yazılır, ret görünen de düşmez", () => {
    const iptal = olayKur(AYM, karar(`${KURAL} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE`), "aym", { tam: false })!;
    expect(iptal.etkilenenler).toMatchObject([{ adres: "tr://kanun/5271", maddeler: ["250"] }]);
    expect(iptal.bilinmeyenler).toEqual(["duzenleme", "metin", "yururluk"]);
    const ret = olayKur(AYM, karar(`${KURAL} Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE`), "aym", { tam: false })!;
    expect(ret).toMatchObject({ tur: "aym_iptal", etkilenenler: [] });
    expect(ret.bilinmeyenler).toContain("duzenleme");
  });

  it("ret kararı ve bireysel başvuru olay değildir", () => {
    expect(olayKur(AYM, karar(`${KURAL} Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE`), "aym")).toBeNull();
    expect(olayKur(kalem("Anayasa Mahkemesinin 1/10/2026 Tarihli ve 2023/99999 Başvuru Numaralı Kararı"), karar("A. Mülkiyet hakkının İHLAL EDİLDİĞİNE,"), "aym")).toBeNull();
    expect(olayKur(kalem("Anayasa Mahkemesinin 1/10/2026 Tarihli ve 2023/99999 Başvuru Numaralı Kararı"), karar("A. Mülkiyet hakkının"), "aym", { tam: false })).toBeNull();
  });

  describe("siyasi parti mali denetim ve kapatma kararı olay değildir", () => {
    const parti = (tur: string, hukum: string): string => ["ANAYASA MAHKEMESİ KARARI", `Esas Sayısı : 2024/12 (${tur})`, "Karar Sayısı : 2026/90", "Karar Tarihi : 16/7/2026", "1. Sentetik Partinin hesapları incelenmiştir.", "V. HÜKÜM", hukum, "16/7/2026 tarihinde karar verildi.", "Başkan", "Ayşe ÖRNEK"].join("\n");
    it.each([
      ["Siyasi Parti Mali Denetimi", "A. Giderlerin 2820 sayılı Siyasi Partiler Kanunu’na uygun olduğuna,\nB. 1.250,00 TL’nin 2820 sayılı Kanun’un 75. maddesi gereğince HAZİNEYE GELİR KAYDEDİLMESİNE,"],
      ["Siyasî Parti - Malî Denetim", "Gelir ve giderlerin 2820 sayılı Siyasi Partiler Kanunu’na uygun OLDUĞUNA"],
      ["Siyasi Parti Kapatma", "Sentetik Partinin 2820 sayılı Kanun’un 101. maddesi gereğince KAPATILMASINA,"],
    ])("%s", (tur, hukum) => {
      const m = parti(tur, hukum);
      expect(olayKur(AYM, m, "aym")).toBeNull();
      expect(olayKur(AYM, m.slice(0, m.indexOf("V. HÜKÜM")), "aym", { tam: false })).toBeNull();
      for (const t of [tur, tur.toLocaleUpperCase("tr")]) expect(olayKur(kalem(`Anayasa Mahkemesinin 16/7/2026 Tarihli ve E: 2024/12 (${t}), K: 2026/90 Sayılı Kararı`), null, "aym")).toBeNull();
    });
    it("parti kanununun iptali ve türü yazmayan karar düşmez", () => {
      expect(olayKur(AYM, karar("2820 sayılı Siyasi Partiler Kanunu’nun 74. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE"), "aym")!.etkilenenler).toMatchObject([{ adres: "tr://kanun/2820", maddeler: ["74"], islem: "iptal" }]);
      expect(olayKur(kalem("Anayasa Mahkemesinin 16/7/2026 Tarihli ve E: 2024/12 (Siyasi Parti Kapatma), K: 2026/90 Sayılı Kararı"), parti("Siyasi Parti Kapatma", `${KURAL} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE`), "aym")!.etkilenenler).toMatchObject([{ adres: "tr://kanun/5271", maddeler: ["250"] }]);
      expect(olayKur(AYM, null, "aym")!.bilinmeyenler).toEqual(["duzenleme", "metin", "yururluk"]);
    });
  });

  it("sonucu okunamayan ret kararı: null kayıt olayda «düzenleme» bilinmeyeni olur", () => {
    const RET = `${KURAL} Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE`;
    for (const [hukum, tam] of [["5271 sayılı Kanun’un 250. maddesi hakkında", true], [`A. ${RET},\nB. 5271 sayılı Kanun’un 251. maddesinin İPT@L1NE OYBİRLİĞİYLE,\nC. 252. maddesinin REDDİNE,`, true], [RET, false]] as const) {
      const o = olayKur(AYM, karar(hukum), "aym", { tam })!;
      expect(o, hukum).toMatchObject({ tur: "aym_iptal", etkilenenler: [] });
      expect(o.bilinmeyenler, hukum).toContain("duzenleme");
    }
  });

  it("hükmüne ulaşmadan kesilen karar: iptal var mı bilinmez, olay düşmez", () => {
    const o = olayKur(AYM, karar("").split("VI. HÜKÜM")[0]!, "aym")!;
    expect(o).toMatchObject({ tur: "aym_iptal", etkilenenler: [] });
    expect(o.bilinmeyenler).toContain("duzenleme");
  });
});

describe("yönetmelik", () => {
  it("değişen yönetmelik ile dayanağı", () => {
    const M =
      "MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan Sentetik Taşıma Yönetmeliğinin 5 inci maddesinin ikinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(2) a”\nMADDE 2 – Bu Yönetmelik yayımı tarihinde yürürlüğe girer.\nMADDE 3 – Bu Yönetmelik hükümlerini Ticaret Bakanı yürütür.";
    const o = olayKur(kalem("Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"), M, "yonetmelik")!;
    expect(o.etkilenenler).toEqual([{ adres: null, ad: "Sentetik Taşıma Yönetmeliği", maddeler: ["5"], islem: "degisti", butunuyle: false, iliski: "degisen", simdi: "(2) a" }]);
    expect(o).toMatchObject({ yururluk: { gun: "2026-12-10", alinti: null }, bilinmeyenler: [] }); // dayanağını yazmaması bu türde olağan
    const dayanakli = olayKur(kalem("Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"), M.replace("MADDE 2 –", "MADDE 2 – Bu Yönetmelik, İmar Kanununa dayanılarak hazırlanmıştır.\nMADDE 3 –"), "yonetmelik")!;
    expect(dayanakli.bilinmeyenler).toEqual(["duzenleme"]);
  });

  it("yeni yönetmelik: dayandığı kanunlar", () => {
    const M =
      "Amaç\nMADDE 1 – (1) Bu Yönetmeliğin amacı denemedir.\nDayanak\nMADDE 2 – (1) Bu Yönetmelik, 7/11/2013 tarihli ve 6502 sayılı Tüketicinin Korunması Hakkında Kanunun 48 inci ve 84 üncü maddelerine dayanılarak hazırlanmıştır.\nMADDE 3 – (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.";
    const o = olayKur(kalem("Sentetik Satış Yönetmeliği"), M, "yonetmelik")!;
    expect(o.etkilenenler).toEqual([{ adres: "tr://kanun/6502", ad: null, maddeler: null, islem: "eklendi", butunuyle: false, iliski: "dayanak", simdi: null }]);
    expect(o.bilinmeyenler).toEqual([]);
  });

  const DAYANAKLI = (dayanak: string, tur = "Yönetmelik"): string => `Amaç\nMADDE 1 – (1) Bu ${tur} denemedir.\nDayanak\nMADDE 2 – ${dayanak}\nYürürlük\nMADDE 3 – (1) Bu ${tur} yayımı tarihinde yürürlüğe girer.`;
  const TURLER = [["yonetmelik", "Sentetik İş Güvenliği Yönetmeliği", "Yönetmelik"], ["teblig", "Sentetik İş Güvenliği Tebliği", "Tebliğ"], ["kurul_karari", "Sentetik Kurulun 1/12/2026 Tarihli ve 2026/9 Sayılı Kararı", "Karar"]] as const;
  it.each(TURLER)("%s: dayanak maddesinin sonraki fıkrasındaki kanun da dayanaktır", (tur, baslik, ad) => {
    const o = olayKur(kalem(baslik), DAYANAKLI(`(1) Bu ${ad}, 6331 sayılı İş Sağlığı ve Güvenliği Kanununun 30 uncu maddesine dayanılarak hazırlanmıştır.\n(2) 4857 sayılı İş Kanununun 77 nci maddesi de bu ${ad}${ad === "Karar" ? "ın" : ad === "Tebliğ" ? "in" : "in"} dayanağıdır.`.replace("Yönetmelikin", "Yönetmeliğin"), ad), tur)!;
    expect(o.etkilenenler.map((e) => [e.adres, e.iliski])).toEqual([["tr://kanun/6331", "dayanak"], ["tr://kanun/4857", "dayanak"]]);
    expect(o.bilinmeyenler).toEqual([]);
  });

  it.each(TURLER)("%s: dayanak yazıyor ama okunamıyorsa olayda görünür", (tur, baslik, ad) => {
    for (const dayanak of [`(1) Bu ${ad}, İmar Kanununun 5 inci maddesine dayanılarak hazırlanmıştır.`, `(1) Bu ${ad}, 6331 sayılı Kanunun 30 uncu maddesi ile İmar Kanununun 5 inci maddesine dayanılarak hazırlanmıştır.`]) expect(olayKur(kalem(baslik), DAYANAKLI(dayanak, ad), tur)!.bilinmeyenler, dayanak).toEqual(["duzenleme"]);
  });

  it("dayanaklardan birinin numarası yazılmamış: okunan kanun yazılır, düzenleme bilinmeyendir", () => {
    const M =
      "Dayanak\nMADDE 2 – (1) Bu Yönetmelik, 7/11/2013 tarihli ve 6502 sayılı Tüketicinin Korunması Hakkında Kanunun 48 inci maddesi ile İmar Kanununun 5 inci maddesine dayanılarak hazırlanmıştır.\nMADDE 3 – (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.";
    const o = olayKur(kalem("Sentetik Satış Yönetmeliği"), M, "yonetmelik")!;
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/6502", iliski: "dayanak" }]);
    expect(o.bilinmeyenler).toEqual(["duzenleme"]);
  });
});

const YUKLEMLER = ["hükme bağlanmıştır", "hüküm altına alınmıştır", "düzenlenmiştir", "belirtilmiştir", "öngörülmüştür", "yer almıştır", "tanımlanmıştır", "yetkili kılınmıştır", "yetki verilmiştir", "sayılmıştır", "istisna edilmiştir", "vergiden müstesna tutulmuştur", "zorunlu tutulmuştur", "ifade edilmiştir", "kurala bağlanmıştır", "açıklanmıştır", "tespit edilmiştir", "belirlenmiştir", "verilmiştir", "bırakılmıştır", "hükmüne yer verilmiştir", "hükmolunmuştur", "tanınmıştır", "getirilmiştir"];

describe("kanunu anlatan tebliğ ve yönetmelik", () => {
  const SON = "\nMADDE 3 – (1) Bu Tebliğ yayımı tarihinde yürürlüğe girer.";

  it.each(YUKLEMLER)("%s: kanun değişen değildir, dayanak kaydı kalır", (yuklem) => {
    for (const kanun of ["213 sayılı Vergi Usul Kanununun mükerrer 257 nci maddesinde, mükelleflerin belge düzenlemesi", "213 sayılı Vergi Usul Kanununun mükerrer 257 nci maddesiyle Bakanlığa bu konuda"]) {
      const yeni = olayKur(kalem("Vergi Usul Kanunu Genel Tebliği (Sıra No: 600)"), `Dayanak\nMADDE 1 – (1) Bu Tebliğ, 213 sayılı Vergi Usul Kanununun mükerrer 257 nci maddesine dayanılarak hazırlanmıştır.\nMADDE 2 – (1) ${kanun} ${yuklem}.${SON}`, "teblig")!;
      expect(yeni.etkilenenler.map((e) => [e.adres, e.iliski])).toEqual([["tr://kanun/213", "dayanak"]]);
      expect(yeni.bilinmeyenler).toEqual([]);
    }
  });

  it("değişen yönetmelik okunamadı, gövdede yalnız kanun anlatılıyor: başlıktaki yönetmelik yazılır", () => {
    const M = "MADDE 1 – (1) 4925 sayılı Karayolu Taşıma Kanununun 5 inci maddesinde taşıma yetkisinin izne bağlı olduğu hükme bağlanmıştır.\nMADDE 2 – (1) Ekli Ek-3 yeni hâliyle yayımlanmıştır.\nMADDE 3 – (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.";
    const o = olayKur(kalem("Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"), M, "yonetmelik")!;
    expect(o.etkilenenler).toMatchObject([{ adres: null, ad: "Sentetik Taşıma Yönetmeliği", maddeler: null, iliski: "degisen" }]);
    expect(o.bilinmeyenler).toEqual(["madde"]);
  });
});

describe("kanunu anlatan cümle hiçbir türde «kanun değişti» yazmaz", () => {
  const TURLER = [
    ["yonetmelik", "Sentetik Satış Yönetmeliği"],
    ["teblig", "Sentetik Genel Tebliği (Sıra No: 600)"],
    ["kurul_karari", "Sentetik Verileri Koruma Kurulunun 1/12/2026 Tarihli ve 2026/9 Sayılı Kararı"],
    ["cb_karari", "Sentetik Tutarların Belirlenmesi Hakkında Karar (Karar Sayısı: 9901)"],
    ["cbk", "Sentetik Kurumun Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 991)"],
  ] as const;
  const degisenler = (tur: (typeof TURLER)[number][0], cumle: string) =>
    olayKur(kalem(TURLER.find(([t]) => t === tur)![1]), `MADDE 1 – (1) ${cumle}\nMADDE 2 – (1) Bu metin yayımı tarihinde yürürlüğe girer.`, tur)!
      .etkilenenler.filter((e) => e.iliski === "degisen")
      .map((e) => [e.adres, e.maddeler]);

  it.each(TURLER.flatMap(([tur]) => YUKLEMLER.map((y) => [tur, y] as const)))("%s: %s", (tur, yuklem) => {
    for (const kanun of ["6698 sayılı Kişisel Verilerin Korunması Kanununun 12 nci maddesinin birinci fıkrasında, veri sorumlusunun yükümlülüğü", "213 sayılı Vergi Usul Kanununun mükerrer 257 nci maddesiyle Bakanlığa bu konuda"]) expect(degisenler(tur, `${kanun} ${yuklem}.`)).toEqual([]);
  });

  const OTV = "6/6/2002 tarihli ve 4760 sayılı Özel Tüketim Vergisi Kanununa ekli (II) sayılı listede yer alan 87.03 G.T.İ.P. numaralı malların vergi oranı";
  const CETVEL = [["tr://kanun/4760", ["ek cetvel"]]];
  it.each([
    ["şeklinde değiştirilmiştir", `${OTV} “%50” şeklinde değiştirilmiştir.`, CETVEL],
    ["yeniden belirlenmiştir", `${OTV} yeniden belirlenmiştir.`, CETVEL],
    ["yeniden tespit edilmiştir", `${OTV} yeniden tespit edilmiştir.`, CETVEL],
    ["şekline getirilmiştir", `${OTV} “%50” şekline getirilmiştir.`, CETVEL],
    ["aşağıdaki şekilde tespit edilmiştir", "193 sayılı Gelir Vergisi Kanununun 94 üncü maddesinde yer alan oranlar aşağıdaki şekilde tespit edilmiştir.", [["tr://kanun/193", ["94"]]]],
    ["indirilmiştir", "193 sayılı Gelir Vergisi Kanununun 94 üncü maddesinde yer alan oran %15’e indirilmiştir.", [["tr://kanun/193", ["94"]]]],
    ["tanınmayan yüklem", "193 sayılı Gelir Vergisi Kanununun 94 üncü maddesinde yer alan oranlar kaynaştırılmıştır.", [["tr://kanun/193", null]]],
  ])("Cumhurbaşkanı kararı ve kararnamesi kanunu açık sözle değiştirir, öbürleri değiştiremez: %s", (_, cumle, beklenen) => {
    expect(degisenler("cb_karari", cumle)).toEqual(beklenen);
    expect(degisenler("cbk", cumle)).toEqual(beklenen);
    for (const tur of ["yonetmelik", "teblig", "kurul_karari"] as const) expect(degisenler(tur, cumle)).toEqual([]);
  });

  it("kurul kararı değiştirdiği tebliği yazar", () => {
    expect(degisenler("kurul_karari", "Sentetik Genel Tebliğinin 5 inci maddesi yürürlükten kaldırılmıştır.")).toEqual([[null, ["5"]]]);
  });

  it("kanunun kendi metninde anlatım listesi dardır: tanınmayan yüklem susmaz", () => {
    const o = olayKur(kalem("9901 Deneme Kanunu"), "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinde yer alan tutar iki katına getirilmiştir.\nMADDE 2 – Bu Kanun yayımı tarihinde yürürlüğe girer.", "kanun")!;
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/5510", iliski: "degisen" }]);
  });
});

describe("kanunun verdiği yetkiyle belirleyen karar o kanunu dayanak yazar", () => {
  const kararla = (cumle: string, { baslik = "Sentetik Tevkifat Oranlarının Belirlenmesi Hakkında Karar (Karar Sayısı: 9901)", tur = "cb_karari" }: { baslik?: string; tur?: "cb_karari" | "cbk" | "kurul_karari" } = {}) => {
    const o = olayKur(kalem(baslik), `MADDE 1 – (1) ${cumle}\nMADDE 2 – (1) Bu Karar yayımı tarihinde yürürlüğe girer.`, tur)!;
    return { kayitlar: o.etkilenenler.map((e) => [e.adres ?? e.ad, e.iliski, e.maddeler]), bilinmeyenler: o.bilinmeyenler };
  };
  const GVK = [["tr://kanun/193", "dayanak", null]];

  it.each([
    ["olarak tespit edilmiştir", "193 sayılı Gelir Vergisi Kanununun geçici 67 nci maddesinde yer alan oran %10 olarak tespit edilmiştir.", GVK],
    ["olarak belirlenmiştir", "193 sayılı Gelir Vergisi Kanununun geçici 67 nci maddesinde yer alan oran %10 olarak belirlenmiştir.", GVK],
    ["maddesi uyarınca", "193 sayılı Gelir Vergisi Kanununun 94 üncü maddesi uyarınca yapılacak tevkifatın oranı %10 olarak belirlenmiştir.", GVK],
    ["ekli liste", "4760 sayılı Özel Tüketim Vergisi Kanununa ekli (II) sayılı listede yer alan malların vergi oranı %50 olarak tespit edilmiştir.", [["tr://kanun/4760", "dayanak", null]]],
    ["iki kanun, biri iki kez", "193 sayılı Gelir Vergisi Kanununun 94 üncü maddesi ile 5520 sayılı Kurumlar Vergisi Kanununun 15 inci maddesinde yer alan oranlar %10 olarak belirlenmiştir. 193 sayılı Kanunun 95 inci maddesindeki süre bir ay olarak tespit edilmiştir.", [["tr://kanun/193", "dayanak", null], ["tr://kanun/5520", "dayanak", null]]],
    ["aynı Kanun", "193 sayılı Gelir Vergisi Kanununun 94 üncü maddesinde yer alan oran indirilmiştir. Aynı Kanunun 95 inci maddesindeki süre bir ay olarak belirlenmiştir.", [["tr://kanun/193", "degisen", ["94"]]]],
    ["aynı Kanun, önceki cümlede yalnız anlatılan", "213 sayılı Vergi Usul Kanununun 5 inci maddesinde usul hükme bağlanmıştır. Aynı Kanunun 6 ncı maddesindeki oran %10 olarak belirlenmiştir.", [["tr://kanun/213", "dayanak", null]]],
    ["değiştiren kanun yazılmaz", "7392 sayılı Kanunun 3 üncü maddesiyle değişik 193 sayılı Kanunun 94 üncü maddesindeki oran %10 olarak belirlenmiştir.", GVK],
    ["maddesi anılmayan ve araç olan kanun yazılmaz", "7392 sayılı Kanunla kurulan birimler için 193 sayılı Kanunun 94 üncü maddesindeki oran %10 olarak belirlenmiştir.", GVK],
    ["önceki cümlenin kanunu yazılmaz", "213 sayılı Vergi Usul Kanununun 5 inci maddesinde usul hükme bağlanmıştır. Uygulanacak oran %10 olarak belirlenmiştir.", []],
    ["öbür anlatım yüklemleri", "213 sayılı Vergi Usul Kanununun 5 inci maddesinde usul hükme bağlanmıştır.", []],
    ["yönetmelik dayanak değildir", "Sentetik Satış Yönetmeliğinin 5 inci maddesinde yer alan oran %10 olarak belirlenmiştir.", []],
  ])("%s", (_, cumle, beklenen) => {
    expect(kararla(cumle)).toEqual({ kayitlar: beklenen, bilinmeyenler: [] });
  });

  it("başlık değişiklik diyorsa ve kararnamede yazılmaz", () => {
    const cumle = "193 sayılı Gelir Vergisi Kanununun 94 üncü maddesinde yer alan oran %10 olarak belirlenmiştir.";
    expect(kararla(cumle, { baslik: "Sentetik Tevkifat Kararında Değişiklik Yapılmasına Dair Karar (Karar Sayısı: 9902)" })).toEqual({ kayitlar: [], bilinmeyenler: ["duzenleme"] });
    expect(kararla(cumle, { baslik: "Sentetik Kurumun Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 991)", tur: "cbk" }).kayitlar).toEqual([]);
  });

  const dayanak = (...nolar: string[]) => nolar.map((no) => [`tr://kanun/${no}`, "dayanak", null]);
  it.each([
    ["gereğince", "Ekli Kararın yürürlüğe konulmasına, 3065 sayılı Katma Değer Vergisi Kanununun 28 inci maddesi gereğince karar verilmiştir.", dayanak("3065")],
    ["uyarınca, araya söz giriyor", "6698 sayılı Kişisel Verilerin Korunması Kanununun 15 inci maddesinin (5) numaralı fıkrası uyarınca, veri sorumlusu hakkında işlem yapılmasına oybirliğiyle karar verilmiştir.", dayanak("6698")],
    ["hükmüne göre", "5411 sayılı Bankacılık Kanununun 93 üncü maddesi hükmüne göre ekli Kararın yürürlüğe konulmasına karar verilmiştir.", dayanak("5411")],
    ["hükümleri uyarınca", "5411 sayılı Bankacılık Kanununun 93 üncü ve 95 inci maddeleri hükümleri uyarınca karar verilmiştir.", dayanak("5411")],
    ["birden çok kanun", "Ekli Kararın yürürlüğe konulmasına, 25/10/1984 tarihli ve 3065 sayılı Katma Değer Vergisi Kanununun 28 inci maddesi, 6/6/2002 tarihli ve 4760 sayılı Özel Tüketim Vergisi Kanununun 12 nci maddesinin (2) numaralı fıkrası ile 193 sayılı Gelir Vergisi Kanununun geçici 67 nci maddesi gereğince karar verilmiştir.", dayanak("3065", "4760", "193")],
    ["ortak «maddeleri»", "193 sayılı Kanunun 94 üncü ve 5520 sayılı Kanunun 15 inci ve 30 uncu maddeleri gereğince karar verilmiştir.", dayanak("193", "5520")],
    ["kanun hükmünde kararname", "375 sayılı Kanun Hükmünde Kararnamenin ek 10 uncu maddesi ve geçici 5 inci maddesi uyarınca karar verilmiştir.", [["tr://khk/375", "dayanak", null]]],
    ["iki ayrı gerekçe", "5411 sayılı Bankacılık Kanununun 93 üncü maddesi uyarınca yapılan başvurunun 6102 sayılı Türk Ticaret Kanununun 5 inci maddesi gereğince kabulüne karar verilmiştir.", dayanak("5411", "6102")],
    ["gerekçe olmayan kanun", "6102 sayılı Türk Ticaret Kanununun 5 inci maddesinde sayılan şirkete, 5411 sayılı Bankacılık Kanununun 10 uncu maddesi uyarınca izin verilmesine karar verilmiştir.", dayanak("5411")],
    ["değiştiren kanun", "7392 sayılı Kanunun 3 üncü maddesiyle değişik 6502 sayılı Kanunun 84 üncü maddesi uyarınca karar verilmiştir.", dayanak("6502")],
    ["maddesiz kanun", "Grevin ertelenmesine, 6356 sayılı Sendikalar ve Toplu İş Sözleşmesi Kanunu gereğince karar verilmiştir.", dayanak("6356")],
    ["maddesiz kanun, yalnız numara, öbürü maddeli", "6356 sayılı Kanun ile 5411 sayılı Bankacılık Kanununun 93 üncü maddesi uyarınca karar verilmiştir.", dayanak("6356", "5411")],
    ["karar alınmıştır", "6446 sayılı Elektrik Piyasası Kanununun 5 inci maddesi uyarınca tarifelerin onaylanmasına ilişkin aşağıdaki karar alınmıştır.", dayanak("6446")],
    ["istinaden", "Ekli Kararın yürürlüğe konulmasına, 6446 sayılı Elektrik Piyasası Kanununun 5 inci maddesine istinaden karar verilmiştir.", dayanak("6446")],
    ["verdiği yetkiye dayanılarak", "Ekli Kararın yürürlüğe konulmasına, 193 sayılı Gelir Vergisi Kanununun 94 üncü maddesinin verdiği yetkiye dayanılarak karar verilmiştir.", dayanak("193")],
    ["araç olan maddesiz kanun", "7392 sayılı Kanunla kurulan birimin 5411 sayılı Bankacılık Kanununun 93 üncü maddesi uyarınca yetkilendirilmesine karar verilmiştir.", dayanak("5411")],
    ["karar yok", "6698 sayılı Kişisel Verilerin Korunması Kanununun 15 inci maddesi uyarınca inceleme yapılmıştır.", []],
    ["karar başka cümlede", "6698 sayılı Kişisel Verilerin Korunması Kanununun 15 inci maddesi uyarınca inceleme yapılmıştır. Başvurunun reddine karar verilmiştir.", []],
    ["yürürlükten kaldırma", "Sentetik Kararın yürürlükten kaldırılmasına, 3065 sayılı Katma Değer Vergisi Kanununun 28 inci maddesi gereğince karar verilmiştir.", dayanak("3065")],
  ])("karar verilmiştir: %s", (_, cumle, beklenen) => {
    for (const tur of ["cb_karari", "kurul_karari"] as const) expect(kararla(cumle, { tur }).kayitlar.filter(([ad]) => ad !== "Sentetik Karar"), tur).toEqual(beklenen);
    expect(kararla(cumle, { tur: "cbk" }).kayitlar.filter(([, iliski]) => iliski === "dayanak")).toEqual([]);
  });

  it.each(YUKLEMLER)("önce anlatılan kanun dayanak olarak kaybolmaz: %s", (yuklem) => {
    const cumle = `6698 sayılı Kişisel Verilerin Korunması Kanununun 12 nci maddesinde bu yükümlülük ${yuklem}. Anılan Kanunun 15 inci maddesi uyarınca ilke kararı alınmasına oy birliğiyle karar verilmiştir.`;
    for (const tur of ["cb_karari", "kurul_karari"] as const) expect(kararla(cumle, { tur, baslik: "Sentetik Kurulun 1/12/2026 Tarihli ve 2026/9 Sayılı Kararı" }).kayitlar, tur).toEqual(dayanak("6698"));
  });

  it("karar verilmiştir: başlık değişiklik dese de dayanak yazılır, başlıktaki kanun değişen kalır", () => {
    const cumle = "Ekli Kararın yürürlüğe konulmasına, 4760 sayılı Özel Tüketim Vergisi Kanununun 12 nci maddesi ile 3065 sayılı Kanunun 28 inci maddesi gereğince karar verilmiştir.";
    expect(kararla(cumle, { baslik: "Sentetik Oranların Tespitine İlişkin Kararda Değişiklik Yapılmasına Dair Karar (Karar Sayısı: 9903)" }).kayitlar.filter(([, iliski]) => iliski === "dayanak")).toEqual(dayanak("4760", "3065"));
    expect(kararla(cumle, { baslik: "4760 Sayılı Özel Tüketim Vergisi Kanununa Ekli Listede Değişiklik Yapılması Hakkında Karar (Karar Sayısı: 9904)" })).toEqual({ kayitlar: [["tr://kanun/4760", "degisen", null], ...dayanak("3065")], bilinmeyenler: ["madde"] });
  });

  describe("karar başka bir kararı değiştiriyor: maddesi giriş cümlesindeki kanuna yazılmaz", () => {
    const GIRIS = "Karar Sayısı: 9905\nSentetik Mallara Uygulanacak Vergi Oranlarının Tespitine İlişkin Kararda Değişiklik Yapılmasına Dair ekli Kararın yürürlüğe konulmasına, 3065 sayılı Katma Değer Vergisi Kanununun 28 inci maddesi gereğince karar verilmiştir.\n";
    const ISLEM = " 1 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) a”";
    const oku = (metin: string) =>
      (["cb_karari", "kurul_karari"] as const).map((tur) => {
        const o = olayKur(kalem("Sentetik Karar (Karar Sayısı: 9905)"), `${metin}\nMADDE 9- Bu Karar yayımı tarihinde yürürlüğe girer.`, tur)!;
        return { kayitlar: o.etkilenenler.map((e) => [e.adres ?? e.ad, e.iliski, e.maddeler]), bilinmeyenler: o.bilinmeyenler };
      });
    it.each([
      ["numarası ve adı", `MADDE 1- 24/12/2007 tarihli ve 2007/99999 sayılı Sentetik Kararın${ISLEM}`, [["2007/99999 sayılı Sentetik Karar", "degisen", ["1"]]], []],
      ["uzun ad", `MADDE 1- 24/12/2007 tarihli ve 2007/99999 sayılı Sentetik Mallara Uygulanacak Vergi Oranlarının Tespitine İlişkin Kararın${ISLEM}`, [["2007/99999 sayılı Sentetik Mallara Uygulanacak Vergi Oranlarının Tespitine İlişkin Karar", "degisen", ["1"]]], []],
      ["yalnız adı", `MADDE 1- Sentetik Vergi Oranlarının Tespitine İlişkin Kararın${ISLEM}`, [["Sentetik Vergi Oranlarının Tespitine İlişkin Karar", "degisen", ["1"]]], []],
      ["Bakanlar Kurulu Kararı ile yürürlüğe konulan", `MADDE 1- 24/12/2007 tarihli ve 2007/99999 sayılı Bakanlar Kurulu Kararı ile yürürlüğe konulan Sentetik Vergi Oranlarının Tespitine İlişkin Kararın${ISLEM}`, [["Sentetik Vergi Oranlarının Tespitine İlişkin Karar", "degisen", ["1"]]], []],
      ["Cumhurbaşkanı Kararı eki", `MADDE 1- 24/12/2020 tarihli ve 3350 sayılı Cumhurbaşkanı Kararı eki Sentetik Vergi Oranlarının Tespitine İlişkin Kararın${ISLEM}`, [["Sentetik Vergi Oranlarının Tespitine İlişkin Karar", "degisen", ["1"]]], []],
      ["aynı Kararın", `MADDE 1- 2007/99999 sayılı Sentetik Kararın${ISLEM}\nMADDE 2- Aynı Kararın 5 inci maddesi yürürlükten kaldırılmıştır.`, [["2007/99999 sayılı Sentetik Karar", "degisen", ["1"]], ["2007/99999 sayılı Sentetik Karar", "degisen", ["5"]]], []],
      ["girişte adı yazan karar", `MADDE 1- Yukarıda sözü geçen kararın${ISLEM}`, [["Sentetik Mallara Uygulanacak Vergi Oranlarının Tespitine İlişkin Karar", "degisen", ["1"]]], []],
    ])("%s", (_, maddeler, kayitlar, bilinmeyenler) => {
      for (const o of oku(GIRIS + maddeler)) expect(o).toEqual({ kayitlar: [...kayitlar, ["tr://kanun/3065", "dayanak", null]], bilinmeyenler });
    });
    it("adı hiç yazmayan karar: kanuna yazılmaz, bilinmeyendir", () => {
      for (const o of oku(`Ekli Kararın yürürlüğe konulmasına, 3065 sayılı Katma Değer Vergisi Kanununun 28 inci maddesi gereğince karar verilmiştir.\nMADDE 1- Eski kararın${ISLEM}`)) expect(o).toEqual({ kayitlar: [["tr://kanun/3065", "dayanak", null]], bilinmeyenler: ["duzenleme"] });
    });
    it("belge başlığı düzenleme değildir", () => {
      for (const o of oku(`CUMHURBAŞKANI KARARI\n${GIRIS}MADDE 1- 2007/99999 sayılı Sentetik Kararın${ISLEM}`)) expect(o.kayitlar).toEqual([["2007/99999 sayılı Sentetik Karar", "degisen", ["1"]], ["tr://kanun/3065", "dayanak", null]]);
    });
    it("bu Kararın maddesi değişen değildir", () => {
      for (const o of oku(`${GIRIS}MADDE 1- Bu Kararın 5 inci maddesinde yer alan oranlar uygulanır.`)) expect(o.kayitlar).toEqual([["tr://kanun/3065", "dayanak", null]]);
    });
  });

  it("kurul kararı: iki yoldan okunan dayanak bir kez yazılır", () => {
    const cumle = "Bu Karar, 6446 sayılı Elektrik Piyasası Kanununun 5 inci maddesine dayanılarak hazırlanmıştır. Uygulanmasına 6446 sayılı Kanunun 17 nci maddesi uyarınca karar verilmiştir.";
    expect(kararla(cumle, { tur: "kurul_karari" }).kayitlar).toEqual(dayanak("6446"));
  });

  it("kurul kararı: okunabilen dayanak yazılır, okunamayan bilinmeyen üretmez", () => {
    const kurul = { baslik: "Sentetik Piyasa Kurulunun 1/12/2026 Tarihli ve 2026/9 Sayılı Kararı", tur: "kurul_karari" } as const;
    expect(kararla("Bu Karar, 6446 sayılı Elektrik Piyasası Kanununun 5 inci maddesine dayanılarak hazırlanmıştır.", kurul)).toEqual({ kayitlar: [["tr://kanun/6446", "dayanak", null]], bilinmeyenler: [] });
    expect(kararla("6698 sayılı Kişisel Verilerin Korunması Kanununun 12 nci maddesinde yükümlülük hükme bağlanmıştır.", kurul)).toEqual({ kayitlar: [], bilinmeyenler: [] });
    expect(kararla("Bu Karar, 6446 sayılı Elektrik Piyasası Kanununun 5 inci maddesi ile İmar Kanununun 7 nci maddesine dayanılarak hazırlanmıştır.", kurul)).toEqual({ kayitlar: [["tr://kanun/6446", "dayanak", null]], bilinmeyenler: ["duzenleme"] });
  });
});

describe("başlıkla gövde aynı yönetmeliği ayrı yazıyor", () => {
  it.each([
    ["Millî Eğitim Bakanlığı Sınav Yönetmeliğinde", "Milli Eğitim Bakanlığı Sınav Yönetmeliğinin"],
    ["MİLLÎ EĞİTİM BAKANLIĞI SINAV YÖNETMELİĞİNDE", "Milli Eğitim Bakanlığı Sınav Yönetmeliğinin"],
    ["Mali Kâr Dağıtım Yönetmeliğinde", "Malî Kar Dağıtım Yönetmeliğinin"],
    ["Resmî Usûl Yönetmeliğinde", "Resmi Usul Yönetmeliğinin"],
  ])("%s / %s", (baslikta, govdede) => {
    const o = olayKur(kalem(`${baslikta} Değişiklik Yapılmasına Dair Yönetmelik`), `MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan ${govdede} 5 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 2 – Bu Yönetmelik yayımı tarihinde yürürlüğe girer.`, "yonetmelik")!;
    expect(o.etkilenenler).toMatchObject([{ adres: null, maddeler: ["5"], islem: "kaldirildi", iliski: "degisen" }]);
    expect(o.etkilenenler).toHaveLength(1);
    expect(o.bilinmeyenler).toEqual([]);
  });
});

describe("dayanağı yazılı değişiklik susmaz", () => {
  const D = "6502 sayılı Kanunun 84 üncü maddesi";
  const B = `MADDE 2 – Bu Yönetmelik, ${D}`;
  it.each([
    ["hükümlerine istinaden", "MADDE 2 – Bu Yönetmelik, 6502 sayılı Kanunun 5 inci maddesi hükümlerine istinaden hazırlanmıştır."],
    ["verdiği yetkiye dayanılarak", `${B}nin verdiği yetkiye dayanılarak hazırlanmıştır.`],
    ["verdiği yetkiyle", `${B}nin verdiği yetkiyle hazırlanmıştır.`],
    ["yetki kullanılarak", `${B}nin Bakanlığa verdiği yetki kullanılarak çıkarılmıştır.`],
    ["yetkiye binaen", "MADDE 2 – Bu Yönetmelik, 6502 sayılı Kanunun verdiği yetkiye binaen hazırlanmıştır."],
    ["uyarınca, virgülle", `${B} uyarınca, Ticaret Bakanlığınca hazırlanmıştır.`],
    ["uyarınca, arada noktalı tarih", `${B} uyarınca ve 10.7.2018 tarihli 1 sayılı Cumhurbaşkanlığı Kararnamesi de dikkate alınarak hazırlanmıştır.`],
    ["uyarınca, arada on iki söz", `${B} uyarınca ilgili kamu kurum ve kuruluşları ile meslek örgütlerinin görüşleri alınmak suretiyle Bakanlıkça hazırlanmıştır.`],
    ["dayalı olarak", `${B}ne dayalı olarak hazırlanmıştır.`],
    ["dayanmaktadır", `${B}ne dayanmaktadır.`],
    ["dayanır", `${B}ne dayanır.`],
    ["doğrultusunda", `${B} doğrultusunda hazırlanmıştır.`],
    ["hükmüne göre düzenlenmiştir", `${B} hükmüne göre düzenlenmiştir.`],
    ["uyarınca belirlenmiştir", `MADDE 2 – Bu Yönetmelikteki usul ve esaslar ${D} uyarınca belirlenmiştir.`],
    ["yürürlüğe konulmuştur", `MADDE 2 – Bu Yönetmelik ${D} uyarınca yürürlüğe konulmuştur.`],
    ["tiresiz satır kırığı", `${B}ne dayanı\nlarak hazırlanmıştır.`],
    ["bölünmüş sözcük", `${B}ne da yanılarak hazırlanmıştır.`],
    ["ayrık harfli başlık", `D A Y A N A K\nMADDE 2 – (1) Bu Yönetmeliğin hukuki temeli ${D}dir.`],
    ["ayrık harf", `${B}ne d a y a n ı l a r a k hazırlanmıştır.`],
    ["büyük harf", "MADDE 2 – BU YÖNETMELİK, 6502 SAYILI KANUNUN 84 ÜNCÜ MADDESİNE İSTİNADEN HAZIRLANMIŞTIR."],
    ["ASCII büyük harf", "MADDE 2 – BU YÖNETMELIK, IMAR KANUNUNA DAYANILARAK HAZIRLANMISTIR."],
    ["başlangıç sözü", `${D}nin verdiği yetkiye istinaden aşağıdaki değişiklikler yapılmıştır.`],
    ["yumuşak tire", `${B}ne dayanı\u00adlarak hazırlanmıştır.`],
    ["bölünmez boşluk", `${B}\u00a0uyarınca\u00a0hazırlanmıştır.`],
    ["dayanak maddesi değişir", `MADDE 2 – Aynı Yönetmeliğin 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 3 – (1) Bu Yönetmelik, ${D}ne dayanılarak hazırlanmıştır.”`],
  ])("%s", (_, soz) => {
    const M = `MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan Sentetik Taşıma Yönetmeliğinin 5 inci maddesi yürürlükten kaldırılmıştır.\n${soz}\nMADDE 3 – Bu Yönetmelik yayımı tarihinde yürürlüğe girer.\nMADDE 4 – Bu Yönetmelik hükümlerini Ticaret Bakanı yürütür.`;
    for (const [baslik, tur] of [["Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", "yonetmelik"], ["Sentetik Genel Tebliğinde Değişiklik Yapılmasına Dair Tebliğ", "teblig"]] as const) {
      const o = olayKur(kalem(baslik), M, tur)!;
      expect(o.etkilenenler.some((e) => e.iliski === "dayanak") || o.bilinmeyenler.includes("duzenleme"), tur).toBe(true);
      expect(o.etkilenenler.some((e) => e.iliski === "degisen" && e.adres !== null)).toBe(false);
    }
  });
});

describe("torba kanun", () => {
  const TORBA = kalem("9901 Deneme Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun");

  it("bütün kollar bir arada", () => {
    const M = [
      "Kanun No. 9901 Kabul Tarihi: 5/12/2026",
      "MADDE 1 – 6/6/2002 tarihli ve 4760 sayılı Özel Tüketim Vergisi Kanununun;\na) 7 nci maddesi yürürlükten kaldırılmıştır.\nb) Eki (II) sayılı listenin 87.03 G.T.İ.P. numaralı sırası yürürlükten kaldırılmıştır.",
      "MADDE 2 – 27/6/1989 tarihli ve 399 sayılı Kamu İktisadi Teşebbüsleri Personel Rejiminin Düzenlenmesi ve 233 sayılı Kanun Hükmünde Kararnamenin Bazı Maddelerinin Yürürlükten Kaldırılmasına Dair Kanun Hükmünde Kararnamenin 5 inci maddesi yürürlükten kaldırılmıştır.",
      "MADDE 3 – 5510 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 99 – (1) 6331 sayılı Kanunun 3 üncü maddesi uygulanmaz.”",
      "MADDE 4 – 5510 sayılı Kanunun 7 nci maddesi kaynaştırılmıştır.",
      "MADDE 5 – (1) Ekli (1) sayılı listede yer alan kişiler kamu görevinden çıkarılmıştır.",
      "MADDE 6 – (1) Bu Kanunun;\na) 3 üncü maddesiyle 5510 sayılı Kanuna eklenen geçici 99 uncu maddesi 1/1/2027 tarihinde,\nb) Diğer maddeleri yayımı tarihinde,\nyürürlüğe girer.",
      "MADDE 7 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
    ].join("\n");
    const o = olayKur(TORBA, M, "kanun")!;
    expect(o.degistiren).toEqual({ tur: "kanun", no: "9901" });
    expect(o.etkilenenler.map((e) => [e.adres, e.maddeler, e.islem, e.butunuyle])).toEqual([
      ["tr://kanun/4760", ["7"], "kaldirildi", false],
      ["tr://kanun/4760", ["ek cetvel"], "degisti", false],
      ["tr://khk/399", ["5"], "kaldirildi", false],
      ["tr://kanun/5510", ["geçici 99"], "eklendi", false],
      ["tr://kanun/5510", null, "degisti", false],
    ]);
    expect(o.yururluk.gun).toBeNull();
    expect(o.yururluk.alinti).toContain("1/1/2027 tarihinde");
    expect(o.bilinmeyenler).toEqual(["madde"]);
  });

  it("yeni metnin başlığında yazan madde olayda sessiz kalmaz", () => {
    const SON = "\nMADDE 2 – Bu Kanun yayımı tarihinde yürürlüğe girer.";
    const ekli = olayKur(TORBA, `MADDE 1 – 2809 sayılı Kanuna aşağıdaki ek madde ve ona mahsus ekli (2) sayılı liste eklenmiştir.\n“EK MADDE 210 – Kadrolar ihdas edilmiştir.”${SON}`, "kanun")!;
    expect(ekli.etkilenenler.map((e) => [e.adres, e.maddeler])).toEqual([["tr://kanun/2809", ["ek cetvel"]], ["tr://kanun/2809", ["ek 210"]]]);
    expect(ekli.bilinmeyenler).toEqual([]);
    const belirsiz = olayKur(TORBA, `MADDE 1 – 5237 sayılı Kanunun 5 inci maddesi ve 6100 sayılı Kanunun 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 5 – a”\n“MADDE 3 – b”\n“MADDE 8 – c”${SON}`, "kanun")!;
    expect(belirsiz.bilinmeyenler).toEqual(["madde"]);
  });

  it("bütünüyle kaldırıldığı kuşkulu kanunun maddesi bilinmeyendir", () => {
    const o = olayKur(TORBA, "MADDE 1 – 29/4/1969 tarihli ve 4321 sayılı Deneme Ofisi Kanunu ile kurulan Genel Müdürlük kaldırılmıştır.\nMADDE 2 – Bu Kanun yayımı tarihinde yürürlüğe girer.", "kanun")!;
    expect(o.etkilenenler).toMatchObject([{ adres: "tr://kanun/4321", maddeler: null, butunuyle: false }]);
    expect(o.bilinmeyenler).toEqual(["madde"]);
  });
});
