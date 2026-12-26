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
});
