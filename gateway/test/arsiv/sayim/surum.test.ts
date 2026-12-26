// Tam sayımın sürüm biçimi (tam sayım planı, Görev 1): kovalar, bölüm satırları, nesne adları. Kayıtlar sentetiktir.
import { describe, expect, test } from "vitest";

import { PaketYazici, uyeCoz } from "../../../src/arsiv/paket";
import type { KararKaydi } from "../../../src/arsiv/sayim/karar-kaydi";
import { GUNCEL_ANAHTARI, KOVA_SAYISI, kovaAdi, kovalaraBol, kovaNo, parcaAdi, satirCoz, SURUM_KALIBI, surumYolu, type KovaSatiri } from "../../../src/arsiv/sayim/surum";
import { bosSayim, sayimaEkle, sayimYaz, type Sayim } from "../../../src/arsiv/sayim/toplama";
import { SONUC_TURLERI } from "../../../src/tipler";

const kayit = (ek: Partial<KararKaydi> = {}): KararKaydi => ({
  tur: "onama",
  tarih: "2021-05-04",
  mahkeme: "yargitay",
  daire: "3-hukuk-dairesi",
  karsi_oy: false,
  maddeler: [],
  usul: [],
  degistiren: [],
  suc: [],
  eski_kanun_olabilir: [],
  karsi_oy_maddeler: [],
  acilmayan_aralik: 0,
  eski_kanun_atildi: 0,
  kabul_yili_denetlenmedi: 0,
  baglanamayan_madde: 0,
  yeri_bulunamayan: 0,
  atif_kesildi: false,
  ...ek,
});
const topla = (kararlar: readonly (readonly [string, KararKaydi])[]): Sayim => {
  const s = bosSayim();
  for (const [kimlik, k] of kararlar) sayimaEkle(s, kimlik, k);
  return s;
};

/** Altı kümenin hepsini dolduran, tarihsiz kararı da olan kayıtlar; sabit tohumlu. */
function sentetik(adet: number): [string, KararKaydi][] {
  let a = 11;
  const r = (n: number): number => Math.floor(((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n);
  const sec = <T>(l: readonly T[]): T => l[r(l.length)]!;
  const maddeler = [...new Set(Array.from({ length: 90 }, () => `${sec(["6098", "4721", "5237", "5510"])}/${sec(["", "geçici ", "ek "])}${1 + r(400)}${sec(["", "", "/A", "/Ç"])}`))];
  return Array.from({ length: adet }, (_, i) => [
    `yargitay:${1000 - i}`,
    kayit({
      tur: sec(SONUC_TURLERI),
      tarih: sec([null, "1998-05-01", "2021-05-04", "2021-12-31", "2024-01-31"]),
      mahkeme: sec(["yargitay", "danistay", "bam", "diger", "taninmadi"]),
      daire: sec(["3-hukuk-dairesi", "15-daire", "örnek"]),
      karsi_oy: sec([true, false, null]),
      maddeler: [...new Set(Array.from({ length: r(4) }, () => sec(maddeler)))],
      usul: r(2) === 0 ? ["6100/353"] : [],
      degistiren: r(5) === 0 ? ["7499"] : [],
      suc: r(5) === 0 ? ["5237/157"] : [],
      eski_kanun_olabilir: r(5) === 0 ? ["6102/336"] : [],
      karsi_oy_maddeler: r(5) === 0 ? ["6098/71"] : [],
    }),
  ]);
}

const satirlari = (metin: string): string[] => metin.split("\n").filter((x) => x !== "");
const LISTE = '["liste","6098/352",2021,2,[["2021-05-04","onama","3-hukuk-dairesi",false,"yargitay:1"],["2021-06-01","bozma","3-hukuk-dairesi",null,"yargitay:2"]]]';
const DAGILIM = '["madde","6098/352","yargitay","3-hukuk-dairesi",2021,"bozma",4]';

describe("kovalar", () => {
  const kararlar = sentetik(200);
  const s = topla(kararlar);
  const bolumler = kovalaraBol(s);

  test("kova_numarasi_sabittir", () => {
    // Numara R2'deki nesnenin adıdır: değişirse yazılmış sürümler yanlış kovadan okunur.
    expect(["5237/53", "6098/352", "6100/geçici 3", "5510/7/A", "7499"].map(kovaNo)).toEqual([57, 51, 20, 8, 28]);
    expect(KOVA_SAYISI).toBe(64);
    const nolar = Array.from({ length: 5_000 }, (_, i) => kovaNo(`6098/${i}`));
    expect([Math.min(...nolar), Math.max(...nolar), new Set(nolar).size]).toEqual([0, 63, 64]);
  });

  test("kovalara_bolunen_sayim_eksilmez", () => {
    expect(bolumler).toHaveLength(64);
    const dagilim: string[] = [];
    const liste = new Map<string, string[]>();
    bolumler.forEach((metin, kova) => {
      for (const satir of satirlari(metin)) {
        const c = satirCoz(satir);
        expect(kovaNo(c.madde), satir).toBe(kova);
        if (c.tur === "dagilim") {
          expect(s.dagilim.get(c.anahtar), satir).toBe(c.sayi); // anahtar, sayımın kendi anahtarıdır
          expect(JSON.parse(satir)).toEqual([...(JSON.parse(c.anahtar) as unknown[]), c.sayi]);
          expect((JSON.parse(c.anahtar) as unknown[]).slice(0, 2)).toEqual([c.kume, c.madde]);
          dagilim.push(satir);
        } else {
          const kayitlar = JSON.parse(c.kayitlar) as [string | null, ...unknown[]][];
          expect(kayitlar).toHaveLength(c.adet);
          for (const [tarih] of kayitlar) expect(tarih === null ? null : Number(tarih.slice(0, 4))).toBe(c.yil);
          liste.set(c.madde, [...(liste.get(c.madde) ?? []), ...kayitlar.map((x) => JSON.stringify(x))]);
        }
      }
    });
    expect(dagilim.sort().map((x) => `${x}\n`).join("")).toBe(sayimYaz(s).dagilim);
    const sirali = (m: ReadonlyMap<string, string[]>): [string, string[]][] => [...m].map(([madde, l]): [string, string[]] => [madde, [...l].sort()]).sort(([a], [b]) => (a < b ? -1 : 1));
    expect(sirali(liste)).toEqual(sirali(s.liste));
    // Örnek altı kümeyi de, tarihsiz listeyi de taşıyor.
    expect(new Set([...s.dagilim.keys()].map((x) => (JSON.parse(x) as string[])[0])).size).toBe(6);
    expect(bolumler.join("")).toContain(",null,");
  });

  test("ayni_sayim_ayni_metin", () => {
    const once = structuredClone(s);
    expect(kovalaraBol(topla([...kararlar].reverse()))).toEqual(bolumler);
    expect(kovalaraBol(s)).toEqual(bolumler);
    expect(s).toEqual(once); // bölmek sayımı değiştirmez
    for (const metin of bolumler) {
      const l = metin.split("\n");
      expect(l.pop()).toBe(""); // her satır, sonuncusu da, satır sonuyla biter
      expect(l).toEqual([...l].sort()); // kod birimi sırası
    }
    expect(kovalaraBol(bosSayim())).toEqual(Array.from({ length: 64 }, () => ""));
  });

  test("liste_satiri_yila_ayrilir_tarihsiz_null", () => {
    const k = (tarih: string | null) => kayit({ tarih, maddeler: ["6098/352"] });
    const metin = kovalaraBol(topla([["yargitay:4", k("2021-06-01")], ["yargitay:3", k(null)], ["yargitay:2", k("2020-12-31")], ["yargitay:1", k("2021-05-04")]]))[kovaNo("6098/352")]!;
    const kisa = (tarih: string | null, kimlik: string) => [tarih, "onama", "3-hukuk-dairesi", false, kimlik];
    expect(satirlari(metin).filter((x) => x.startsWith('["liste"')).map((x) => JSON.parse(x) as unknown)).toEqual([
      ["liste", "6098/352", 2020, 1, [kisa("2020-12-31", "yargitay:2")]],
      ["liste", "6098/352", 2021, 2, [kisa("2021-05-04", "yargitay:1"), kisa("2021-06-01", "yargitay:4")]],
      ["liste", "6098/352", null, 1, [kisa(null, "yargitay:3")]],
    ]);
  });
});

describe("satır okuma", () => {
  test("satirCoz_iki_bicimi_ayirir_bozugu_reddeder", () => {
    expect(satirCoz(LISTE)).toEqual<KovaSatiri>({ tur: "liste", madde: "6098/352", yil: 2021, adet: 2, kayitlar: LISTE.slice(LISTE.indexOf("[["), -1) });
    expect(satirCoz(LISTE.replace(",2021,", ",null,"))).toMatchObject({ tur: "liste", yil: null });
    expect(satirCoz(DAGILIM)).toEqual<KovaSatiri>({ tur: "dagilim", kume: "madde", madde: "6098/352", anahtar: DAGILIM.replace(",4]", "]"), sayi: 4 });
    expect(satirCoz(DAGILIM.replace(",2021,", ",null,"))).toMatchObject({ tur: "dagilim", sayi: 4 });
    // Kaçışlı metin JSON'daki gibi okunur.
    expect(satirCoz(JSON.stringify(["usul", 'a"\\/1', "bam", "ö,]", null, "ret", 12]))).toEqual({ tur: "dagilim", kume: "usul", madde: 'a"\\/1', anahtar: JSON.stringify(["usul", 'a"\\/1', "bam", "ö,]", null, "ret"]), sayi: 12 });
    for (const bozuk of ["", " ", "null", "{}", "[]", '["liste"]', '["madde"]', `${DAGILIM}\n`, ` ${DAGILIM}`, `${LISTE}\n`, `${LISTE}${LISTE}`, `${DAGILIM}${DAGILIM}`, `${DAGILIM}\n${DAGILIM}`]) expect.soft(() => satirCoz(bozuk), JSON.stringify(bozuk)).toThrow("satir_bozuk");
  });

  test("yarida_kesilen_satir_hicbir_yerinden_okunmaz", () => {
    for (const satir of [LISTE, DAGILIM]) for (let n = 0; n < satir.length; n++) expect.soft(() => satirCoz(satir.slice(0, n)), satir.slice(0, n)).toThrow("satir_bozuk");
  });

  test("baska_bicimin_satiri_yanlis_okunmaz", () => {
    // Bilinmeyen sürümün satırı da, alanı bozulmuş satır da benzer bir satıra dönüşmez; ileti satırın içeriğini taşımaz.
    const d = (yer: number, deger: unknown) => JSON.stringify((JSON.parse(DAGILIM) as unknown[]).with(yer, deger));
    const l = (yer: number, deger: unknown) => JSON.stringify((JSON.parse(LISTE) as unknown[]).with(yer, deger));
    const satirlar = [
      ...[d(0, 1), d(0, "Yeni Küme"), d(1, 6098), d(2, null), d(3, null), d(4, "2021"), d(4, 21), d(4, 2021.5), d(5, 7), d(6, 0), d(6, -4), d(6, 1.5), d(6, "4"), d(6, null)],
      ...[l(1, null), l(2, "2021"), l(2, 21), l(3, 0), l(3, -2), l(3, "2"), l(4, []), l(4, "x"), l(4, null), l(4, [1, 2]), l(4, [["2021-05-04", "onama", "3-hukuk-dairesi", false, 1]])],
      JSON.stringify([...(JSON.parse(DAGILIM) as unknown[]), 1]), // fazla alan
      JSON.stringify([...(JSON.parse(LISTE) as unknown[]), 1]),
      JSON.stringify((JSON.parse(DAGILIM) as unknown[]).slice(1)), // `genel` satırı: maddesi yok
      JSON.stringify(["liste", ...(JSON.parse(DAGILIM) as unknown[]).slice(1)]), // liste adıyla dağılım
      JSON.stringify(["6098/352", (JSON.parse(LISTE) as unknown[])[4]]), // `sayimYaz`ın yıla bölünmemiş listesi
    ];
    for (const satir of satirlar) {
      expect.soft(() => satirCoz(satir), satir).toThrow(/^satir_bozuk$/);
    }
  });

  test("kesilmis_uye_eksik_sayim_vermez", async () => {
    // Parça nesnesi: 64 gzip üyesi. Yarım inen ya da yanlış aralıkla okunan bölüm bir kısım satır değil, hata verir.
    const bolumler = kovalaraBol(topla(sentetik(200)));
    const yazici = new PaketYazici();
    const yerler: { ofset: number; uzunluk: number }[] = [];
    for (const metin of bolumler) yerler.push(await yazici.ekle(metin));
    const parca = yazici.bitir();
    const kova = bolumler.reduce((en, x, i) => (x.length > bolumler[en]!.length ? i : en), 0);
    const { ofset, uzunluk } = yerler[kova]!;
    expect(await uyeCoz(parca.subarray(ofset, ofset + uzunluk))).toBe(bolumler[kova]);
    expect(await uyeCoz(parca.subarray(yerler[63]!.ofset))).toBe(bolumler[63]);
    for (const kesik of [1, 4, 8, 9, Math.floor(uzunluk / 2), uzunluk - 10, uzunluk]) await expect(uyeCoz(parca.subarray(ofset, ofset + uzunluk - kesik)), `${kesik} bayt eksik`).rejects.toThrow("arsiv_paket");
    await expect(uyeCoz(parca.subarray(ofset + 1, ofset + uzunluk + 1))).rejects.toThrow("arsiv_paket");
  });
});

describe("nesne adları", () => {
  test("adlar_r2_duzenindeki_gibidir", () => {
    expect(surumYolu("2027-01", "ozet.json")).toBe("sayim/tam/2027-01/ozet.json");
    expect(surumYolu("2027-01", parcaAdi(1, "json"))).toBe("sayim/tam/2027-01/parca/000000001.json");
    expect(parcaAdi(11_045_085, "bin")).toBe("parca/011045085.bin");
    expect([kovaAdi(7, "bin"), kovaAdi(63, "json.gz")]).toEqual(["kova/07.bin", "kova/63.json.gz"]);
    expect(GUNCEL_ANAHTARI).toBe("sayim/guncel.json");
    // Sürümün öneki `/` ile biter: onunla listeleyip silen, kanaryasına dokunmaz.
    expect(surumYolu("2027-01")).toBe("sayim/tam/2027-01/");
    expect(surumYolu("2027-01-kanarya-1", "plan.json").startsWith(surumYolu("2027-01"))).toBe(false);
  });

  test("surum_adi_kalibi", () => {
    for (const ad of ["2027-01", "2027-01-kanarya-1", "2027-01-a-b-c"]) expect.soft(SURUM_KALIBI.test(ad), ad).toBe(true);
    for (const ad of ["", "2027", "2027-1", "2027-01-", "2027-01/..", "../2027-01", "2027-01\n", "2027-01-Kanarya", "2027-01-a-b-c-d", `2027-01-${"a".repeat(21)}`, "deneme-kanarya-1"]) expect.soft(SURUM_KALIBI.test(ad), JSON.stringify(ad)).toBe(false);
  });
});
