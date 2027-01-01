// Tur 44 (ajan denetimi 1, 3–7): yanlış girdi yazan ajanı doğruya götüren iletiler.

import { describe, expect, test } from "vitest";
import { z } from "zod";

import { CezaTutariGirdisi } from "../src/araclar/ceza-tutari";
import { ProjeTakipGirdisi } from "../src/araclar/proje-takip";
import { semaTaraZarfi, uyumKontrolZarfi } from "../src/araclar/uyum";
import { turDonustur } from "../src/girdi-donustur";
import { girdiSorunlari } from "../src/hesap/yurut";
import { IctihatAraGirdisi } from "../src/araclar/v1-takma-adlar";
import { KarsiTezGirdisi } from "../src/araclar/karsi-tez";
import { kurumKarariAraZarfi, KurumKarariAraGirdisi } from "../src/araclar/kurum-karari";
import { MevzuatAraGirdisi, MevzuatGetirGirdisi } from "../src/araclar/mevzuat";
import { ResmiGazeteAraGirdisi } from "../src/araclar/resmi-gazete";
import { resmiVeriZarfi } from "../src/araclar/resmi-veri";
import { girdiDogrula, GirdiHatasi, KararAraGirdisi } from "../src/federasyon";
import { KunyeDogrulaGirdisi } from "../src/kunye-dogrula";
import { manifestler } from "../src/manifestler";
import { Tarih } from "../src/tipler";

function sorunlar(sema: z.ZodType, ham: unknown): string {
  try {
    girdiDogrula(sema, ham);
  } catch (hata) {
    expect(hata).toBeInstanceOf(GirdiHatasi);
    return (hata as GirdiHatasi).sorunlar.join("; ");
  }
  throw new Error("hata beklendi");
}
const ctx = { env: {}, manifestler } as never;

describe("1: dizi alanına tek değer", () => {
  test("tek metin tek öğeli diziye çevrilir", () => {
    expect(girdiDogrula(KararAraGirdisi, { metin: "kira", mahkeme_duzeyi: "anayasa", alan: "ceza", mahkeme_turu: "Asliye Hukuk Mahkemesi" })).toMatchObject({
      mahkeme_duzeyi: ["anayasa"],
      alan: ["ceza"],
      mahkeme_turu: ["Asliye Hukuk Mahkemesi"],
    });
    expect(girdiDogrula(KarsiTezGirdisi, { konu: "tahliye", bolumler: "kararlar" })).toMatchObject({ bolumler: ["kararlar"] });
  });

  test("virgüllü metin bölünmez; ileti Türkçedir, doğru biçimi ve geçerli değerleri yazar", () => {
    const ileti = sorunlar(KararAraGirdisi, { metin: "kira", mahkeme_duzeyi: "anayasa,istinaf" });
    expect(ileti).toContain('mahkeme_duzeyi: dizi olarak yazılmalı, örn. ["');
    expect(ileti).toContain("yazılabilecekler: ");
    expect(ileti).toContain("anayasa");
    expect(ileti).not.toMatch(/karakter|array|öğe olabilir/);
  });

  test("sayı ya da nesne yazılınca da aynı ileti", () => {
    expect(sorunlar(KararAraGirdisi, { metin: "kira", bedesten_turler: 5 })).toBe('bedesten_turler: dizi olarak yazılmalı, örn. ["…"]; her değer ayrı öğedir');
    expect(sorunlar(KarsiTezGirdisi, { maddeler: "6098 m.352" })).toContain("maddeler: dizi olarak yazılmalı");
    expect(sorunlar(KarsiTezGirdisi, { maddeler: "6098 m.352" })).not.toContain("karakter");
  });
});

describe("3: yanlış alan adının doğrusu", () => {
  test.each([
    [KararAraGirdisi, { query: "kira" }, "query → metin"],
    [KararAraGirdisi, { q: "kira" }, "q → metin"],
    [KararAraGirdisi, { konu: "kira" }, "konu → metin"],
    [KararAraGirdisi, { metin: "k", mahkeme: "yargitay" }, "mahkeme → mahkeme_duzeyi ya da daire"],
    [KarsiTezGirdisi, { sorgu: "tahliye" }, "sorgu → konu"],
    [KarsiTezGirdisi, { metin: "tahliye" }, "metin → konu"],
    [KunyeDogrulaGirdisi, { atif: "x" }, "atif → metin ya da atiflar"],
    [z.strictObject({ sema: z.string() }), { sql: "x" }, "sql → sema"],
    [z.strictObject({ sema: z.string() }), { ddl: "x" }, "ddl → sema"],
    [z.strictObject({ ad: z.string() }), { name: "x" }, "name → ad"],
  ])("%#: %s", (sema, ham, beklenen) => {
    expect(sorunlar(sema as z.ZodType, ham)).toContain(beklenen);
  });

  test("resmi_gazete_ara: söz araması yok, mevzuat_ara", () => {
    for (const ad of ["sorgu", "metin"]) {
      expect(sorunlar(ResmiGazeteAraGirdisi, { [ad]: "kira", tarih: "2026-12-01" })).toBe(`bilinmeyen alan: ${ad} — ${ad}: bu araçta söz araması yok, mevzuat_ara aracını kullanın`);
    }
  });

  test("aracın taşımadığı alan önerilmez", () => {
    expect(sorunlar(z.strictObject({ ad: z.string().optional() }), { sql: "x" })).toBe("bilinmeyen alan: sql");
  });
});

describe("3b: mahkeme adı iki yazımla", () => {
  test("ictihat_ara Türkçe yazımı, kunye_dogrula sade yazımı alır", () => {
    expect(girdiDogrula(IctihatAraGirdisi, { mahkeme: "Yargıtay", metin: "kira" })).toMatchObject({ mahkeme: "yargitay" });
    expect(girdiDogrula(IctihatAraGirdisi, { mahkeme: "DANIŞTAY", metin: "kira" })).toMatchObject({ mahkeme: "danistay" });
    const atif = { tur: "karar", daire: "9. Hukuk Dairesi", esas_no: "2024/1", karar_no: "2024/2" };
    expect(girdiDogrula(KunyeDogrulaGirdisi, { atiflar: [{ ...atif, mahkeme: "yargitay" }] })).toMatchObject({ atiflar: [{ mahkeme: "Yargıtay" }] });
    expect(girdiDogrula(KunyeDogrulaGirdisi, { atiflar: [{ ...atif, mahkeme: "danistay" }] })).toMatchObject({ atiflar: [{ mahkeme: "Danıştay" }] });
  });
});

describe("4: geçerli değer listesi", () => {
  const degerler = (n: number, son: string[] = []) => z.strictObject({ ad: z.enum([...Array.from({ length: n }, (_, i) => `d${i}`), ...son] as [string, ...string[]]) });

  test("25 değere kadar kesilmez", () => {
    expect(sorunlar(degerler(25), { ad: "x" })).toContain("d24");
    expect(sorunlar(degerler(25), { ad: "x" })).not.toContain("toplam");
  });

  test("kesilirse listede_yok yine görünür", () => {
    expect(sorunlar(degerler(30, ["listede_yok"]), { ad: "x" })).toMatch(/d24, … listede_yok \(toplam 31\)$/);
    expect(sorunlar(degerler(30), { ad: "x" })).toMatch(/d24, … toplam 30$/);
  });
});

describe("5: biçim hatası tek cümle", () => {
  const s = z.strictObject({ tarih: Tarih });

  test("GG.AA.YYYY doğru yazımı söyler, «takvimde olmayan» demez", () => {
    expect(sorunlar(s, { tarih: "31.12.2026" })).toBe("tarih: tarih YYYY-AA-GG biçiminde olmalı: 2026-12-31 yazın");
    expect(sorunlar(s, { tarih: "1.2.2026" })).toBe("tarih: tarih YYYY-AA-GG biçiminde olmalı: 2026-02-01 yazın");
  });

  test("belirsiz ya da takvimde olmayan yazımda gün önerilmez; dün ve bugün biçimi söyler", () => {
    for (const t of ["31.02.2026", "12/13/2026", "dün", "bugün"]) expect(sorunlar(s, { tarih: t }), t).toBe("tarih: tarih YYYY-AA-GG biçiminde olmalı");
    expect(sorunlar(s, { tarih: "2026-02-30" })).toBe("tarih: takvimde olmayan tarih");
  });

  test("esas_no iletisinde çift önek yoktur", () => {
    expect(sorunlar(KararAraGirdisi, { esas_no: "E. 2024/512" })).toBe('esas_no: esas_no "YYYY/N" biçiminde olmalı (örn. 2026/6327)');
    expect(sorunlar(KararAraGirdisi, { esas_no: "2024/0" })).toBe("esas_no: sıra numarası 1 ya da daha büyük olmalı");
  });
});

describe("6: kısaltma ve madde yazımı", () => {
  test("mevzuat_ara, karsi_tez, kunye_dogrula ve ceza_tutari kısaltma alır", () => {
    expect(girdiDogrula(MevzuatAraGirdisi, { mevzuat_no: "TBK" })).toMatchObject({ mevzuat_no: "6098" });
    expect(girdiDogrula(KarsiTezGirdisi, { maddeler: [{ kanun_no: "TBK", madde: "m. 352" }] })).toMatchObject({ maddeler: [{ kanun_no: "6098", madde: "352" }] });
    expect(girdiDogrula(KunyeDogrulaGirdisi, { atiflar: [{ tur: "kanun", no: "TBK", madde: "madde 347" }] })).toMatchObject({ atiflar: [{ no: "6098", madde: "347" }] });
    expect(girdiDogrula(CezaTutariGirdisi, { kanun_no: "KVKK" })).toMatchObject({ kanun_no: "6698" });
  });

  test("iki kanunun kısaltması sessizce seçilmez; ad yazılınca mevzuat_ara gösterilir", () => {
    for (const [sema, ham] of [[MevzuatAraGirdisi, { mevzuat_no: "TMK" }], [CezaTutariGirdisi, { kanun_no: "Borçlar Kanunu" }]] as const) {
      expect(sorunlar(sema, ham)).toContain("numarayı mevzuat_ara(ifade:…) ile bulun");
    }
    expect(sorunlar(MevzuatGetirGirdisi, { mevzuat_no: "6098 sayılı" })).toContain("numarayı mevzuat_ara(ifade:…) ile bulun");
  });

  test.each([
    ["m. 344", "344"],
    ["m.344", "344"],
    ["Madde 344", "344"],
    ["md. 5/A", "5/A"],
    ["ek madde 4", "ek madde 4"],
    ["geçici 3", "geçici 3"],
    ["mükerrer 257", "mükerrer 257"],
    ["madde ek 4", "ek 4"],
  ])("madde «%s» kabul edilir", (yazilan, beklenen) => {
    expect(girdiDogrula(MevzuatGetirGirdisi, { mevzuat_no: "6098", madde: yazilan })).toMatchObject({ madde: beklenen });
  });

  test("344/1: fıkra alanı gösterilir", () => {
    expect(sorunlar(MevzuatGetirGirdisi, { mevzuat_no: "6098", madde: "344/1" })).toContain("fıkrayı `fikra` alanına yazın");
    expect(sorunlar(KunyeDogrulaGirdisi, { atiflar: [{ tur: "kanun", no: "6098", madde: "344/1" }] })).toContain("atiflar");
  });
});

describe("7: kaynak ve kurum adı", () => {
  test("büyük-küçük ve Türkçe harf farkı hoş görülür", async () => {
    for (const kurum of ["KVKK", "Kvkk"]) expect(girdiDogrula(KurumKarariAraGirdisi, { kurum })).toBeTruthy();
    for (const kaynak of ["TUFE", "tüfe"]) {
      const z = await resmiVeriZarfi({ env: {}, manifestler: { ...manifestler, kaynaklar: { ...manifestler.kaynaklar, tufe: { ...(manifestler.kaynaklar as Record<string, object>)["tufe"], durum: "olculecek" } } } } as never, { kaynak });
      expect(z.kaynak).toBe("tufe");
      expect(z.sorgu_yorumu.notlar).toContain(`kaynak: «${kaynak}» → tufe`);
    }
  });

  test("hiç tanınmayan ad geçersiz girdidir ve geçerli adları yazar", async () => {
    await expect(resmiVeriZarfi(ctx, { kaynak: "lozan" })).rejects.toThrow(/kaynak: tanınmayan ad; yazılabilecekler: .*tufe/);
    await expect(resmiVeriZarfi(ctx, { kaynak: "gdpr" })).rejects.toThrow('resmi_veri(kaynak:"cellar", kimlik:"cellar:32016R0679")');
    await expect(kurumKarariAraZarfi(ctx, { kurum: "ticaret bakanlığı" })).rejects.toThrow(/kurum: tanınmayan ad; bağlı kurumlar: .*kvkk/);
  });
});

// --- Düzeltme turu 1 ------------------------------------------------------------------------------------------------------

type Dugum = { yol: string; alan: string; sema: z.ZodType };

/** Bütün araçların girdi şemaları ve iç düğümleri. */
async function semaDugumleri(): Promise<{ kokler: string[]; dugumler: Dugum[]; sabitler: unknown[] }> {
  const moduller = import.meta.glob<Record<string, unknown>>(["../src/araclar/*.ts", "../src/federasyon.ts", "../src/kunye-dogrula.ts"]);
  const kokler = new Map<string, z.ZodType>();
  for (const yukle of Object.values(moduller)) {
    for (const [ad, deger] of Object.entries(await yukle())) {
      if (/(Girdisi|Kimligi)$/.test(ad) && typeof deger === "object" && deger !== null && "_zod" in deger) kokler.set(ad, deger as z.ZodType);
    }
  }
  const dugumler: Dugum[] = [];
  const sabitler = new Set<unknown>();
  const gez = (sema: any, yol: string, alan: string): void => {
    const def = sema._zod.def;
    dugumler.push({ yol, alan, sema });
    for (const v of [...Object.values(def.entries ?? {}), ...(def.values ?? [])]) sabitler.add(v);
    if (def.innerType) gez(def.innerType, yol, alan);
    if (def.out) gez(def.out, yol, alan);
    if (def.element) gez(def.element, `${yol}[]`, alan);
    for (const [i, s] of (def.options ?? []).entries()) gez(s, `${yol}|${i}`, alan);
    for (const [ad, s] of Object.entries(def.shape ?? {})) gez(s, `${yol}.${ad}`, ad);
  };
  for (const [ad, sema] of kokler) gez(sema, ad, "");
  return { kokler: [...kokler.keys()], dugumler, sabitler: [...sabitler] };
}

test("dönüşüm, şemadan zaten geçen hiçbir değeri değiştirmez (bütün araç şemaları)", async () => {
  const { kokler, dugumler, sabitler } = await semaDugumleri();
  expect(kokler.length).toBeGreaterThanOrEqual(20);
  expect(kokler).toEqual(expect.arrayContaining(["UyumKontrolGirdisi", "SemaTaraGirdisi", "KararAraGirdisi", "ProjeTakipGirdisi"]));
  expect(sabitler).toContain("bilinmiyor");
  const adaylar = [...sabitler, "x", "5", 5, true, "TBK", "Madde 5", "m. 5", "yargitay", "Yargıtay", "DANIŞTAY", "a,b", "a; b", "kira ve tahliye", ["x"], ["bilinmiyor"]];
  const bozulan: string[] = [];
  let gecen = 0;
  for (const { yol, alan, sema } of dugumler) {
    for (const aday of adaylar) {
      if (!sema.safeParse(aday).success) continue;
      gecen++;
      if (turDonustur(sema, aday, alan) !== aday) bozulan.push(`${yol} ${JSON.stringify(aday)}`);
    }
  }
  expect(gecen).toBeGreaterThan(100);
  expect(bozulan).toEqual([]);
});

const UYUM_BILINMIYOR = { ticari_ileti: "bilinmiyor", isleme_sartlari: "bilinmiyor", internet_hizmet_rolleri: "bilinmiyor", kullanici_ulkeleri: "bilinmiyor", sunucu_ulkeleri: "bilinmiyor" };
const redi = async (is: Promise<unknown>): Promise<string> => {
  const hata = await is.then(() => null, (e: unknown) => e);
  expect(hata).toBeInstanceOf(GirdiHatasi);
  return (hata as GirdiHatasi).sorunlar.join("; ");
};

describe("K1: «bilinmiyor» diziye sarılmaz", () => {
  test("uyum_kontrol ve sema_tara profili kabul eder", async () => {
    await expect(uyumKontrolZarfi({ env: {} } as never, { profil: UYUM_BILINMIYOR })).resolves.toMatchObject({ durum: "sonuc_var" });
    await expect(semaTaraZarfi({ env: {} } as never, { sema: "CREATE TABLE k (ad text)", profil: UYUM_BILINMIYOR })).resolves.toMatchObject({ durum: "sonuc_var" });
  });

  test("başka alan hatalıyken de «bilinmiyor» için sorun uydurulmaz", async () => {
    const ileti = await redi(uyumKontrolZarfi({ env: {} } as never, { profil: { ...UYUM_BILINMIYOR, calisan_sayisi: "çok" } }));
    expect(ileti).toContain("calisan_sayisi");
    expect(ileti).not.toMatch(/ticari_ileti|ulkeleri|isleme|internet/);
  });
});

describe("Ö2: uyum araçlarında dizi alanına virgüllü metin", () => {
  test("doğru biçim ve geçerli değerler yazar; öğe sayısı harf sayısı gibi söylenmez", async () => {
    const ileti = await redi(uyumKontrolZarfi({ env: {} } as never, { profil: {}, alanlar: "kvkk,internet" }));
    expect(ileti).toMatch(/^alanlar: dizi olarak yazılmalı, örn\. \["[a-z_]+"\]; yazılabilecekler: /);
    expect(ileti).not.toMatch(/karakter|beklenen tür/);
    const birlesim = await redi(uyumKontrolZarfi({ env: {} } as never, { profil: { ticari_ileti: "sms,eposta" } }));
    expect(birlesim).toContain('profil.ticari_ileti: dizi olarak yazılmalı, örn. ["sms"]');
    expect(birlesim).toContain('"bilinmiyor"');
    expect(await redi(semaTaraZarfi({ env: {} } as never, { paketler: "stripe,twilio" }))).toBe('paketler: dizi olarak yazılmalı, örn. ["…"]; her değer ayrı öğedir');
  });
});

describe("Ö3: ayraçlı ya da serbest söz listesi tek öğe sayılmaz", () => {
  const abonelik = (konular: unknown, kurullar: unknown = []) => ({ islem: "esitle", abonelik: { surum: 1, proje: "x", takip: [], konular, kurullar } });

  test.each(["kira artışı; tahliye taahhüdü", "kira artışı ve tahliye taahhüdü", "kira artışı\ntahliye taahhüdü", "kira artışı"])("konular «%s»: açık hata", (konular) => {
    expect(sorunlar(ProjeTakipGirdisi, abonelik(konular))).toBe('abonelik.konular: dizi olarak yazılmalı, örn. ["…"]; her değer ayrı öğedir');
    expect(sorunlar(ProjeTakipGirdisi, abonelik([], konular))).toContain("abonelik.kurullar: dizi olarak yazılmalı");
  });

  test("noktalı virgüllü metin hiçbir dizi alanında sarılmaz", () => {
    expect(sorunlar(ProjeTakipGirdisi, { islem: "oner", kurallar: "kvkk.a; kvkk.b" })).toContain("kurallar: dizi olarak yazılmalı");
    expect(sorunlar(KararAraGirdisi, { metin: "kira", mahkeme_turu: "İş Mahkemesi; Ticaret Mahkemesi" })).toContain("mahkeme_turu: dizi olarak yazılmalı");
    // «ve» mahkeme adında geçer: bölünmez, ad olduğu gibi kalır.
    expect(girdiDogrula(KararAraGirdisi, { metin: "kira", mahkeme_turu: "Fikri ve Sınai Haklar Hukuk Mahkemesi" })).toMatchObject({ mahkeme_turu: ["Fikri ve Sınai Haklar Hukuk Mahkemesi"] });
  });
});

describe("küçükler", () => {
  test("kunye_dogrula atıf numarası da yol gösterir", () => {
    for (const no of ["TMK", "Borçlar Kanunu"]) {
      expect(sorunlar(KunyeDogrulaGirdisi, { atiflar: [{ tur: "kanun", no, madde: "1" }] }), no).toContain("numarayı mevzuat_ara(ifade:…) ile bulun");
    }
  });

  test("hesapla noktalı tarihin doğrusunu yazar", () => {
    expect(girdiSorunlari({ sure: "cayma", baslangic: "31.12.2026" } as never)).toEqual(["baslangic: takvimde olan bir gün olmalı (YYYY-AA-GG): 2026-12-31 yazın"]);
  });

  test("karar_ara mahkeme: üst mahkeme adının nereye yazılacağı söylenir", () => {
    expect(sorunlar(KararAraGirdisi, { metin: "kira", mahkeme: "yargitay" })).toContain('Yargıtay ya da Danıştay için mahkeme_duzeyi: ["yuksek_yargi"] ve alan');
  });
});
