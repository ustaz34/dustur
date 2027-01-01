// Bütün günler sınavı: bayram listesi olan yılların HER günü, sürelerin HER koşuluyla gerçek katalogdan hesaplatılır.
//
// Üç ayrı soru sorulur:
//  1. Sonuç, kuralların ikinci ve bağımsız bir yazımıyla (`BagimsizSayim`) aynı mı? İkinci yazım `src/hesap`tan hiçbir işlev almaz; süre sayıları da kanundan elle yazılmıştır.
//  2. Her zaman tutması gereken iddialar hiçbir günde bozuluyor mu?
//  3. Sınav yanlışı görebiliyor mu? Bilerek yanlış yazılmış iddialarda karşı örnek, bilerek bozulmuş kurallarda fark ÇIKMALIDIR; çıkmazsa ilk iki sorunun cevabı bir şey göstermez.

import { beforeAll, describe, expect, test } from "vitest";

import { gomuluSureler } from "../../src/hesap/gomulu-sureler";
import { HESAP_SURELERI, type HesapGirdisi, type HesapSuresi } from "../../src/hesap/tipler";
import { sureHesapla } from "../../src/hesap/yurut";
import { BUGUN, gercekKurallar } from "./ornek-katalog";

// --- bağımsız yazım ---------------------------------------------------------------------------------------------

const ILK_YIL = 2022;
const SON_YIL = 2028;
/** Son başlangıç: en uzun süre (elektronik tebliğ + 60 gün) ve bayram uzaması yıl sonunu aşmasın. */
const SON_BASLANGIC = "2028-09-30";

const artik = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Ardışık bütün günler; bir günün sırası dizideki yeridir. `Date` kullanılmaz. */
const GUNLER: string[] = [];
for (let y = ILK_YIL; y <= SON_YIL; y++) {
  [31, artik(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].forEach((uzunluk, ay) => {
    for (let g = 1; g <= uzunluk; g++) GUNLER.push(`${y}-${String(ay + 1).padStart(2, "0")}-${String(g).padStart(2, "0")}`);
  });
}
const SIRA = new Map(GUNLER.map((g, i) => [g, i]));
const sira = (g: string): number => {
  const i = SIRA.get(g);
  if (i === undefined) throw new Error(`gün dizide yok: ${g}`);
  return i;
};
/** 1 Ocak 2022 cumartesidir. 0 pazar … 6 cumartesi. */
const haftaninGunu = (i: number): number => (6 + i) % 7;

type Kurallar = { arifeYarim: boolean; kurban: number; donemSonu: string; donemBitisi: string; elektronik: number; cumartesiTatil: boolean; aySonuKisalir: boolean };
/** 2429 m.1–2; 6100 m.102, 104; 2577 m.8, 61; 7201 m.7/a. */
const KANUN: Kurallar = { arifeYarim: true, kurban: 4, donemSonu: "08-31", donemBitisi: "09-07", elektronik: 5, cumartesiTatil: true, aySonuKisalir: true };

type Birim = "gun" | "is_gunu" | "hafta" | "ay";
type Rejim = "susuyor" | "iik" | "donemli";
type Sure = { n: number; birim: Birim; rejim: Rejim; ara?: "uygulanir" | "tartismali" | "uygulanmaz"; teblig?: true };
const SURELER: Record<HesapSuresi, Sure> = {
  kvkk_basvuru_yaniti: { n: 30, birim: "gun", rejim: "susuyor" },
  kvkk_kurula_sikayet: { n: 30, birim: "gun", rejim: "susuyor" }, // başvurudan 60 gün ayrıca
  kvkk_kurula_belge: { n: 15, birim: "gun", rejim: "susuyor" },
  kvkk_kurul_karari_uygulama: { n: 30, birim: "gun", rejim: "susuyor", teblig: true },
  kvkk_standart_sozlesme_bildirimi: { n: 5, birim: "is_gunu", rejim: "susuyor" },
  cayma: { n: 14, birim: "gun", rejim: "susuyor" },
  mal_teslimi: { n: 30, birim: "gun", rejim: "susuyor" },
  kvkk_cezasina_dava: { n: 60, birim: "gun", rejim: "donemli", ara: "uygulanir", teblig: true },
  tuketici_cezasina_dava: { n: 30, birim: "gun", rejim: "donemli", ara: "tartismali", teblig: true },
  kabahat_cezasina_basvuru: { n: 15, birim: "gun", rejim: "susuyor", teblig: true },
  ceza_indirimli_odeme: { n: 1, birim: "ay", rejim: "susuyor", teblig: true },
  hukuk_cevap_dilekcesi: { n: 2, birim: "hafta", rejim: "donemli", ara: "uygulanir", teblig: true },
  hukuk_istinaf_temyiz: { n: 2, birim: "hafta", rejim: "donemli", ara: "uygulanir", teblig: true },
  idari_dava: { n: 60, birim: "gun", rejim: "donemli", ara: "uygulanir", teblig: true },
  idari_istinaf_temyiz: { n: 30, birim: "gun", rejim: "donemli", ara: "uygulanir", teblig: true },
  odeme_emrine_itiraz: { n: 7, birim: "gun", rejim: "iik", teblig: true },
  ise_iade_arabuluculuk: { n: 1, birim: "ay", rejim: "susuyor", teblig: true },
  ise_iade_davasi: { n: 2, birim: "hafta", rejim: "donemli", ara: "uygulanmaz" },
  hakem_heyeti_itiraz: { n: 2, birim: "hafta", rejim: "donemli", ara: "tartismali", teblig: true },
};

class BagimsizSayim {
  /** Gün başına: 0 iş günü, 1 yarım gün, 2 tatil. */
  readonly tur: Uint8Array;
  constructor(readonly k: Kurallar) {
    this.tur = new Uint8Array(GUNLER.length);
    const { sabit, dini } = gomuluSureler().takvim;
    GUNLER.forEach((g, i) => {
      const sabitTur = sabit.find((s) => s.ay_gun === g.slice(5))?.tur;
      if (sabitTur !== undefined) this.tur[i] = sabitTur === "yarim" ? 1 : 2;
    });
    for (const { ramazan, kurban } of Object.values(dini)) {
      for (const [ilk, kacGun] of [[ramazan, 3], [kurban, k.kurban]] as const) {
        const i = sira(ilk);
        for (let n = 0; n < kacGun; n++) this.tur[i + n] = 2;
        if (k.arifeYarim && this.tur[i - 1] === 0) this.tur[i - 1] = 1;
      }
    }
    GUNLER.forEach((_, i) => {
      if (haftaninGunu(i) === 0 || (k.cumartesiTatil && haftaninGunu(i) === 6)) this.tur[i] = 2;
    });
  }
  private acik(i: number, yarimAcik: boolean): boolean {
    return this.tur[i] === 0 || (this.tur[i] === 1 && yarimAcik);
  }
  private acigaGit(i: number, yarimAcik: boolean): number {
    while (!this.acik(i, yarimAcik)) i++;
    return i;
  }
  private ham(i: number, n: number, birim: Birim, ilkGun: boolean, yarimAcik: boolean): number {
    if (birim === "is_gunu") {
      let kalan = n;
      for (let g = ilkGun ? i : i + 1; ; g++) if (this.acik(g, yarimAcik) && --kalan === 0) return g;
    }
    if (birim !== "ay") return i + n * (birim === "hafta" ? 7 : 1) - (ilkGun ? 1 : 0);
    const [y, a, g] = GUNLER[i]!.split("-").map(Number) as [number, number, number];
    const ay = a - 1 + n;
    const onek = `${y + Math.floor(ay / 12)}-${String((ay % 12) + 1).padStart(2, "0")}-`;
    let gun = g;
    while (!SIRA.has(onek + String(gun).padStart(2, "0"))) gun--;
    return sira(onek + String(gun).padStart(2, "0")) + (this.k.aySonuKisalir || gun === g ? 0 : g - gun) - (ilkGun ? 1 : 0);
  }
  private donemde(i: number): boolean {
    const g = GUNLER[i]!.slice(5);
    return g >= "07-20" && g <= this.k.donemSonu;
  }
  private bitis(ham: number, yarimAcik: boolean, uzar: boolean, donem: "yok" | "ham" | "kayan"): number {
    const varilan = uzar ? this.acigaGit(ham, yarimAcik) : ham;
    const donemli = donem === "ham" ? this.donemde(ham) : donem === "kayan" && (this.donemde(ham) || this.donemde(varilan));
    return donemli ? this.acigaGit(sira(`${GUNLER[ham]!.slice(0, 4)}-${this.k.donemBitisi}`), yarimAcik) : varilan;
  }
  /** `[en erken, en geç]`, gün sırası olarak. */
  hesapla(g: HesapGirdisi): [number, number] {
    const s = SURELER[g.sure as HesapSuresi];
    const n = g.sure === "idari_dava" && g.mahkeme === "vergi" ? 30 : s.n;
    const b = sira(g.baslangic);
    const sinirlar: [number, number][] = g.sure !== "kvkk_kurula_sikayet" ? [[b, n]] : g.yanit_tarihi === "yok" ? [[b, 60]] : [[sira(g.yanit_tarihi!), 30], [b, 60]];
    const teblig = g.teblig ?? "bilinmiyor";
    const ekler = !s.teblig || teblig === "fiziki" ? [0] : teblig === "elektronik" ? [this.k.elektronik] : [0, this.k.elektronik];
    const iki = s.rejim === "susuyor";
    const gorulur = g.tatilde_gorulur ?? "bilinmiyor";
    const donemler: ("yok" | "ham" | "kayan")[] =
      s.rejim !== "donemli" || s.ara === "uygulanmaz" || gorulur === "evet" ? ["yok"] : gorulur === "hayir" && s.ara === "uygulanir" ? ["ham", "kayan"] : ["yok", "ham", "kayan"];
    let [az, cok] = [Infinity, -Infinity];
    for (const ek of ekler)
      for (const ilkGun of iki ? [false, true] : [false])
        for (const yarimAcik of [true, false])
          for (const uzar of iki ? [true, false] : [true])
            for (const donem of donemler) {
              const gun = Math.min(...sinirlar.map(([bas, kac]) => this.bitis(this.ham(bas + ek, kac, s.birim, ilkGun, yarimAcik), yarimAcik, uzar, donem)));
              az = Math.min(az, gun);
              cok = Math.max(cok, gun);
            }
    return [az, cok];
  }
}

// --- sorular -------------------------------------------------------------------------------------------------------

const UC = ["evet", "hayir", "bilinmiyor"] as const;
const TEBLIG = ["fiziki", "elektronik", "bilinmiyor"] as const;
/** Yanıtın başvurudan kaç gün sonra geldiği: 30 günlük iki sınırın yer değiştirdiği yerin iki yanı. */
const YANIT_GUNLERI = [0, 1, 29, 30, 31, 59];

/** Sürenin bütün koşul birleşimleri; `null` yanıt gelmediği hâldir. */
function kosullar(sure: HesapSuresi): { ek: Partial<HesapGirdisi>; yanit?: number }[] {
  const s = SURELER[sure];
  if (sure === "kvkk_kurula_sikayet") return [{ ek: { yanit_tarihi: "yok" } }, ...YANIT_GUNLERI.map((yanit) => ({ ek: {}, yanit }))];
  const kanun = sure === "kabahat_cezasina_basvuru" || sure === "ceza_indirimli_odeme" ? { kanun_no: "5326" } : {};
  const mahkemeler: Partial<HesapGirdisi>[] = sure === "idari_dava" ? [{ mahkeme: "idare" }, { mahkeme: "vergi" }] : [{}];
  const tebligler: Partial<HesapGirdisi>[] = s.teblig ? TEBLIG.map((teblig) => ({ teblig })) : [{}];
  const tatiller: Partial<HesapGirdisi>[] = s.rejim === "donemli" && s.ara !== "uygulanmaz" ? UC.map((tatilde_gorulur) => ({ tatilde_gorulur })) : [{}];
  return mahkemeler.flatMap((m) => tebligler.flatMap((t) => tatiller.map((a) => ({ ek: { ...kanun, ...m, ...t, ...a } }))));
}

/** Uzunluğu, rejimi ve koşulları başka bir süreninkiyle aynı olanlar. Öbürü bütün yıllarda sorulur; bunlarda 2026 ve 2027 yeter (katalogdaki sayı yine sınanır). */
const ESI_OLANLAR: ReadonlySet<HesapSuresi> = new Set(["kvkk_cezasina_dava", "hukuk_istinaf_temyiz", "idari_istinaf_temyiz", "mal_teslimi", "ise_iade_arabuluculuk"]);

/** Bir sürenin bir koşulla sorulduğu bütün günler, sırayla. */
type Dizi = { sure: HesapSuresi; ad: string; girdiler: HesapGirdisi[]; erken: Int32Array; gec: Int32Array; /** Başlangıç günü uyarısı yazılan soruların uyarıları. */ uyari: Map<number, string[]> };
const diziler: Dizi[] = [];
const hesaplanamayan: string[] = [];

beforeAll(async () => {
  const katalog = gomuluSureler();
  const kurallar = gercekKurallar();
  for (const sure of HESAP_SURELERI) {
    const esi = ESI_OLANLAR.has(sure);
    const ilk = Math.max(esi ? sira("2026-01-01") : 0, SIRA.get(katalog.sureler.find((s) => s.sure === sure)!.gecerli_baslangic) ?? 0);
    const son = sira(esi ? "2027-12-31" : SON_BASLANGIC);
    for (const { ek, yanit } of kosullar(sure)) {
      const girdiler = GUNLER.slice(ilk, son + 1).map((baslangic, i): HesapGirdisi => ({ sure, baslangic, ...ek, ...(yanit === undefined ? {} : { yanit_tarihi: GUNLER[ilk + i + yanit]! }) }));
      const dizi: Dizi = { sure, ad: `${sure} ${JSON.stringify({ ...ek, yanit })}`, girdiler, erken: new Int32Array(girdiler.length), gec: new Int32Array(girdiler.length), uyari: new Map() };
      for (const [i, g] of girdiler.entries()) {
        const { sonuc } = await sureHesapla(g, { katalog, kurallar, bugun: BUGUN, ab: null });
        if (sonuc.en_erken === null || sonuc.en_gec === null) {
          hesaplanamayan.push(`${dizi.ad} ${g.baslangic}: ${sonuc.neden}`);
          continue;
        }
        dizi.erken[i] = sira(sonuc.en_erken.tarih);
        dizi.gec[i] = sira(sonuc.en_gec.tarih);
        const uyarilar = sonuc.varsayimlar.flatMap((v) => /süre (.+ günü başladıysa daha (?:erken|geç), .+) günü bitebilir/u.exec(v)?.[1] ?? []);
        if (uyarilar.length > 0) dizi.uyari.set(i, uyarilar);
      }
      diziler.push(dizi);
    }
  }
}, 300_000);

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const HAFTA = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const gunYaz = (i: number): string => `${Number(GUNLER[i]!.slice(8))} ${AYLAR[Number(GUNLER[i]!.slice(5, 7)) - 1]} ${GUNLER[i]!.slice(0, 4)}`;
const gunluYaz = (i: number): string => `${gunYaz(i)} ${HAFTA[haftaninGunu(i)]}`;

const yaz = (d: Dizi, i: number): string => `${d.ad} ${d.girdiler[i]!.baslangic} -> ${GUNLER[d.erken[i]!]} / ${GUNLER[d.gec[i]!]}`;

/** Bağımsız sayımın farklı bulduğu ilk birkaç soru. */
function farklar(k: Kurallar, enCok = 5): string[] {
  const sayim = new BagimsizSayim(k);
  const liste: string[] = [];
  for (const d of diziler) {
    for (let i = 0; i < d.girdiler.length; i++) {
      const [az, cok] = sayim.hesapla(d.girdiler[i]!);
      if (az === d.erken[i] && cok === d.gec[i]) continue;
      liste.push(`${yaz(d, i)}; bağımsız sayım ${GUNLER[az]} / ${GUNLER[cok]}`);
      if (liste.length === enCok) return liste;
    }
  }
  return liste;
}

type Iddia = (d: Dizi, i: number) => boolean;
function karsiOrnek(iddia: Iddia, kapsam: (d: Dizi) => boolean = () => true): string | null {
  for (const d of diziler.filter(kapsam)) for (let i = 0; i < d.girdiler.length; i++) if (!iddia(d, i)) return yaz(d, i);
  return null;
}

// --- sınav -----------------------------------------------------------------------------------------------------------

test("her gün, her koşul sorulur ve hepsinde tarih çıkar", () => {
  expect(new Set(diziler.map((d) => d.sure))).toEqual(new Set(HESAP_SURELERI));
  expect(diziler.reduce((t, d) => t + d.girdiler.length, 0)).toBeGreaterThan(150_000);
  expect(hesaplanamayan.slice(0, 5)).toEqual([]);
});

/** Her gün sınavı başlangıcı katalogdan okur: ilk gün kayarsa oradaki günler sessizce sorulmazdı. Günler süre dosyalarının yürürlük notlarındandır. */
const ILK_GUNLER: Partial<Record<HesapSuresi, string>> = {
  kvkk_standart_sozlesme_bildirimi: "2024-06-01",
  mal_teslimi: "2024-01-01",
  kvkk_cezasina_dava: "2024-06-01",
  tuketici_cezasina_dava: "2024-01-01",
  ceza_indirimli_odeme: "2022-08-01",
  hukuk_istinaf_temyiz: "2024-06-01",
  ise_iade_arabuluculuk: "2018-01-01",
  ise_iade_davasi: "2018-01-01",
  hakem_heyeti_itiraz: "2024-06-01",
};
test("sürelerin geçerli olduğu ilk gün", () => {
  for (const s of gomuluSureler().sureler) expect(s.gecerli_baslangic, s.sure).toBe(ILK_GUNLER[s.sure] ?? "2017-01-01");
});

test("kuralların bağımsız ikinci yazımı her günde aynı iki tarihi bulur", () => {
  expect(farklar(KANUN)).toEqual([]);
}, 120_000);

const TATILSIZ: ReadonlySet<Rejim> = new Set(["iik", "donemli"]);
let takvim: BagimsizSayim;
beforeAll(() => {
  takvim = new BagimsizSayim(KANUN);
});
const adliTatilde = (i: number): boolean => GUNLER[i]!.slice(5) >= "07-20" && GUNLER[i]!.slice(5) <= "08-31";
const donemUzar = (d: Dizi): boolean => SURELER[d.sure].ara === "uygulanir" && d.girdiler[0]!.tatilde_gorulur === "hayir";
/** Aynı sürenin, `alan` dışında aynı koşullu bilinen hâlleri. */
const bilinenleri = (d: Dizi, alan: "teblig" | "tatilde_gorulur"): Dizi[] => {
  const anahtar = (x: Dizi): string => JSON.stringify({ ...x.girdiler[0]!, [alan]: null });
  return diziler.filter((x) => x.sure === d.sure && x.girdiler[0]![alan] !== "bilinmiyor" && anahtar(x) === anahtar(d));
};

describe("her zaman tutan iddialar", () => {
  test("en erken gün en geç günü aşmaz; süre başlangıç gününde ya da öncesinde bitmez", () => {
    expect(karsiOrnek((d, i) => d.erken[i]! <= d.gec[i]! && d.erken[i]! > sira(d.girdiler[i]!.baslangic))).toBeNull();
  });
  test("tatilin uzattığı sürelerde son gün hafta sonuna ya da tam gün tatile gelmez", () => {
    expect(karsiOrnek((d, i) => takvim.tur[d.erken[i]!] !== 2 && takvim.tur[d.gec[i]!] !== 2, (d) => TATILSIZ.has(SURELER[d.sure].rejim))).toBeNull();
  });
  // Erken okuma bitebilir: 19 Temmuz cumartesi ise 21 Temmuz'a kayar ve kayan günün de uzayacağı kanunda açık değildir
  test("adli tatilde görülmeyen işte en geç gün adli tatilin içine gelmez", () => {
    expect(karsiOrnek((d, i) => !adliTatilde(d.gec[i]!), donemUzar)).toBeNull();
  });
  test("bir gün geç başlayan süre daha erken bitmez; tek ayrık, adli tatilin uzattığı süredir", () => {
    const sirali: Iddia = (d, i) => i === 0 || (d.erken[i]! >= d.erken[i - 1]! && d.gec[i]! >= d.gec[i - 1]!);
    expect(karsiOrnek((d, i) => sirali(d, i) || GUNLER[d.gec[i - 1]!]!.slice(5, 7) === "09", (d) => SURELER[d.sure].rejim === "donemli" && d.girdiler[0]!.tatilde_gorulur !== "evet")).toBeNull();
    expect(karsiOrnek(sirali, (d) => SURELER[d.sure].rejim !== "donemli" || d.girdiler[0]!.tatilde_gorulur === "evet")).toBeNull();
  });
  test("on beş gün içindeki başka bir başlangıç sonucu ters yönde değiştiriyorsa yanıt bunu söyler, değiştirmiyorsa söylemez", () => {
    let soylenen = 0;
    const yanlis = karsiOrnek((d, i) => {
      if (i < 15 || i + 15 >= d.girdiler.length) return true; // komşusu sorulmamış uçlar
      const bas = sira(d.girdiler[i]!.baslangic);
      const yakin = Array.from({ length: 15 }, (_, n) => n + 1);
      const gec = yakin.find((n) => d.erken[i + n]! < d.erken[i]!);
      const erken = yakin.find((n) => d.gec[i - n]! > d.gec[i]!);
      const beklenen = [
        ...(gec === undefined ? [] : [`${gunYaz(bas + gec)} günü başladıysa daha erken, ${gunluYaz(d.erken[i + gec]!)}`]),
        ...(erken === undefined ? [] : [`${gunYaz(bas - erken)} günü başladıysa daha geç, ${gunluYaz(d.gec[i - erken]!)}`]),
      ];
      if (beklenen.length > 0) soylenen++;
      return (d.uyari.get(i) ?? []).join("|") === beklenen.join("|");
    });
    expect(yanlis).toBeNull();
    expect(soylenen).toBeGreaterThan(500);
  });
  test.each(["teblig", "tatilde_gorulur"] as const)("%s bilinmiyorsa aralık, bilinen hâllerin ikisini de içine alır", (alan) => {
    const belirsizler = diziler.filter((d) => d.girdiler[0]![alan] === "bilinmiyor");
    expect(belirsizler.length).toBeGreaterThan(5);
    for (const d of belirsizler) {
      const bilinen = bilinenleri(d, alan);
      expect(bilinen, d.ad).toHaveLength(2);
      const kacan = d.girdiler.findIndex((_, i) => bilinen.some((b) => b.erken[i]! < d.erken[i]! || b.gec[i]! > d.gec[i]!));
      expect(kacan === -1 ? null : yaz(d, kacan)).toBeNull();
    }
  });
});

describe("sınav yanlışı görür", () => {
  const fiziki = (d: Dizi): boolean => d.girdiler[0]!.teblig === "fiziki";
  const YANLIS_IDDIALAR: [string, Iddia, ((d: Dizi) => boolean)?][] = [
    ["sonuç hep tek tarihtir", (d, i) => d.erken[i] === d.gec[i]],
    ["son gün hiçbir zaman adli tatile gelmez", (d, i) => !adliTatilde(d.gec[i]!)],
    ["adli tatil uzaması hep 7 Eylül'de biter", (d, i) => !adliTatilde(sira(d.girdiler[i]!.baslangic) + 14) || GUNLER[d.gec[i]!]!.endsWith("-09-07"), (d) => donemUzar(d) && fiziki(d) && SURELER[d.sure].birim === "hafta"],
    ["erken günü yazmak her zaman güvenlidir", (d, i) => i === 0 || d.erken[i]! >= d.erken[i - 1]!],
    // en erken okuma: ilk gün sayılır, tatil uzatmaz; otuz günlük sürede hep 29'dur
    ["bir ay hep otuz gündür", (d, i) => d.erken[i]! - sira(d.girdiler[i]!.baslangic) === 29, (d) => SURELER[d.sure].birim === "ay" && fiziki(d)],
    ["tatile rastlayan son gün en çok iki gün uzar", (d, i) => d.gec[i]! - sira(d.girdiler[i]!.baslangic) <= 9, (d) => d.sure === "odeme_emrine_itiraz" && fiziki(d)],
    ["süresi yazan kanun susuyorsa da son gün tatile gelmez", (d, i) => takvim.tur[d.erken[i]!] !== 2],
    ["bayram arifesi son gün olmaz", (d, i) => takvim.tur[d.erken[i]!] !== 1 || GUNLER[d.erken[i]!]!.endsWith("-10-28"), (d) => d.sure === "odeme_emrine_itiraz"],
  ];
  test.each(YANLIS_IDDIALAR)("karşı örnek bulunur: %s", (_, iddia, kapsam) => {
    expect(karsiOrnek(iddia, kapsam)).not.toBeNull();
  });

  test.each<[string, Partial<Kurallar>]>([
    ["arife tam gün sayılır", { arifeYarim: false }],
    ["Kurban Bayramı üç gündür", { kurban: 3 }],
    ["adli tatil 30 Ağustos'ta biter", { donemSonu: "08-30" }],
    ["uzayan süre 8 Eylül'de biter", { donemBitisi: "09-08" }],
    ["elektronik tebliğ dördüncü gün sayılır", { elektronik: 4 }],
    ["cumartesi iş günüdür", { cumartesiTatil: false }],
    ["31 Ocak'tan bir ay mart başına taşar", { aySonuKisalir: false }],
  ])("bozuk kural fark verir: %s", (_, bozuk) => {
    expect(farklar({ ...KANUN, ...bozuk }, 1)).toHaveLength(1);
  });
});
