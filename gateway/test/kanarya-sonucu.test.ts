// Kanarya sonucunun değerlendirmesi (`src/kanarya-sonucu.ts`) — saf işlev, düz Node.
//
// Sağlık ölçütü dört şartın birleşimidir (denetleyici kararı, 2026-12-21; Bedesten `itemType` olayının dersi + inceleme B-I1 kayma sınıflandırması):
//   1. `toplam` (kaynağın bildirdiği sayı) ≥ `beklenen_en_az`;
//   2. ayrıştırılıp DÖNEN öğe sayısı (`ogeler.length`) ≥ `beklenen_en_az`;
//   3. ayrıştırma kayması uyarısı yok (`KAYMA_UYARILARI`: ayristirma_kaymasi_olasi, eksik_esas_no, esas_no_bicimi, tertip_bilinmiyor; önek `bilinmeyen_tur:`);
//   4. adaptörün bildirdiği beklenen künye alanları, dönen öğelerin yarısından fazlasında boş olmamalı (alan kaybı: boş > n/2; uyarısız da kayma sayılır).
// Yalnız `toplam`a bakmak, adaptörün bütün öğeleri ayrıştıramadığı (0 öğe, `toplam` dolu, kayma uyarısı) bir yanıtı canlıda "saglikli" gösterirdi.
// Sınıf adları değişmez: eşik altı ya da kayma `bozuk`; çağrının kendisi başarısızsa `erisilemedi` (bu dosya yalnız çağrı TAMAM iken bakar).

import { describe, expect, test } from "vitest";

import { KANARYA_BOZUK_NEDENLERI, KAYMA_UYARILARI, KAYMA_UYARI_ONEKLERI, alanDoluMu, kanaryaSonucu, kanaryaSonucuNedenli, kayipAlanlar, type KanaryaOlcutu } from "../src/kanarya-sonucu";
import { manifestler } from "../src/manifestler";
import { BILINEN_UYARILAR, BILINEN_UYARI_ONEKLERI, Kunye, type CagriSonucu } from "../src/tipler";

const SIMDI = Date.UTC(2026, 11, 21, 3, 17, 0);
const tamam = (veri: unknown): CagriSonucu => ({ tamam: true, veri });
/** Tam (bütün künye alanları dolu) geçerli bir künye; `ek` ile alan ezilir (`null`/boş metin: alan kaybı). */
const oge = (i: number, ek: Record<string, unknown> = {}): Record<string, unknown> => {
  const kimlik = String(i).padStart(10, "0");
  return Kunye.parse({
    tip: "karar",
    kaynak: "bedesten",
    kimlik: `bedesten:${kimlik}`,
    tur: "YARGITAYKARARI",
    mahkeme: "Yargıtay",
    daire: "9. Hukuk Dairesi",
    esas_no: "2020/1",
    karar_no: "2021/2",
    karar_tarihi: "2021-03-15",
    resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${kimlik}`,
    tr_uri: "tr://yargitay/9-hukuk-dairesi/2020-1/2021-2",
    ...ek,
  }) as Record<string, unknown>;
};
const ogeler = (n: number, ek: Record<string, unknown> = {}): Record<string, unknown>[] => Array.from({ length: n }, (_, i) => oge(i + 1, ek));
/** `AramaSonucu` biçimli kanarya yanıtı: `n` öğe, `toplam`, `uyarilar`. */
const arama = (n: number, toplam: number, uyarilar: unknown = []): CagriSonucu => tamam({ ogeler: ogeler(n), toplam, uyarilar });
/** Öğeleri çağıranın verdiği yanıt (alan kaybı vakaları). */
const aramaOgeli = (liste: unknown[], uyarilar: unknown = []): CagriSonucu => tamam({ ogeler: liste, toplam: 99, uyarilar });
const durum = (enAz: number, sonuc: CagriSonucu, alanlar: readonly string[] = []): string => kanaryaSonucu("bedesten", enAz, sonuc, SIMDI, alanlar).durum;
const neden = (enAz: number, sonuc: CagriSonucu, alanlar: readonly string[] = []) => kanaryaSonucuNedenli("bedesten", enAz, sonuc, SIMDI, alanlar).neden;

describe("kanaryaSonucu: sağlıklı", () => {
  test("öğe sayısı, toplam ve uyarı ölçütlerinin üçü de sağlanır", () => {
    expect(kanaryaSonucu("bedesten", 1, arama(1, 3470), SIMDI)).toMatchObject({ kaynak: "bedesten", durum: "saglikli", toplam: 3470 });
  });

  test("eşiğe tam eşit öğe sayısı ve toplam sağlıklıdır", () => {
    expect(durum(2, arama(2, 2))).toBe("saglikli");
  });

  test("uyarısız `uyarilar` alanı olmayan yanıt (alan yok = uyarı yok) sağlıklıdır", () => {
    expect(durum(1, tamam({ ogeler: ogeler(1), toplam: 1 }))).toBe("saglikli");
  });

  // Kayma OLMAYAN uyarılar: öğe korunmuştur ve alanlar (varsa) ayrıca denetlenir; uyarının kendisi kaynağı sağlıksız göstermez.
  test.each([["boyut_kirpildi"], ["tr_uri_uretilemedi"], ["mukerrer_sayi_var:2"], ["sonuc_tavani_kesildi"], ["filtre_yok_sayildi"]])(
    "kayma OLMAYAN uyarı (%s) kanaryayı bozmaz: öğe kalmıştır, kayma kanıtı değildir",
    (uyari) => {
      expect(durum(1, arama(1, 1, [uyari]))).toBe("saglikli");
    },
  );

  test("beklenen alanların hepsi dolu → sağlıklı", () => {
    expect(durum(1, arama(1, 3470), ["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"])).toBe("saglikli");
  });

  test("çıkış alanları değişmez: yeni alan yok, bozuk/sağlıklıda `sebep` yok", () => {
    const sonuc = kanaryaSonucu("aym", 1, arama(1, 389), SIMDI);
    expect(Object.keys(sonuc).sort()).toEqual(["durum", "kaynak", "toplam", "zaman"]);
  });
});

// Sayfa düzgün okunsa da eksik ya da yanlış olabilir: kaynağın bildiği toplam çok düşmüş ya da süzgeç uygulanmamıştır.
describe("beklenen toplam ve tarih aralığı", () => {
  const ARALIK = { tarih_bas: "2025-01-01", tarih_bit: "2025-12-31" };
  const tarihli = (...tarihler: (string | null)[]): CagriSonucu => aramaOgeli(tarihler.map((t, i) => oge(i + 1, { karar_tarihi: t })));
  const nedeni = (olcut: KanaryaOlcutu, sonuc: CagriSonucu) => kanaryaSonucuNedenli("bedesten", olcut, sonuc, SIMDI).neden;

  test("beklenen_toplam toplama uygulanır, öğe sayısına değil", () => {
    const olcut = { beklenen_en_az: 1, beklenen_toplam: 1700 };
    expect([nedeni(olcut, arama(3, 1700)), nedeni(olcut, arama(3, 1699)), nedeni({ ...olcut, beklenen_toplam: null }, arama(3, 3))]).toEqual([null, "esik_toplam", null]);
    expect(kanaryaSonucu("bedesten", olcut, arama(3, 40), SIMDI)).toMatchObject({ durum: "bozuk", toplam: 40 });
  });

  test("sorulan aralığın dışında tek tarih bile süzgecin uygulanmadığını gösterir", () => {
    const olcut = { beklenen_en_az: 1, govde: { phrase: "kira", ...ARALIK } };
    expect(nedeni(olcut, tarihli("2025-01-01", "2025-06-15", "2025-12-31"))).toBeNull();
    for (const disi of ["2024-12-31", "2026-01-01"]) expect(nedeni(olcut, tarihli("2025-06-15", disi)), disi).toBe("aralik_disi");
    expect(nedeni({ beklenen_en_az: 1, govde: { tarih_bas: "2025-01-01" } }, tarihli("2031-01-01"))).toBeNull(); // üst sınır sorulmadı
    expect(nedeni(olcut, tarihli("2025-06-15", null))).toBeNull(); // yazmayan tarih alan kaybının işidir
  });

  test("sorusu aralık taşımayan kaynakta tarihe bakılmaz", () => {
    for (const govde of [undefined, {}, { gun: "2026-12-18" }]) expect(nedeni({ beklenen_en_az: 1, govde }, tarihli("1990-01-01"))).toBeNull();
  });

  test("tabanlar manifestte, bugünkü toplamların altında", () => {
    const taban = Object.fromEntries(Object.entries(manifestler.kaynaklar).flatMap(([k, m]) => ("beklenen_toplam" in m.kanarya ? [[k, m.kanarya.beklenen_toplam]] : [])));
    expect(taban).toEqual({ aym: 200, bedesten: 1700, kvkk: 300, rekabet: 6_000, tihek: 3_000 });
    const canli: Record<string, number> = { aym: 392, bedesten: 3470, kvkk: 351, rekabet: 10_585, tihek: 5105 }; // 27 Aralık 2026
    for (const [k, t] of Object.entries(taban)) expect(canli[k], k).toBeGreaterThan(t as number);
  });
});

describe("kanaryaSonucu: bozuk (bugünkü hata dahil)", () => {
  // Bedesten `itemType` olayı: kaynak toplam 3470 bildirdi, adaptör hiçbir öğeyi ayrıştıramadı ve `ayristirma_kaymasi_olasi` yazdı.
  test("toplam > 0, 0 öğe, ayristirma_kaymasi_olasi → bozuk (yalnız toplama bakan ölçüt 'saglikli' derdi)", () => {
    const sonuc = kanaryaSonucu("bedesten", 1, arama(0, 3470, ["ayristirma_kaymasi_olasi"]), SIMDI);
    expect(sonuc.durum).toBe("bozuk");
    expect(sonuc.toplam).toBe(3470); // kaynağın bildirdiği sayı değişmez: kanıt olarak kalır
    expect(sonuc).not.toHaveProperty("sebep"); // `sebep` yalnız erisilemedi iken
  });

  test("toplam > 0, 0 öğe, uyarı YOK → bozuk (öğe sayısı ölçütü tek başına yeter)", () => {
    expect(durum(1, arama(0, 3470))).toBe("bozuk");
  });

  test("öğe sayısı eşiğin altında (resmi_gazete benzeri beklenen ≥ 2), toplam yeterli → bozuk", () => {
    expect(durum(2, arama(1, 12))).toBe("bozuk");
  });

  test.each([...KAYMA_UYARILARI])("öğeler yeterli olsa da kayma uyarısı (%s) → bozuk", (uyari) => {
    expect(durum(1, arama(3, 3470, [uyari]))).toBe("bozuk");
  });

  // İnceleme B-I1: kanaryanın örneklemi küçüktür (aym/bedesten `boyut: 3`, mevzuat_gov henüz 1: R-M1); uyarılar öğe sayısı bilmez, örneklenen herhangi bir kayıtta çıkan uyarı kanaryayı bozar. Gerçek aym ve bedesten kayıtlarında bu uyarılar yoktur.
  test.each([["esas_no_bicimi"], ["bilinmeyen_tur:YENITUR"], ["bilinmeyen_tur:X"], ["bilinmeyen_tur:"]])(
    "numara biçimi / tür adı kayması (%s) → bozuk: istekte bilinen tür varken tanınmayan ad dönmesi sistematik kaymadır",
    (uyari) => {
      const sonuc = arama(1, 3470, [uyari]);
      expect(durum(1, sonuc)).toBe("bozuk");
      expect(neden(1, sonuc)).toBe("kayma_uyarisi");
    },
  );

  test("önek eşleşmesi tam önektir: `bilinmeyen_tur` (iki nokta yok) ve başka önekli uyarılar kayma sayılmaz", () => {
    expect(durum(1, arama(1, 1, ["bilinmeyen_tur"]))).toBe("saglikli");
    expect(durum(1, arama(1, 1, ["x_bilinmeyen_tur:A"]))).toBe("saglikli");
    expect(durum(1, arama(1, 1, ["mukerrer_sayi_var:3"]))).toBe("saglikli");
  });

  test("kayma uyarısı başka uyarıların arasında da yakalanır", () => {
    expect(durum(1, arama(2, 9, ["boyut_kirpildi", "bilinmeyen_tur:X", "ayristirma_kaymasi_olasi"]))).toBe("bozuk");
  });

  test("toplam eşiğin altı (öğe sayısı yeterli görünse bile) hâlâ bozuk: eski ölçüt korunur", () => {
    expect(durum(2, arama(2, 1))).toBe("bozuk");
    expect(durum(1, arama(0, 0))).toBe("bozuk");
  });

  test.each<[string, unknown]>([
    ["ogeler yok", { toplam: 5, uyarilar: [] }],
    ["ogeler dizi değil (metin)", { ogeler: "5", toplam: 5, uyarilar: [] }],
    ["ogeler dizi değil (nesne)", { ogeler: { length: 5 }, toplam: 5, uyarilar: [] }],
    ["ogeler null", { ogeler: null, toplam: 5, uyarilar: [] }],
    ["uyarilar dizi değil", { ogeler: ogeler(1), toplam: 5, uyarilar: "ayristirma_kaymasi_olasi" }],
    ["uyarilar null", { ogeler: ogeler(1), toplam: 5, uyarilar: null }],
    ["toplam yok", { ogeler: ogeler(1), uyarilar: [] }],
    ["toplam metin", { ogeler: ogeler(1), toplam: "5", uyarilar: [] }],
    ["ogeler içinde null", { ogeler: [null], toplam: 1, uyarilar: [] }],
    ["ogeler içinde sayı", { ogeler: [1], toplam: 1, uyarilar: [] }],
    ["ogeler içinde metin", { ogeler: ["karar"], toplam: 1, uyarilar: [] }],
    ["ogeler içinde boş nesne", { ogeler: [{}], toplam: 1, uyarilar: [] }],
    ["ogeler içinde geçersiz künye (kimlik/tür eksik)", { ogeler: [{ tip: "karar", kimlik: "x:1" }], toplam: 1, uyarilar: [] }],
    ["bilinmeyen üst düzey alan (AramaSonucu katıdır)", { ogeler: ogeler(1), toplam: 1, uyarilar: [], ek: 1 }],
    ["gövde nesne değil (metin)", "bozuk"],
    ["gövde nesne değil (dizi)", [1, 2, 3]],
    ["gövde null", null],
  ])("AramaSonucu biçiminde olmayan yanıt → bozuk: %s", (_ad, veri) => {
    expect(durum(1, tamam(veri))).toBe("bozuk");
  });

  test("uyarılar dizisinde metin olmayan öğe varsa yanıt biçimi bozuktur → bozuk", () => {
    expect(durum(1, arama(1, 1, [{ x: 1 }]))).toBe("bozuk");
    expect(durum(1, arama(1, 1, [7]))).toBe("bozuk");
  });
});

// İnceleme B-I1 (ikinci kısım): uyarısız alan kaybı. Örnek: kaynak `birimAdi` alanını yeniden adlandırdı → `daire` ve `tr_uri` TÜM öğelerde null olur, adaptör uyarı yazmaz,
// `toplam` ve öğe sayısı yerinde kalır: yalnız uyarıya bakan kanarya "saglikli" derdi.
describe("kanaryaSonucu: alan kaybı (adaptörün bildirdiği beklenen künye alanları)", () => {
  const BEKLENEN = ["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"];

  // `mahkeme` ve `esas_no` şemada null olamaz (boş metin); öteki alanlar null olabilir.
  test.each(BEKLENEN)("tek öğede beklenen alan (%s) boş (null ya da boş metin) → bozuk / alan_kaybi (uyarı yok, sayılar yeterli)", (alan) => {
    const sonuc = aramaOgeli([oge(1, { [alan]: alan === "mahkeme" || alan === "esas_no" ? "" : null })]);
    expect(durum(1, sonuc, BEKLENEN)).toBe("bozuk");
    expect(neden(1, sonuc, BEKLENEN)).toBe("alan_kaybi");
  });

  test("birimAdi yeniden adlandırma senaryosu: daire ve tr_uri her öğede null → bozuk", () => {
    const sonuc = aramaOgeli(ogeler(3, { daire: null, tr_uri: null }));
    expect(durum(1, sonuc, BEKLENEN)).toBe("bozuk");
    expect(neden(1, sonuc, BEKLENEN)).toBe("alan_kaybi");
  });

  test("beklenen alan listesi verilmezse alan denetimi yoktur (listesiz çağrı eski davranış)", () => {
    expect(durum(1, aramaOgeli([oge(1, { daire: null, tr_uri: null })]))).toBe("saglikli");
    expect(durum(1, aramaOgeli([oge(1, { daire: null, tr_uri: null })]), [])).toBe("saglikli");
  });

  test("yalnız bildirilen alanlar denetlenir: bildirilmeyen alanın boşluğu sağlığı bozmaz (kaynağa göre değişen, bilerek boş alan)", () => {
    const sonuc = aramaOgeli([oge(1, { karar_no: null })]);
    expect(durum(1, sonuc, ["mahkeme", "daire", "esas_no", "karar_tarihi", "tr_uri"])).toBe("saglikli");
    expect(durum(1, sonuc, ["karar_no"])).toBe("bozuk");
  });

  test("boş metin ve yalnız boşluktan oluşan metin de boştur", () => {
    expect(durum(1, aramaOgeli([oge(1, { daire: "" })]), ["daire"])).toBe("bozuk");
    expect(durum(1, aramaOgeli([oge(1, { daire: "   \t " })]), ["daire"])).toBe("bozuk");
  });

  test("öğede hiç bulunmayan alan adı boş sayılır (alan yeniden adlandırması/yanlış bildirim sessiz geçmez)", () => {
    expect(durum(1, aramaOgeli([oge(1)]), ["yok_boyle_alan"])).toBe("bozuk");
  });

  // Tek tuhaf kayıt kaynağı sağlıksız göstermesin (çok öğeli kanaryalar: kvkk); sistematik kayıp ise alarm verir: öğelerin YARISINDAN FAZLASI boşsa alan kayıptır.
  test.each([
    [1, 0, "saglikli"],
    [1, 1, "bozuk"],
    [2, 1, "saglikli"],
    [2, 2, "bozuk"],
    [3, 1, "saglikli"],
    [3, 2, "bozuk"],
    [4, 2, "saglikli"],
    [4, 3, "bozuk"],
    [10, 5, "saglikli"],
    [10, 6, "bozuk"],
  ])("%i öğeden %i tanesinde alan boş → %s", (n, bos, beklenen) => {
    const liste = [...ogeler(n - bos), ...Array.from({ length: bos }, (_, i) => oge(100 + i, { tr_uri: null }))];
    expect(durum(1, aramaOgeli(liste), ["tr_uri"])).toBe(beklenen);
  });

  test("0, false ve dolu dizi dolu sayılır; boş dizi boştur", () => {
    expect(alanDoluMu(0)).toBe(true);
    expect(alanDoluMu(false)).toBe(true);
    expect(alanDoluMu([1])).toBe(true);
    expect(alanDoluMu("x")).toBe(true);
    expect(alanDoluMu({ ad: "x" })).toBe(true);
    for (const bos of [null, undefined, "", "  ", [], "\n"]) expect(alanDoluMu(bos), JSON.stringify(bos)).toBe(false);
  });

  test("kayipAlanlar: kayıp alanlar bildirim sırasıyla döner; öğe yoksa hiçbir alan 'kayıp' sayılmaz (öğe eşiği ayrı ölçüttür)", () => {
    const liste = ogeler(2, { daire: null, tr_uri: null });
    expect(kayipAlanlar(liste, ["tr_uri", "esas_no", "daire"])).toEqual(["tr_uri", "daire"]);
    expect(kayipAlanlar([], ["tr_uri"])).toEqual([]);
    expect(kayipAlanlar(liste, [])).toEqual([]);
  });

  test("alan denetimi tek başına: toplam, öğe sayısı ve uyarılar yeterliyken bozuk durumu yalnız alanlardan gelir", () => {
    const sonuc = tamam({ ogeler: ogeler(1, { daire: null }), toplam: 3470, uyarilar: ["boyut_kirpildi"] });
    expect(durum(1, sonuc, ["daire"])).toBe("bozuk");
    expect(durum(1, sonuc, ["esas_no"])).toBe("saglikli");
  });
});

// Bozuk nedeninin görünmesi (inceleme B-M3): çıkış alanları ve `sebep` DEĞİŞMEZ (sözleşmede pinli); neden yalnız bekçi/kanarya GÜNLÜĞÜNE sabit, metinsiz bir kod olarak yazılır.
describe("kanaryaSonucuNedenli: bozuk nedeni (metinsiz kod)", () => {
  test("sonuc alanı kanaryaSonucu ile aynıdır; neden yalnız bozukta doludur", () => {
    for (const sonuc of [arama(1, 5), arama(0, 5), arama(1, 5, ["ayristirma_kaymasi_olasi"]), tamam("x"), { tamam: false, sebep: "zaman_asimi" } as CagriSonucu]) {
      const n = kanaryaSonucuNedenli("bedesten", 1, sonuc, SIMDI);
      expect(n.sonuc).toEqual(kanaryaSonucu("bedesten", 1, sonuc, SIMDI));
      expect(n.neden === null, JSON.stringify(sonuc)).toBe(n.sonuc.durum !== "bozuk");
    }
  });

  test.each<[string, CagriSonucu, number, string | null]>([
    ["sağlıklı", arama(1, 5), 1, null],
    ["erişilemedi (neden değil `sebep` taşır)", { tamam: false, sebep: "hiz_siniri", ayrinti: "x" }, 1, null],
    ["yanıt biçimi: ogeler dizi değil", tamam({ ogeler: "5", toplam: 5, uyarilar: [] }), 1, "yanit_bicimi"],
    ["yanıt biçimi: toplam yok", tamam({ ogeler: ogeler(1), uyarilar: [] }), 1, "yanit_bicimi"],
    ["yanıt biçimi: gövde nesne değil", tamam(null), 1, "yanit_bicimi"],
    ["yanıt biçimi: öğe künye değil", aramaOgeli([{ tip: "karar" }]), 1, "yanit_bicimi"],
    ["toplam eşiğin altı", arama(2, 1), 2, "esik_toplam"],
    ["toplam sıfır", arama(0, 0), 1, "esik_toplam"],
    ["öğe sayısı eşiğin altı", arama(1, 12), 2, "esik_oge"],
    ["0 öğe, uyarı yok", arama(0, 3470), 1, "esik_oge"],
    ["kayma uyarısı", arama(2, 12, ["ayristirma_kaymasi_olasi"]), 1, "kayma_uyarisi"],
    ["0 öğe + kayma uyarısı: kök neden kaymadır (bedesten itemType olayı)", arama(0, 3470, ["ayristirma_kaymasi_olasi"]), 1, "kayma_uyarisi"],
  ])("%s → %s", (_ad, sonuc, enAz, beklenen) => {
    expect(neden(enAz, sonuc)).toBe(beklenen);
  });

  test("alan kaybı → alan_kaybi (öteki ölçütler tutuyorsa)", () => {
    expect(neden(1, aramaOgeli([oge(1, { daire: null })]), ["daire"])).toBe("alan_kaybi");
  });

  test("sabit kod kümesi: hepsi küçük harf/alt çizgi (günlükte kaynak metni olamaz), tekrarsız", () => {
    expect([...KANARYA_BOZUK_NEDENLERI]).toEqual(["yanit_bicimi", "esik_toplam", "kayma_uyarisi", "esik_oge", "alan_kaybi", "aralik_disi"]);
    for (const k of KANARYA_BOZUK_NEDENLERI) expect(k).toMatch(/^[a-z_]{1,32}$/);
    expect(new Set(KANARYA_BOZUK_NEDENLERI).size).toBe(KANARYA_BOZUK_NEDENLERI.length);
  });
});

describe("kanaryaSonucu: erisilemedi (değişmez)", () => {
  test("çağrı başarısızsa erisilemedi, sebep taşınır, toplam null", () => {
    expect(kanaryaSonucu("aym", 1, { tamam: false, sebep: "hiz_siniri", ayrinti: "x" }, SIMDI)).toMatchObject({ durum: "erisilemedi", toplam: null, sebep: "hiz_siniri" });
  });
});

describe("KAYMA_UYARILARI", () => {
  test("ayrıştırma/numara kaymasını gösteren uyarılar; hepsi uyarı kaydında (BILINEN_UYARILAR) kayıtlı", () => {
    expect([...KAYMA_UYARILARI]).toEqual(["ayristirma_kaymasi_olasi", "eksik_esas_no", "esas_no_bicimi", "tertip_bilinmiyor"]);
    for (const u of KAYMA_UYARILARI) expect(BILINEN_UYARILAR as readonly string[], u).toContain(u);
  });

  // 12b inceleme I-1 (c355279): Kanun künyesinde Düstur tertibi yok/okunamayan/1–5 dışı ise adaptör `tertip_bilinmiyor` yazar ve `tr_uri` düşer (tertip 1–3 sessizdir). Kanarya sorguları GÜNCEL
  // bir kanun (tertip 5) döndürdüğü için gerçek kayıtta uyarı çıkmaz: çıkması kaynak biçiminin kaydığına işaret eder, yanlış alarm değildir.
  test("tertip_bilinmiyor (Kanun künyesinde tertip okunamadı) → bozuk ve neden kayma_uyarisi", () => {
    expect(durum(1, arama(1, 1, ["tertip_bilinmiyor"]))).toBe("bozuk");
    expect(neden(1, arama(1, 1, ["tertip_bilinmiyor"]))).toBe("kayma_uyarisi");
    expect(neden(1, arama(3, 3470, ["tertip_bilinmiyor"]), ["tr_uri"])).toBe("kayma_uyarisi"); // öğe/alan eşikleri tutsa da
  });

  test("kayma önekleri (bilinmeyen_tur:) uyarı kaydındaki öneklerdendir", () => {
    expect([...KAYMA_UYARI_ONEKLERI]).toEqual(["bilinmeyen_tur:"]);
    for (const onek of KAYMA_UYARI_ONEKLERI) expect(BILINEN_UYARI_ONEKLERI as readonly string[], onek).toContain(onek);
  });

  test("kayma OLMAYAN önekli uyarılar kayıtlı kalır ve kayma sayılmaz (yalnız KAYMA_UYARI_ONEKLERI)", () => {
    for (const onek of BILINEN_UYARI_ONEKLERI.filter((o) => !(KAYMA_UYARI_ONEKLERI as readonly string[]).includes(o))) {
      expect(durum(1, arama(1, 1, [`${onek}x`])), onek).toBe("saglikli");
    }
  });
});
