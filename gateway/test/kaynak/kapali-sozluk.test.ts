// Kapalı sözlük süzgecinin kurumdan bağımsız yüzü: sözlük biçimi ve seçenekler. Kuralların kendisi gerçek sözlükle `reklam-gerekce.test.ts`tedir. Sözlük küçük ve elle yazılmıştır, adlar UYDURMADIR.

import { describe, expect, test } from "vitest";

import { metniDuzenle, suzgecKur, type HamSozluk } from "../../src/kaynak/kapali-sozluk";

const SOZLUK: HamSozluk = {
  olagan: "başvurunun davacı davalı eden hakkında ilk karar kabul kira reddine tarafından ve verildi",
  belirsiz: "deniz uzun",
  obekler: ["Uyuşmazlık Mahkemesi", "Kanun+", "Bölge İdare Mahkemesi+", "söz konusu"],
};

test("yalnız verilen sözlüğün sözcükleri görünür; başka sözlük başka sonuç verir", () => {
  const metin = "Uyuşmazlık Mahkemesi davacı Örnekad Uydurmasoy hakkında 2247 sayılı Kanun’un 14 üncü maddesi";
  expect(suzgecKur(SOZLUK)(metin)).toBe("Uyuşmazlık Mahkemesi davacı […] hakkında 2247 […] Kanun’un 14 üncü […]");
  expect(suzgecKur({ ...SOZLUK, olagan: `${SOZLUK.olagan} sayılı maddesi` })(metin)).toBe("Uyuşmazlık Mahkemesi davacı […] hakkında 2247 sayılı Kanun’un 14 üncü maddesi");
  expect(suzgecKur({ olagan: "", belirsiz: "", obekler: [] })(metin)).toBe("[…] 2247 […] 14 üncü […]");
});

test("metni kendi düzenler: önceden düzenlenmiş olması gerekmez, ikinci kez düzenlemek bir şey değiştirmez", () => {
  const suz = suzgecKur(SOZLUK);
  const metin = "baş\u00ADvurunun  redd\u200Bine\r\nka\u0301rar \uE000 ''kira'' verildi";
  expect(suz(metin)).toBe("başvurunun reddine\n[…] [alıntı] verildi");
  expect(suz(metniDuzenle(metin))).toBe(suz(metin));
  expect(metniDuzenle(metniDuzenle(metin))).toBe(metniDuzenle(metin));
});

describe("seçenekler", () => {
  const ACIK = "davacı “kira karar\nHüküm: başvurunun reddine";

  test("kendiSozu: kapanmamış tırnak belgenin kendi sözünde biter; verilmezse sona kadar gizler", () => {
    expect(suzgecKur(SOZLUK)(ACIK)).toBe("davacı [alıntı]");
    expect(suzgecKur(SOZLUK, { kendiSozu: /\nHüküm:/g })(ACIK)).toBe("davacı [alıntı]\n[…]: başvurunun reddine");
  });

  test("alintiyiGizle: false ise tırnak içi de sözcük sözcük süzülür, ad yine görünmez", () => {
    const metin = "davalı “kira Uydurmasoy hakkında” karar";
    expect(suzgecKur(SOZLUK)(metin)).toBe("davalı [alıntı] karar");
    expect(suzgecKur(SOZLUK, { alintiyiGizle: false })(metin)).toBe("davalı “kira […] hakkında” karar");
  });

  test("kisiSozleri: yanındaki belirsiz sözcük ad sayılır, ekli biçimi de", () => {
    const [duz, ekli] = ["davacı deniz hakkında", "davalının deniz hakkında"];
    const genis = { ...SOZLUK, olagan: `${SOZLUK.olagan} davalının` };
    expect([duz, ekli].map(suzgecKur(genis))).toEqual([duz, ekli]);
    expect([duz, ekli].map(suzgecKur(genis, { kisiSozleri: ["davacı", "davalı"] }))).toEqual(["davacı […] hakkında", "davalının […] hakkında"]);
    expect(suzgecKur(genis, { kisiSozleri: ["davacı"] })("deniz hanım hakkında")).toBe("[…] hakkında"); // genel hitap yine bilinir
  });

  describe("koru: çağıranın sakladığı yazım olduğu gibi kalır, çevresi yine süzülür", () => {
    const koru = (m: string, sakla: (yazi: string) => string): string => m.replace(/II-15\.1|(?<!\p{L})AŞ(?!\p{L})|[0-9]{1,3}(?:\.[0-9]{3})+/gu, sakla);
    const suz = suzgecKur(SOZLUK, { koru });

    test("sözlükte olmayan yazım, gizli sözün ardında da görünür", () => {
      expect(suz("Örnekad Uydurmasoy Holding AŞ hakkında II-15.1 karar")).toBe("[…] AŞ hakkında II-15.1 karar");
      expect(suz("Örnek AŞ’nin 1.000.000.000 kira ve 2.500.000 kira")).toBe("[…] AŞ’[…] 1.000.000.000 kira ve 2.500.000 kira");
      expect(suzgecKur(SOZLUK)("Örnek AŞ hakkında 1.000.000.000 karar")).toBe("[…] hakkında […] karar");
    });

    test("saklanan yazım cümle bitirmez, yanındaki ad gizli kalır", () => {
      expect(suz("AŞ. Kira Uydurmasoy AŞ Örnekad")).toBe("AŞ. […] AŞ […]");
      expect(suz("AŞörnekad AŞ@örnek.test")).toBe("[…]");
    });

    test("adresin içinde yutulan saklı yazım öbürlerinin yerini kaydırmaz", () => {
      expect(suz("www.örnek.com/II-15.1/x davacı 1.000.000.000 karar AŞ")).toBe("[…] davacı 1.000.000.000 karar AŞ");
    });

    test("boş saklanan yazım: metnin ilk sözcüğü cümle başı sayılmaz", () => {
      expect(suz("Kira hakkında")).toBe("Kira hakkında");
      expect(suzgecKur(SOZLUK, { koru: (m, sakla) => sakla("") + m })(" Kira hakkında").trim()).toBe("[…] hakkında");
    });

    test("metindeki özel alan karakteri saklı yazım yerine geçmez; işaret biterse yazım süzülür", () => {
      expect(suz("AŞ \uE100 \uE101 karar")).toBe("AŞ karar");
      const cok = suz(Array.from({ length: 7_000 }, () => "AŞ").join(" karar "));
      expect(cok.startsWith("AŞ karar AŞ")).toBe(true);
      expect(cok).not.toMatch(/[\uE000-\uF8FF]/);
      expect(cok).toContain("karar […] karar");
    });
  });

  describe("kokler: bilinen kökün çekimli biçimi küçük harfle ve cümle başında görünür", () => {
    const kokler = new Set("kira tablo yönetmelik açıklama değer".split(" "));
    const suz = suzgecKur(SOZLUK, { kokler });

    test("ad çekimi ve olumsuz eylem; sözlüğe yazılmadan", () => {
      const metin = "tabloda kiraların yönetmeliğinin açıklamamış açıklamadığı açıklamayan kiralarından";
      expect(suz(metin)).toBe(metin);
      expect(suzgecKur(SOZLUK)(metin)).toBe("[…]");
    });

    test("büyük harfle, kesmeli ekle, yedi harften kısa ya da eki olmayan sözcük görünmez", () => {
      for (const w of ["Tabloda", "TABLODA", "tabloda’nın", "kirada", "tablosal", "yönetmeliktir", "örnektabloda"]) expect(suz(`karar ${w} karar`), w).toBe("karar […] karar");
    });

    test("cümle başında, ardında gizli söz yoksa", () => {
      expect(suz("Tabloda karar. Kiraların davacı")).toBe("Tabloda karar. Kiraların davacı");
      expect(suz("Tabloda Örnekad karar")).toBe("[…] karar");
    });

    test("belirsiz üstündür: ad da olan sözcük kökünden türese de belirsizdir", () => {
      const z = { ...SOZLUK, belirsiz: `${SOZLUK.belirsiz} değerleri` };
      const suzgec = suzgecKur(z, { kokler: new Set(["değer"]) });
      expect(suzgec("davacı Örnekad değerleri karar")).toBe("davacı […] karar");
      expect(suzgec("Değerleri karar")).toBe("[…] karar");
    });

    test("çok uzun sözcükte süre sabittir", () => {
      const bas = performance.now();
      suz(`${"a".repeat(200_000)} ${"tabloda ".repeat(20_000)}`);
      expect(performance.now() - bas).toBeLessThan(2_000);
    });
  });

  describe("kati: büyük harfli söz yalnız öbekte görünür, bilinmeyen büyük harfli sözün ya da baş harfin ardında o da gizlenir", () => {
    const z = { ...SOZLUK, obekler: [...SOZLUK.obekler, "kurul+", "genel kurul+", "uygun olarak"] };
    const [suz, eski] = [suzgecKur(z, { kati: true }), suzgecKur(z)];

    test("cümle başı açmaz", () => {
      expect(eski("Kira hakkında karar. Kira hakkında")).toBe("Kira hakkında karar. Kira hakkında");
      expect(suz("Kira hakkında karar. Kira hakkında")).toBe("[…] hakkında karar. […] hakkında");
      expect(suz("Kurul karar. Kurulu karar")).toBe("Kurul karar. Kurulu karar");
    });

    test.each(["Hasan Kurulu", "Hasan\nKurulu", "H. Kurulu", "HASAN KURULU", "davacıH. Kurulu", "Kaya-M. Kurulu", "Hasan Uygun olarak", "Hasan Genel Kurul", "Hasan Ekim 2026", "H. Ekim 2026", "Hasan Madde 5"])("adın ardındaki öbek: %s", (ad) => {
      expect(suz(`karar ${ad} karar`)).not.toMatch(/Kurul|KURUL|Uygun|Ekim|Madde/);
    });

    test("uzun öbek, cümle sonu ve küçük harfli söz ad saydırmaz", () => {
      for (const m of ["Hasan Uyuşmazlık Mahkemesi karar", "Örnekad. Kurulu karar", "örnekad Kurulu karar", "15 Ekim 2026 karar"]) expect(suz(m), m).toMatch(/Kurul|Ekim|Uyuşmazlık/);
    });
  });
});
