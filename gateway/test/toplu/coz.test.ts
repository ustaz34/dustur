// `toplu_sorgu` girdisinin çözülmesi (`src/toplu/coz.ts`): tek atıflı öge, işin istek ve okuma ihtiyacı, `kalanlar`. Saf mantık: düz Node, ağ ve arşiv yok. Manifestler gerçektir, atıflar ve konular sentetiktir.

import { describe, expect, test } from "vitest";

import { ARAMA_AZAMI, GIRDI_AZAMI_KARAKTER, TopluSorguGirdisi } from "../../src/araclar/toplu-sorgu";
import { manifestler } from "../../src/manifestler";
import { aramaCoz, atifCoz, belgeCoz, kalanlariKur, planIstegi, type AdayAramasi } from "../../src/toplu/coz";

type Json = any;
const YOKLUK = /yok|bulunama|bulunm|0 kay[ıi]t/iu;
const ACIKLAMA_AZAMI = 60;

/** Çözülmesi beklenen ögenin açıklaması; çözülürse test düşer. */
const reddi = (s: { tamam: true } | { tamam: false; aciklama: string }): string => {
  if (s.tamam) throw new Error("çözüldü");
  expect(s.aciklama.length).toBeLessThanOrEqual(ACIKLAMA_AZAMI);
  expect(s.aciklama).not.toMatch(YOKLUK);
  expect(s.aciklama).not.toMatch(/[()[\]«»*<>`"\\]/u); // döküm bu işaretleri atar (alan adındaki alt çizgi kalır): açıklama olduğu gibi okunsun
  return s.aciklama;
};
const cozulen = <T extends { tamam: boolean }>(s: T): Extract<T, { tamam: true }> => {
  if (!s.tamam) throw new Error(`çözülmedi: ${(s as unknown as { aciklama: string }).aciklama}`);
  return s as Extract<T, { tamam: true }>;
};

describe("atifCoz", () => {
  test("tek_atif_cozulur", () => {
    const kanun = cozulen(atifCoz("TBK m. 344"));
    expect(kanun.atif).toMatchObject({ tur: "kanun", no: "6098", madde: "344" });
    expect(kanun.soz).toBe("TBK m. 344");
    const karar = cozulen(atifCoz("Yargıtay 3. HD, 2020/1234 E., 2021/567 K."));
    expect(karar.atif).toMatchObject({ tur: "karar", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2020/1234", karar_no: "2021/567" });
  });

  // Ajanın yazdığı üç söz (24 Aralık 2026); ilki «maddenin kanunu okunamadı» almıştı.
  test("ciplak_numarali_atif_cozulur", () => {
    for (const [metin, no, madde] of [["2004 m. 68", "2004", "68"], ["6100 m. 317", "6100", "317"], ["6102 m. 5/A", "6102", "5/A"]] as const) {
      expect(cozulen(atifCoz(metin)).atif, metin).toMatchObject({ tur: "kanun", no, madde });
    }
  });

  test("suren_cumledeki_2004_kanundur", () => {
    expect(cozulen(atifCoz("2004 m. 62 uyarınca")).atif).toMatchObject({ tur: "kanun", no: "2004", madde: "62" });
  });

  // Ajan numarayı zaten yazmış olabilir (`2004 m. 68 vd.`): ileti okunan yazımı gösterir ve dökümde kesilmeden durur.
  test("okunamayan_kanunun_iletisi_okunan_bir_yazim_gosterir", () => {
    for (const metin of ["2004 m. 68 vd.", "2004 m. 68 itirazın kaldırılması", "2004 geçici m. 10", "TBK 2004 m. 5", "Davacı 2004 m. 68"]) {
      const ileti = reddi(atifCoz(metin));
      expect(ileti, metin).toBe("maddenin kanunu okunamadı; örnek: 2004 sayılı Kanun m. 68");
      expect(cozulen(atifCoz(ileti.split("örnek: ")[1]!)).atif).toMatchObject({ tur: "kanun", no: "2004", madde: "68" });
      expect(ileti.length).toBeLessThanOrEqual(60); // `dokum.ts` `ACIKLAMA_AZAMI`
    }
  });

  test("iki_atifli_oge_gecersiz", () => {
    for (const metin of ["TBK m. 344 ve TBK m. 345", "TBK m. 344; Yargıtay 3. HD, 2020/1234 E., 2021/567 K."]) expect(reddi(atifCoz(metin)), metin).toContain("tek atıf");
  });

  test("atifsiz_oge_yok_demez", () => {
    for (const metin of ["", "   ", "kira bedelinin tespiti", "belirsiz bir söz 344"]) expect(reddi(atifCoz(metin)), metin).toContain("okunamadı");
  });

  // Okunan atfın yanında okunamayan bir numara ya da madde daha varsa öge tek atıf değildir: yalnız okunanı doğrulamak öbürünü sessizce düşürürdü.
  test("yanindaki_okunamayan_parca_sessizce_dusmez", () => {
    expect(reddi(atifCoz("TBK m. 344 ve 2019/55-66 sayılı karar"))).toMatch(/^bir numara okunamadı/);
    expect(reddi(atifCoz("TBK m. 344 ve Sentetik Kanun'un 5. maddesi"))).toMatch(/^maddenin kanunu okunamadı/);
    expect(reddi(atifCoz("aynı Kanun'un 350. maddesi"))).toMatch(/^maddenin kanunu okunamadı/);
  });

  // Dördü birlikte geçmezse `kunyeDogrulaDetay` yanlış kanun adını ve geçersiz fıkrayı göremez.
  test("ayiklayicinin_bildikleri_tasinir", () => {
    const fikra = cozulen(atifCoz("TBK m. 344 ikinci fıkra"));
    expect(fikra.bilgi.gecersizFikra || (fikra.atif.tur === "kanun" && fikra.atif.fikra === 2)).toBe(true);
    const son = cozulen(atifCoz("TBK m. 344 son fıkra"));
    expect(son.bilgi).toEqual({ gecersizFikra: true, tanimdanGelen: null, zincirdenGelen: false });
    const tanimli = cozulen(atifCoz("4077 sayılı Tüketicinin Korunması Hakkında Kanun. Tüketicinin Korunması Hakkında Kanun m. 60"));
    expect(tanimli.bilgi).toEqual({ gecersizFikra: false, tanimdanGelen: expect.objectContaining({ no: "6502" }), zincirdenGelen: false });
    expect(cozulen(atifCoz("6098 sayılı Türk Ceza Kanunu m. 3")).soz).toContain("Türk Ceza Kanunu");
  });

  test("aciklama_girdiyi_yankilamaz", () => {
    const gizli = "Müvekkil Ayşe Örnek hakkında";
    expect(reddi(atifCoz(gizli))).not.toMatch(/Ayşe|Örnek|Müvekkil/u);
  });
});

describe("aramaCoz", () => {
  const ihtiyaci = (arac: "karar_ara" | "mevzuat_ara" | "kurum_karari_ara", girdi: Record<string, unknown>) => {
    const { ihtiyac, kovalar } = cozulen(aramaCoz(arac, girdi, manifestler));
    return { toplam: ihtiyac.toplam, karar: ihtiyac.karar, kovalar };
  };

  test("karar_ihtiyaci_plandan", () => {
    expect(ihtiyaci("karar_ara", { metin: '"kira tespit davası"' })).toEqual({ toplam: 1, karar: 1, kovalar: ["bedesten"] });
    expect(ihtiyaci("karar_ara", { metin: "kira tespit davası" })).toEqual({ toplam: 2, karar: 2, kovalar: ["bedesten"] });
    expect(ihtiyaci("karar_ara", { esas_no: "2024/12" })).toEqual({ toplam: 1, karar: 1, kovalar: ["bedesten"] });
    // AYM karar payından düşmez; iki dava türü ayrı sorulur.
    expect(ihtiyaci("karar_ara", { metin: '"ifade özgürlüğü"', mahkeme_duzeyi: ["anayasa"] })).toEqual({ toplam: 2, karar: 0, kovalar: ["aym"] });
    expect(ihtiyaci("karar_ara", { metin: "ifade özgürlüğü ihlali", mahkeme_duzeyi: ["anayasa"] })).toEqual({ toplam: 4, karar: 0, kovalar: ["aym"] });
    // İki kaynaklı aramada asıl kova Bedesten'dir: AYM'nin engeli işi hiç başlatmamış olmasın.
    expect(ihtiyaci("karar_ara", { metin: '"ifade özgürlüğü"', mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] })).toEqual({ toplam: 3, karar: 1, kovalar: ["bedesten"] });
  });

  // Daire adı ve «emsal karar» gibi sözler aramadan önce atılır: ihtiyaç gerçekten gidecek sorguya göredir.
  test("ihtiyac_sadelesmis_metne_gore", () => {
    expect(ihtiyaci("karar_ara", { metin: "3. Hukuk Dairesi tahliye" })).toEqual({ toplam: 1, karar: 1, kovalar: ["bedesten"] });
  });

  test("uyusmazlik_aramasi_iki_istektir", () => {
    const ara = { kaynak: "uyusmazlik", islem: "ara", parametreler: { metin: "görev uyuşmazlığı" } };
    expect(planIstegi([ara])).toBe(2); // form durumu ve arama
    expect(planIstegi([{ ...ara, parametreler: { esas_no: "2026/510" } }])).toBe(2);
    expect(planIstegi([{ ...ara, parametreler: {} }])).toBe(1); // yalnız liste
    expect(planIstegi([{ kaynak: "uyusmazlik", islem: "getir", parametreler: { esas_no: "2026/510" } }])).toBe(1);
    expect(planIstegi([{ kaynak: "bedesten", islem: "ara", parametreler: { phrase: "görev" } }, ara])).toBe(3);
  });

  test("oburlerinin_ihtiyaci", () => {
    expect(ihtiyaci("mevzuat_ara", { ifade: "İş Kanunu" })).toEqual({ toplam: 3, karar: 0, kovalar: ["bedesten"] });
    expect(ihtiyaci("kurum_karari_ara", { kurum: "kvkk", sorgu: "kamera" })).toEqual({ toplam: 1, karar: 0, kovalar: ["kvkk"] });
    expect(ihtiyaci("kurum_karari_ara", { kurum: "kvkk" })).toEqual({ toplam: 1, karar: 0, kovalar: ["kvkk"] });
    expect(ihtiyaci("kurum_karari_ara", { kurum: "kvkk", sorgu: "işyerinde kamera kaydı açık rıza" })).toEqual({ toplam: 3, karar: 0, kovalar: ["kvkk"] });
    expect(ihtiyaci("kurum_karari_ara", { kurum: "kvkk", sorgu: "işyerinde kamera kaydı açık rıza", sayfa: 2 })).toEqual({ toplam: 1, karar: 0, kovalar: ["kvkk"] });
    expect(ihtiyaci("kurum_karari_ara", { kurum: "gib", sorgu: "işyerinde kamera kaydı açık rıza" })).toEqual({ toplam: 0, karar: 0, kovalar: [] }); // kapalı kuruma istek gitmez
  });

  test("okuma_ihtiyaci_arsive_bakan_aramada", () => {
    const okuma = (arac: "karar_ara" | "mevzuat_ara" | "kurum_karari_ara", girdi: Record<string, unknown>) => cozulen(aramaCoz(arac, girdi, manifestler)).ihtiyac.okuma;
    expect(okuma("karar_ara", { metin: '"kira tespit davası"' })).toBe(500_000);
    expect(okuma("karar_ara", { metin: '"kira tespit davası"', karar_no: "2021/5" })).toBe(1_000_000); // sıcak metin araması ve soğuk künye araması
    expect(okuma("karar_ara", { metin: '"kira tespit davası"', sayfa: 2 })).toBe(0); // arşive yalnız ilk sayfada bakılır
    expect(okuma("karar_ara", { metin: '"kira"', bedesten_turler: ["KYB"] })).toBe(0);
    expect(okuma("mevzuat_ara", { ifade: "kıdem tazminatı" })).toBe(500_000);
    expect(okuma("mevzuat_ara", { mevzuat_no: "6098" })).toBe(0);
    expect(okuma("kurum_karari_ara", { kurum: "kvkk", sorgu: "kamera" })).toBe(0);
  });

  test("konu_once_arsivde", () => {
    const once = (girdi: Record<string, unknown>) => cozulen(aramaCoz("mevzuat_ara", girdi, manifestler)).arsivOnce;
    expect(once({ ifade: "kıdem tazminatı" })).toBe(true);
    for (const girdi of [{ ifade: "İş Kanunu" }, { ifade: "6098" }, { mevzuat_no: "6098", ifade: "kira" }, { ifade: "kıdem tazminatı", sayfa: 2 }]) expect(once(girdi), JSON.stringify(girdi)).toBe(false);
    expect(cozulen(aramaCoz("karar_ara", { metin: "kıdem tazminatı" }, manifestler)).arsivOnce).toBe(false);
  });

  test("semaya_uymayan_girdi_gecersiz", () => {
    const gizli = "gizli-deger";
    for (const [arac, girdi] of [
      ["karar_ara", {}],
      ["karar_ara", { metin: "kira", [gizli]: 1 }],
      ["karar_ara", { metin: "***" }], // şemadan geçer, aranacak söz taşımaz
      ["mevzuat_ara", { ifade: "k" }],
      ["mevzuat_ara", { ifade: ". , ;" }],
      ["kurum_karari_ara", { sorgu: gizli }],
    ] as const) {
      const aciklama = reddi(aramaCoz(arac, girdi, manifestler));
      expect(aciklama, JSON.stringify(girdi)).not.toContain(gizli);
    }
  });
});

describe("belgeCoz", () => {
  test("resmi_veri_kimligi: «aynen yazın» denmez, aracın o olduğu söylenir; etkin olmayan kaynağınki tanınmaz", () => {
    const coz = (kimlik: string, m: typeof manifestler = manifestler): string => reddi(belgeCoz({ ad: "b1", kimlik }, m));
    for (const kimlik of ["hcch:24", " ab_baskanligi:1980-1-80-okk-tr", "tbmm:11543/4329"]) expect(coz(kimlik), kimlik).toBe("bu kimlik resmi veri aracınındır, toplu sorguda açılmaz");
    const kapali = structuredClone(manifestler) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kapali.kaynaklar["hcch"]!.durum = "olculecek";
    expect(coz("hcch:24", kapali as unknown as typeof manifestler)).toContain("aynen yazın");
    for (const kimlik of ["hcch", "hcchx:24", "toString:1", "rtuk"]) expect(coz(kimlik), kimlik).toContain("aynen yazın");
  });

  test("adres_araci_belirler", () => {
    const isi = (b: Json) => {
      const s = cozulen(belgeCoz({ ad: "b1", ...b }, manifestler));
      return [s.arac, s.girdi, s.ihtiyac.toplam, s.ihtiyac.karar, s.kovalar];
    };
    expect(isi({ tr_uri: "tr://kanun/6098/m344" })).toEqual(["mevzuat_getir", { tr_uri: "tr://kanun/6098/m344" }, 2, 0, ["bedesten"]]);
    expect(isi({ tr_uri: "tr://yonetmelik/46293", sorgu: "izin" })).toEqual(["mevzuat_getir", { tr_uri: "tr://yonetmelik/46293", sorgu: "izin" }, 2, 0, ["bedesten"]]);
    expect(isi({ tr_uri: "tr://yargitay/3-hukuk-dairesi/2020-1234/2021-567" })).toEqual(["karar_getir", { tr_uri: "tr://yargitay/3-hukuk-dairesi/2020-1234/2021-567" }, 1, 1, ["bedesten"]]);
    expect(isi({ kimlik: "bedesten:1", sorgu: "kira" })).toEqual(["karar_getir", { kimlik: "bedesten:1", sorgu: "kira" }, 1, 1, ["bedesten"]]);
    expect(isi({ kimlik: "aym:NormDenetimi:1a" })).toEqual(["karar_getir", { kimlik: "aym:NormDenetimi:1a" }, 1, 0, ["aym"]]);
    expect(isi({ kimlik: "kvkk:2020-1" })).toEqual(["karar_getir", { kimlik: "kvkk:2020-1" }, 1, 0, ["kvkk"]]);
    for (const kimlik of ["uyusmazlik:2026-510", "uyusmazlik:2026/510", "uyusmazlik:2026-510:2026-410"]) expect(isi({ kimlik })).toEqual(["karar_getir", { kimlik }, 1, 0, ["uyusmazlik"]]); // belgenin adresi esas numarasından kurulur
    const kapali = structuredClone(manifestler) as unknown as { kaynaklar: Record<string, object> };
    Object.assign(kapali.kaynaklar["uyusmazlik"]!, { metin: "yok" });
    expect(cozulen(belgeCoz({ ad: "b1", kimlik: "uyusmazlik:2026-510" }, kapali as unknown as typeof manifestler)).ihtiyac.toplam).toBe(2); // metni kapalıysa ve künyesi saklı değilse numarayla aranır
    expect(isi({ kimlik: "danistay:1" })).toEqual(isi({ kimlik: "bedesten:1" }).with(1, { kimlik: "danistay:1" })); // arşivde yoksa Bedesten'den açılır
    expect(isi({ kimlik: "korpus:yargitay:1" })).toEqual(["karar_getir", { kimlik: "korpus:yargitay:1" }, 0, 0, []]); // canlı karşılığı olmayan arşiv kararı
  });

  test("acilamayan_adres_gecersiz", () => {
    for (const b of [{ tr_uri: "https://ornek.invalid/1" }, { tr_uri: "tr://rg/2020-01-01/1" }, { kimlik: "bedesten_mevzuat:1" }, { kimlik: "bilinmeyen" }]) reddi(belgeCoz({ ad: "b1", ...b }, manifestler));
  });
});

// --- kalanlar ----------------------------------------------------------------------------------------------------------------

const adayi = (atif: string, konu: string, arac: AdayAramasi["arac"] = "mevzuat_ara"): AdayAramasi => ({ atif, arac, girdi: arac === "mevzuat_ara" ? { ifade: konu } : { metin: `"${konu}"`, alan: ["hukuk"] } });
const kabul = (v: unknown): boolean => TopluSorguGirdisi.safeParse(v).success;

describe("kalanlariKur", () => {
  const g = (): Json => ({
    atiflar: [
      { ad: "a1", atif: "TBK m. 344", konu: "kira bedeli" },
      { ad: "a2", atif: "TBK m. 950", konu: "haksız fiil" },
    ],
    aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: '"kira"' } }],
    belgeler: [{ ad: "b1", kimlik: "bedesten:1" }],
  });

  test("is_kalmadiysa_null", () => expect(kalanlariKur(g(), { adlar: new Set(), adayAramalari: [] })).toBeNull());

  test("ogeler_aynen_ve_girdi_sirasiyla", () => {
    expect(kalanlariKur(g(), { adlar: new Set(["b1", "k1", "a2"]), adayAramalari: [] })).toEqual({ atiflar: [g().atiflar[1]], aramalar: g().aramalar, belgeler: g().belgeler });
    expect(Object.keys(kalanlariKur(g(), { adlar: new Set(["b1"]), adayAramalari: [] })!)).toEqual(["belgeler"]); // boş liste yazılmaz
  });

  test("kalan_aday_arama_olarak_yazilir", () => {
    const kalan = kalanlariKur(g(), { adlar: new Set(["k1"]), adayAramalari: [adayi("a2", "haksız fiil")] });
    expect(kalan).toEqual({ aramalar: [...g().aramalar, { ad: "aday-1", arac: "mevzuat_ara", girdi: { ifade: "haksız fiil" } }] });
    expect(kabul(kalan)).toBe(true);
  });

  test("aday_adi_girdideki_adla_cakismaz", () => {
    const girdi = { ...g(), aramalar: [{ ad: "aday-1", arac: "karar_ara", girdi: { metin: '"kira"' } }] };
    const kalan = kalanlariKur(girdi, { adlar: new Set(), adayAramalari: [adayi("a1", "kira bedeli"), adayi("a2", "haksız fiil")] }) as Json;
    expect(kalan.aramalar.map((a: Json) => a.ad)).toEqual(["aday-2", "aday-3"]); // `aday-1` bitmiş bir işin adı: aynı adla başka iş gelirse ajan karıştırır
  });

  test("ayni_aday_aramasi_bir_kez_yazilir", () => {
    const kalan = kalanlariKur(g(), { adlar: new Set(), adayAramalari: [adayi("a1", "kira bedeli"), adayi("a2", "kira bedeli"), adayi("a3", "tahliye")] }) as Json;
    expect(kalan.aramalar.map((a: Json) => a.ad)).toEqual(["aday-1", "aday-2"]);
  });

  test("onu_asan_aday_atif_kalir", () => {
    const girdi = { ...g(), aramalar: Array.from({ length: 9 }, (_, i) => ({ ad: `k${i}`, arac: "karar_ara", girdi: { metin: '"kira"' } })) };
    const kalan = kalanlariKur(girdi, { adlar: new Set(girdi.aramalar.map((a: Json) => a.ad as string)), adayAramalari: [adayi("a1", "kira bedeli"), adayi("a2", "haksız fiil")] }) as Json;
    expect(kalan.aramalar).toHaveLength(ARAMA_AZAMI);
    expect(kalan.atiflar).toEqual([girdi.atiflar[1]]);
    expect(kabul(kalan)).toBe(true);
  });

  test("kalanlar_her_durumda_semadan_gecer", () => {
    let tohum = 20261224;
    const rast = (n: number): number => {
      tohum = (Math.imul(tohum, 1103515245) + 12345) & 0x7fffffff;
      return tohum % n;
    };
    const boy = (v: unknown): number => JSON.stringify(v).length;
    let [buyuk, atifKalan, aramaOlan] = [0, 0, 0];
    for (let tur = 0; tur < 200; tur++) {
      const uzun = tur % 4 === 0; // sınıra dayanan girdi
      const girdi: Json = {
        atiflar: Array.from({ length: uzun ? 20 : 1 + rast(20) }, (_, i) => ({ ad: `a${i}`, atif: `TBK m. ${1 + rast(649)}${uzun ? " ".repeat(rast(60)) : ""}`, ...(uzun || rast(3) > 0 ? { konu: `konu ${"k".repeat(uzun ? 90 + rast(20) : rast(100))}${rast(9)}` } : {}) })),
        aramalar: Array.from({ length: uzun ? 5 + rast(6) : rast(11) }, (_, i) => ({ ad: `k${i}`, arac: "karar_ara", girdi: { metin: `"söz ${"x".repeat(uzun ? 200 : rast(40))}"` } })),
        belgeler: Array.from({ length: uzun ? 5 : rast(6) }, (_, i) => ({ ad: `b${i}`, kimlik: `bedesten:${i}`, sorgu: "s".repeat(1 + rast(80)) })),
      };
      while (boy(girdi) > GIRDI_AZAMI_KARAKTER) girdi.belgeler.length > 1 ? girdi.belgeler.pop() : girdi.aramalar.length > 5 ? girdi.aramalar.pop() : (girdi.atiflar.find((a: Json) => a.konu.length > 20).konu = "konu kısa");
      if (uzun) for (const a of girdi.atiflar) a.atif += " ".repeat(Math.min(200 - a.atif.length, Math.max(0, GIRDI_AZAMI_KARAKTER - boy(girdi)))); // tam sınıra tamamla
      expect(kabul(girdi), `tur ${tur}: girdi`).toBe(true);
      if (boy(girdi) > 7_900) buyuk++;
      const adaylar = girdi.atiflar.filter((a: Json) => a.konu !== undefined && rast(4) === 0).map((a: Json) => adayi(a.ad, a.konu, rast(2) === 0 ? "karar_ara" : "mevzuat_ara"));
      const adayAdlari = new Set(adaylar.map((a: AdayAramasi) => a.atif));
      const adlar = new Set<string>([...girdi.atiflar, ...girdi.aramalar, ...girdi.belgeler].map((o: Json) => o.ad as string).filter((ad) => !adayAdlari.has(ad) && (uzun || rast(2) === 0)));
      const kalan = kalanlariKur(girdi, { adlar, adayAramalari: adaylar }) as Json;
      if (adlar.size === 0 && adaylar.length === 0) {
        expect(kalan, `tur ${tur}`).toBeNull();
        continue;
      }
      expect(kabul(kalan), `tur ${tur}: ${JSON.stringify(TopluSorguGirdisi.safeParse(kalan).error?.issues)}`).toBe(true);
      // Hiçbir iş kaybolmaz: kalan ögeler aynen durur, aday araması ya arama ya da konulu atıf olarak yazılır.
      const yazilan = [...(kalan.atiflar ?? []), ...(kalan.aramalar ?? []), ...(kalan.belgeler ?? [])];
      for (const o of [...girdi.atiflar, ...girdi.aramalar, ...girdi.belgeler]) if (adlar.has(o.ad)) expect(yazilan, `tur ${tur}: ${o.ad}`).toContainEqual(o);
      for (const a of adaylar) {
        const arama = yazilan.some((o: Json) => o.arac === a.arac && JSON.stringify(o.girdi) === JSON.stringify(a.girdi));
        const atif = yazilan.some((o: Json) => o.ad === a.atif && o.konu !== undefined);
        expect(arama !== atif, `tur ${tur}: ${a.atif}`).toBe(true);
        if (arama) aramaOlan++;
        else atifKalan++;
      }
    }
    expect(Math.min(buyuk, atifKalan, aramaOlan)).toBeGreaterThan(10); // üç yol da denendi
  });
});

test("bitişik arayan liste kurumunda kısa sözlerin isteği de ayrılır (yalnız 1. sayfa)", () => {
  const pay = (girdi: Record<string, unknown>): number => cozulen(aramaCoz("kurum_karari_ara", girdi, manifestler)).ihtiyac.toplam;
  expect(pay({ kurum: "tihek", sorgu: "engellilik işe alım" })).toBe(3); // başlık araması yok
  expect(pay({ kurum: "rtuk", sorgu: "mozaiklenmeden çocuk" })).toBe(4);
  expect(pay({ kurum: "tihek", sorgu: "engellilik işe alım", sayfa: 2 })).toBe(1);
  expect(pay({ kurum: "tihek", sorgu: "engellilik" })).toBe(1);
  expect(pay({ kurum: "tbb", sorgu: "avukat dosyayı takip etmeme" })).toBe(3); // asıl arama ve iki kısa söz
});

test("yedek söz yoksa başlık araması olmayan sitede tek istek ayrılır", () => {
  const pay = (kurum: string, sorgu: string): number => cozulen(aramaCoz("kurum_karari_ara", { kurum, sorgu }, manifestler)).ihtiyac.toplam;
  expect(pay("tihek", "ayrımcılık yasağı")).toBe(1);
  expect(pay("tbb", "a b c")).toBe(1);
  expect(pay("sayistay", "belediye harcırah fazla ödeme")).toBe(3);
  expect(pay("tbb", "2026/907")).toBe(2);
});
