// Kesmeli soyadı (`D'Uydurmasoy`) bütün ad süzgeçlerinde: tek harf bent işareti sanılınca kesmenin ardı da olduğu gibi görünüyordu. Adlar UYDURMADIR.

import { describe, expect, test } from "vitest";

import { karariSuz } from "../../src/kaynak/karar-suzgeci";
import { gerekceyiSuz } from "../../src/kaynak/reklam-bulteni";
import { spkMetniniSuz } from "../../src/kaynak/spk-bulteni";
import { tihekSuz } from "../../src/kaynak/tihek-karari";

const KESMELER = ["'", "’", "‘", "`", "´", "＇"];

describe.each([
  ["TİHEK", tihekSuz],
  ["Uyuşmazlık Mahkemesi ve TBB", karariSuz],
  ["Reklam Kurulu", gerekceyiSuz],
  ["SPK", spkMetniniSuz],
] as const)("%s süzgeci", (_, suz) => {
  test("ayraç, eğik çizgi, bent listesi ve numara yanındaki kesmeli soyadı gizlenir", () => {
    for (const k of KESMELER)
      for (const s of [`(D${k}Uydurmasoy)`, `(d${k}uydurmasoy)`, `(D${k}UYDURMASOY)`, `d${k}Uydurmasoy) hakkında`, `5/D${k}Uydurmasoy`, `7/1-a, b${k}uydurmasoy`, `D${k}Uydurmasoy/9`, `m${k}uydurmasoy. 5`, `(Örnekad D${k}Uydurmasoy)`]) {
        const cikti = suz(s);
        expect(cikti, s).not.toMatch(/uydurmasoy|örnekad/iu);
        expect(cikti, s).toContain("[…]");
      }
  });

  test("çekim ekine benzeyen kısa soyadı da gizlenir", () => {
    for (const s of ["(D'Lara)", "(D’Nin)", "(D'Ina)", "(D'İnan)", "(D’ANI)", "(d'nina)", "5/D’Lara"]) expect(suz(s), s).not.toMatch(/lara|nin|ina|inan|anı/iu);
  });

  test("bent işaretinin kesmeli eki görünür kalır", () => {
    for (const s of ["7/1-a'nın", "7/1-a’nın", "5/A’nın", "5/A’NIN", "(a’nın)", "(b’den)", "(4/b’li)", "7/1-a, b ve c’nin", "4/a, b ve c’liler", "7/1-a’daki", "7/1-b’ye", "7/1-c’den", "4/B’Lİ"]) expect(suz(s), s).toBe(s);
  });

  // Ekler, bent harfi gibi ünlüyle biten sayılara (2, 6, 7, 20, 50) yerel kararlarda ve mevzuatta gelenlerdir (28 Aralık 2026: 2.581 yer) ile statü ekleri: `4/B’li` personel, `4/a’lılar`.
  test("numaraya bağlı bendin eki, madde numarasıyla birlikte görünür kalır", () => {
    const EKLER = "li lı lik lık liler lılar lilerin lılara lilerden liği liğine ye ya yi yı e de da den dan deki daki dekiler dekilerin dakine nin nın in ın si sı sini sının sine sınden sindeki ince ınca nci inci ıncı ler lar lere ların lerdeki lerindeki nda ndan ndaki na dir dır sidir dedir yle yla ydı yse";
    for (const bent of ["4/B", "4/a", "50/d", "7/1-a", "5-c"]) for (const ek of EKLER.split(" ")) expect(suz(`${bent}’${ek}`), `${bent}’${ek}`).toBe(`${bent}’${ek}`);
    for (const s of ["davacının 4/C’li statüde", "4/a’lı ile 4/b’li ve 4/c’li", "4/B’liler hakkında"]) for (const e of s.match(/4\/\S+/g)!) expect(suz(s), s).toContain(e);
  });

  // Harf adları ünlüyle biter (`de`, `ce`) ve ek onların ünlüsüne uyar: `D’tan`, `D’un` ek değildir.
  test("ek biçimli kısa soyadı, numaraya bağlı değilse ya da büyük harfle yazılmış ve harfe uymuyorsa gizlenir", () => {
    for (const s of ["(D’tan)", "(d’tan)", "(D’un)", "(d’un)", "(D’nin)", "(O’dan)", "D’tan) hakkında", "D’nin/9", "5 - d’tan", "5 - D’TAN", "5/D’UN", "5/D’TAN"]) expect(suz(s), s).not.toMatch(/tan|dan|un|nin/iu);
  });

  // «5 - …» sıra numaralı ad listesi de olabilir: orada yalnız çekim eki bent ekidir, geniş liste değil.
  test("sıra numaralı listede ek biçimli soyadı gizlenir, bent eki görünür kalır", () => {
    for (const s of ["5 - D’SILA KAYA", "5 - D’LERE isimli", "5 - d’sıla", "5- D’SILA"]) expect(suz(s), s).not.toMatch(/sıla|sila|lere/iu);
    for (const s of ["5 - a’nın", "5 - B’DEN", "4/B’Lİ", "4/b’lilere"]) expect(suz(s), s).toBe(s);
  });
});
