// Kararın kendi metnindeki kopyalama uyarısı (`src/kaynak/kopya-uyarisi.ts`). Metinler UYDURMADIR.

import { expect, test } from "vitest";

import { kopyaUyarisiniDenetle, kopyaUyarisiVarMi } from "../../src/kaynak/kopya-uyarisi";

test.each([
  ["tek satır", "Örnek Dairesi Başkanlığı. İzinsiz kopyalanması ve dağıtılması hukuki sorumluluk gerektirir. Davacı"],
  ["büyük harf", "İZİNSİZ KOPYALANMASI VE DAĞITILMASI HUKUKİ SORUMLULUK GEREKTİRİR"],
  ["noktasız büyük harf", "IZINSIZ KOPYALANMASI HUKUKI SORUMLULUK GEREKTIRIR"],
  ["satırı bölünmüş", "izinsiz kopya-\nlanması ve\n\ndağıtılması hukuki sorum-\nluluk gerektirir"],
  ["harfleri aralıklı", "İ Z İ N S İ Z  K O P Y A L A N M A S I  Y A S A K T I R"],
  ["ayrı kodlanmış harf", "I\u0307zinsiz c\u0327og\u0306altılması yasaktır"],
  ["çoğaltma", "Bu belgenin izinsiz çoğaltılması suçtur."],
  ["sonucu yazmayan", "İzinsiz çoğaltılması veya dağıtılması"],
  ["olumsuz kip", "İzin alınmadan kopyalanamaz."],
  ["izni olmadan", "Kurumun izni olmadan kısmen veya tamamen dağıtılması yasaktır."],
])("uyarı: %s", (_ad, metin) => {
  expect(kopyaUyarisiVarMi(metin)).toBe(true);
  expect(() => kopyaUyarisiniDenetle(metin)).toThrow(expect.objectContaining({ sebep: "pdf_donusturulemedi", ayrinti: "kopya_yasagi" }));
});

test.each([
  ["izinsiz yapı", "Taşınmazdaki izinsiz yapının yıkılmasına ilişkin işlemin iptali istenmiştir."],
  ["dağıtma", "Avukatın kartvizit dağıtılması yasaktır kuralına aykırı davrandığı ileri sürülmüştür."],
  ["eser davası", "Eserin izinsiz çoğaltılması nedeniyle tazminat istenmiştir."],
  ["izin başka cümlede", "İzinsiz işe gelmeyen davacının payı belirlenmiş, daha sonra mirasın ortaklara dağıtılması istenmiş ve sorumluluk tartışılmıştır."],
])("uyarı değil: %s", (_ad, metin) => {
  expect(kopyaUyarisiVarMi(metin)).toBe(false);
  expect(() => kopyaUyarisiniDenetle(metin)).not.toThrow();
});
