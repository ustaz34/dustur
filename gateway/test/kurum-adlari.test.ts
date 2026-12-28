// Kurum kısaltmaları sözlüğü ve aramadaki açılımı (tur 28). Saf: ağ ve bağlama yok.

import { describe, expect, test } from "vitest";

import { benzerKurul, kurulTani } from "../kaplar/bildirim/src/kurullar";
import { KURULLAR, OBUR_KURUMLAR } from "../src/kurum-adlari";
import { kurumAcilimi } from "../src/mevzuat-adi";

describe("kurum sözlüğü", () => {
  test("bir kısaltma tek kurumundur", () => {
    const kisaltmalar = [...KURULLAR, ...OBUR_KURUMLAR].map((k) => k.kisaltma);
    expect(new Set(kisaltmalar).size).toBe(kisaltmalar.length);
  });

  test("bildirim kabı yalnız kararı izlenen kurulları tanır: aramaya eklenen kurumlar abonelikte kurul sayılmaz", () => {
    for (const { ad, kisaltma } of KURULLAR) expect([kurulTani(ad)?.ad, kurulTani(kisaltma)?.ad]).toEqual([ad, ad]);
    for (const { ad, kisaltma } of OBUR_KURUMLAR) {
      expect([kurulTani(ad), kurulTani(kisaltma)], kisaltma).toEqual([null, null]);
      expect(OBUR_KURUMLAR.some((k) => k.ad === benzerKurul(ad)?.ad), kisaltma).toBe(false);
    }
  });
});

describe("kurumAcilimi", () => {
  test.each([
    ["MASAK Genel Tebliği", "Mali Suçları Araştırma Kurulu Genel Tebliği", "Genel Tebliği"],
    ["TCMB'nin zorunlu karşılıklar tebliği", "Türkiye Cumhuriyet Merkez Bankası zorunlu karşılıklar tebliği", "zorunlu karşılıklar tebliği"],
    ["BDDK Kurulu kararı", "Bankacılık Düzenleme ve Denetleme Kurulu kararı", "kararı"],
    ["EPDK Kurul Kararı", "Enerji Piyasası Düzenleme Kurulu Kararı", "Kararı"],
    ["btk yönetmeliği", "Bilgi Teknolojileri ve İletişim Kurumu yönetmeliği", "yönetmeliği"],
    ["GIB özelgesi", "Gelir İdaresi Başkanlığı özelgesi", "özelgesi"],
    ["Mali Suçları Araştırma Kurulu (MASAK) Genel Tebliği", "Mali Suçları Araştırma Kurulu Genel Tebliği", "Mali Suçları Araştırma Kurulu Genel Tebliği"],
    ["BDDK ve TCMB ortak tebliği", "Bankacılık Düzenleme ve Denetleme Kurumu ve Türkiye Cumhuriyet Merkez Bankası ortak tebliği", "ve ortak tebliği"],
    ["KVKK Kurumu rehberi", "Kişisel Verileri Koruma Kurumu rehberi", "rehberi"],
    ["SPK'nın tebliği", "Sermaye Piyasası Kurulu tebliği", "tebliği"],
  ])("%s", (yazilan, ifade, kalan) => {
    expect(kurumAcilimi(yazilan)).toMatchObject({ ifade, kalan });
  });

  test("not her kısaltmayı bir kez, açıldığı adla söyler", () => {
    expect(kurumAcilimi("MASAK Genel Tebliği, MASAK rehberi, SGK genelgesi")!.acilan).toBe("«MASAK» = Mali Suçları Araştırma Kurulu, «SGK» = Sosyal Güvenlik Kurumu");
  });

  // `yok` YÖK değildir, `kik`/`spk`/`kvkk` kanunun da kısaltmasıdır, iki harfli `RK` her yerde geçer.
  test.each(["Türk Borçlar Kanunu", "TBK 344", "HMK", "VUK genel tebliği", "KVKK", "KVKK m. 5", "KVKK yönetmeliği", "SPK 128", "KİK 22/D", "taşınmazın değeri yok", "RK 4", "gibi", "MASAKLAR", "BDDKnın", "x-MASAK1", ""])("açılmaz: %j", (yazilan) => {
    expect(kurumAcilimi(yazilan)).toBeNull();
  });

  test("uzun girdide süre doğrusaldır", () => {
    for (const parca of ["MASAK ", "( ", "KVKK (", "a'", "MASAK'", "SPK    "]) {
      const bas = performance.now();
      kurumAcilimi(parca.repeat(20_000));
      expect(performance.now() - bas, parca).toBeLessThan(1_500);
    }
  });
});
