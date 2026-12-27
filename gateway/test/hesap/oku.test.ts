// En erken ve en geç okuma (tasarım §5). Beklenen günler elle, §5'in tablosundan hesaplanmıştır; bayram günleri deneme takvimindendir (resmî değildir).

import { describe, expect, test } from "vitest";

import { gunEkle, haftaGunu } from "../../src/hesap/gun";
import { oku, type OkumaGirdisi, type OkumaSonucu, type Secim, type SecimKodu } from "../../src/hesap/oku";
import type { AraVerme, Gun, Rejim, Takvim, Teblig, UcDeger, Uzunluk } from "../../src/hesap/tipler";
import { denemeTakvimi, SABIT_GUNLER, yalnizYillar } from "./deneme-takvimi";

const gun = (deger: number): Uzunluk => ({ deger, birim: "gun" });
const IKI_HAFTA: Uzunluk = { deger: 2, birim: "hafta" };

type Sure = { uzunluk: Uzunluk; rejim: Rejim; ara_verme?: AraVerme; teblig?: true };
/** §4.3'ün uzunluk, rejim ve tebliğ sütunları; anahtar süre numarasıdır. 1–7'nin sayısı uyum kuralından okunur, burada test verisidir. */
const SURELER: Record<number, Sure> = {
  1: { uzunluk: gun(30), rejim: "kanun_susuyor" },
  2: { uzunluk: gun(30), rejim: "kanun_susuyor" },
  3: { uzunluk: gun(15), rejim: "kanun_susuyor" },
  4: { uzunluk: gun(30), rejim: "kanun_susuyor", teblig: true },
  5: { uzunluk: { deger: 5, birim: "is_gunu" }, rejim: "kanun_susuyor" },
  6: { uzunluk: gun(14), rejim: "kanun_susuyor" },
  7: { uzunluk: gun(30), rejim: "kanun_susuyor" },
  8: { uzunluk: gun(60), rejim: "iyuk", teblig: true },
  9: { uzunluk: gun(30), rejim: "iyuk", ara_verme: "tartismali", teblig: true },
  10: { uzunluk: gun(15), rejim: "kanun_susuyor", teblig: true },
  11: { uzunluk: { deger: 1, birim: "ay" }, rejim: "kanun_susuyor", teblig: true },
  12: { uzunluk: IKI_HAFTA, rejim: "hmk", teblig: true },
  13: { uzunluk: IKI_HAFTA, rejim: "hmk", teblig: true },
  14: { uzunluk: gun(60), rejim: "iyuk", teblig: true },
  15: { uzunluk: gun(30), rejim: "iyuk", teblig: true },
  16: { uzunluk: gun(7), rejim: "iik", teblig: true },
  17: { uzunluk: { deger: 1, birim: "ay" }, rejim: "kanun_susuyor", teblig: true },
  18: { uzunluk: IKI_HAFTA, rejim: "hmk", ara_verme: "uygulanmaz" },
  19: { uzunluk: IKI_HAFTA, rejim: "hmk", ara_verme: "tartismali", teblig: true },
};

type Kosul = { teblig?: Teblig; tatilde_gorulur?: UcDeger; takvim?: Takvim; uzunluk?: Uzunluk; sinirlar?: OkumaGirdisi["sinirlar"] };
/** Baştaki sayı §4.3'teki süredir; aksi yazılmadıkça `fiziki` ve `tatilde_gorulur: bilinmiyor`. */
const hesap = (no: number, baslangic: Gun, k: Kosul = {}): OkumaSonucu => {
  const s = SURELER[no]!;
  return oku(
    {
      sinirlar: k.sinirlar ?? [{ baslangic, uzunluk: k.uzunluk ?? s.uzunluk }],
      rejim: s.rejim,
      ara_verme: s.ara_verme ?? "uygulanir",
      teblig: s.teblig ? (k.teblig ?? "fiziki") : null,
      tatilde_gorulur: k.tatilde_gorulur ?? "bilinmiyor",
    },
    k.takvim ?? denemeTakvimi,
  );
};
type Tamam = Extract<OkumaSonucu, { tur: "tamam" }>;
const tamam = (s: OkumaSonucu): Tamam => {
  if (s.tur !== "tamam") throw new Error(`liste_yok ${s.yil}`);
  return s;
};
/** `[en erken, en geç]`; tek tarihte ikisi aynıdır. */
const uclar = (no: number, baslangic: Gun, k: Kosul = {}): [Gun, Gun] => {
  const s = tamam(hesap(no, baslangic, k));
  return [s.en_erken.gun, s.en_gec.gun];
};
const tek = (g: Gun): [Gun, Gun] => [g, g];

/** 2. süre: yanıttan 30, başvurudan 60 gün. */
const kurulaSikayet = (yanit: Gun | "yok", basvuru: Gun): OkumaSonucu =>
  hesap(2, basvuru, {
    sinirlar: [...(yanit === "yok" ? [] : [{ baslangic: yanit, uzunluk: gun(30) }]), { baslangic: basvuru, uzunluk: gun(60) }],
  });

describe("taslaktaki_on_alti_ornek", () => {
  test.each<[number, Gun, Gun, Gun, Kosul?]>([
    [1, "2026-12-02", "2026-12-31", "2027-01-04"],
    [3, "2027-01-04", "2027-01-18", "2027-01-19"],
    [4, "2026-12-07", "2027-01-05", "2027-01-06"],
    [5, "2026-10-26", "2026-11-02", "2026-11-04"],
    [6, "2026-10-15", "2026-10-28", "2026-10-30"],
    [7, "2026-12-07", "2027-01-05", "2027-01-06"],
    [8, "2026-10-28", "2027-01-04", "2027-01-04", { teblig: "elektronik" }],
    [9, "2026-12-07", "2027-01-06", "2027-01-06"],
    [10, "2026-12-17", "2026-12-31", "2027-01-04"],
    [11, "2026-12-17", "2027-01-16", "2027-01-18"],
    [12, "2026-12-16", "2026-12-30", "2026-12-30"],
    [13, "2026-07-10", "2026-07-24", "2026-09-07"],
    [13, "2026-07-10", "2026-07-24", "2026-07-24", { tatilde_gorulur: "evet" }],
    [13, "2026-07-10", "2026-09-07", "2026-09-07", { tatilde_gorulur: "hayir" }],
    [14, "2026-06-15", "2026-08-14", "2026-09-07"],
    [14, "2026-06-15", "2026-08-14", "2026-08-14", { tatilde_gorulur: "evet" }],
    [14, "2026-06-15", "2026-09-07", "2026-09-07", { tatilde_gorulur: "hayir" }],
    [15, "2026-12-07", "2027-01-06", "2027-01-06"],
    [16, "2026-12-23", "2026-12-30", "2026-12-30"],
  ])("%i. süre, %s → %s / %s", (no, baslangic, erken, gec, k) => {
    expect(uclar(no, baslangic, k)).toEqual([erken, gec]);
  });

  test("2. süre: yanıt 7 Aralık, başvuru 10 Kasım 2026", () => {
    const s = tamam(kurulaSikayet("2026-12-07", "2026-11-10"));
    expect([s.en_erken.gun, s.en_gec.gun]).toEqual(["2027-01-05", "2027-01-06"]);
  });
});

test("ay_sonu: 31 Ocak'tan bir ay, ilk gün sayılırsa bir gün eksiği", () => {
  expect(uclar(11, "2027-01-31")).toEqual(["2027-02-27", "2027-03-01"]);
});

test("tatil_donemi_uclari", () => {
  const hayir: Kosul = { tatilde_gorulur: "hayir" };
  expect(uclar(13, "2026-07-06", hayir)).toEqual(tek("2026-09-07")); // ham gün 20 Temmuz
  expect(uclar(13, "2026-08-17", hayir)).toEqual(tek("2026-09-07")); // ham gün 31 Ağustos
  expect(uclar(13, "2026-08-18", hayir)).toEqual(tek("2026-09-01")); // ham gün 1 Eylül
  expect(uclar(13, "2027-07-05", hayir)).toEqual(tek("2027-07-19")); // ham gün 19 Temmuz, pazartesi: dönemden önce, kayma yok
});

test("tatil dönemi yalnız hmk ve iyuk'ta: 16 ve 10 ağustosta da uzamaz", () => {
  expect(uclar(16, "2026-08-03", { tatilde_gorulur: "hayir" })).toEqual(tek("2026-08-10"));
  expect(uclar(10, "2026-08-03", { tatilde_gorulur: "hayir" })).toEqual(["2026-08-17", "2026-08-18"]);
});

test("tatile_kayan_sure_iki_tarih", () => {
  const s = tamam(hesap(13, "2025-07-05", { tatilde_gorulur: "hayir" }));
  expect([s.en_erken.gun, s.en_gec.gun]).toEqual(["2025-07-21", "2025-09-08"]);
  expect(s.degistiren).toEqual(["tatil_donemi"]);
  expect(s.en_gec.adimlar).toEqual([
    { kod: "baslangic", gun: "2025-07-05" },
    { kod: "ham_gun", gun: "2025-07-19" },
    { kod: "tatil_uzamasi", gun: "2025-07-21" },
    { kod: "tatil_donemi", gun: "2025-09-07" },
    { kod: "tatil_uzamasi", gun: "2025-09-08" },
  ]);
  // dava adli tatilde görülüyorsa 7 Eylül okuması yoktur; bilinmiyorsa uçlar aynıdır
  expect(uclar(13, "2025-07-05", { tatilde_gorulur: "evet" })).toEqual(tek("2025-07-21"));
  expect(uclar(13, "2025-07-05")).toEqual(["2025-07-21", "2025-09-08"]);
});

test("arife 20 Temmuz'dan hemen önceyse kayma yalnız yarım gün tatil sayılınca olur", () => {
  // Kurban 20–23 Temmuz 2021 (salı–cuma); ham gün 19 Temmuz, arife. Yarım gün tatil sayılırsa 26 Temmuz'a kayar, oradan da 7 Eylül'e
  const s = tamam(hesap(13, "2021-07-05", { tatilde_gorulur: "hayir" }));
  expect([s.en_erken.gun, s.en_gec.gun]).toEqual(["2021-07-19", "2021-09-07"]);
  expect(s.degistiren).toEqual(["yarim_gun", "tatil_donemi"]);
});

test("yedi_eylul_hafta_sonuna_gelirse", () => {
  expect(uclar(13, "2025-08-04", { tatilde_gorulur: "hayir" })).toEqual(tek("2025-09-08"));
});

test("tartismali_ara_verme", () => {
  expect(uclar(9, "2026-07-01", { tatilde_gorulur: "hayir" })).toEqual(["2026-07-31", "2026-09-07"]);
  expect(uclar(9, "2026-07-01")).toEqual(["2026-07-31", "2026-09-07"]);
  expect(uclar(9, "2026-07-01", { tatilde_gorulur: "evet" })).toEqual(tek("2026-07-31"));
  // hmk'de de aynı: uzama kesin sayılmaz
  expect(uclar(19, "2026-07-10", { tatilde_gorulur: "hayir" })).toEqual(["2026-07-24", "2026-09-07"]);
  expect(uclar(19, "2026-07-10", { tatilde_gorulur: "evet" })).toEqual(tek("2026-07-24"));
});

test("uygulanmaz_ara_verme: tatilde_gorulur ne olursa olsun adli tatil uzatmaz", () => {
  for (const tatilde_gorulur of ["evet", "hayir", "bilinmiyor"] as const) {
    expect(uclar(18, "2026-07-10", { tatilde_gorulur }), tatilde_gorulur).toEqual(tek("2026-07-24"));
    expect(uclar(18, "2025-07-05", { tatilde_gorulur }), tatilde_gorulur).toEqual(tek("2025-07-21")); // 19 Temmuz cumartesiden dönemin içine kayar
  }
});

test("yarim_gun_iki_okuma", () => {
  expect(uclar(16, "2026-10-21")).toEqual(["2026-10-28", "2026-10-30"]);
  expect(uclar(16, "2027-03-01")).toEqual(["2027-03-08", "2027-03-12"]);
  expect(tamam(hesap(16, "2026-10-21")).degistiren).toEqual(["yarim_gun"]);
});

test("is_gunu_yarim_gun_ve_bayram", () => {
  const s = tamam(hesap(5, "2027-03-04"));
  expect([s.en_erken.gun, s.en_gec.gun]).toEqual(["2027-03-15", "2027-03-17"]);
  expect(s.degistiren).toEqual(["ilk_gun", "yarim_gun"]);
});

test("iş günü sayımı tatilde başlarsa ilk iş gününden sayılır", () => {
  // 2 Ocak 2027 cumartesi: iki okumada da birinci iş günü 4 Ocak pazartesi, beşincisi 8 Ocak cuma
  expect(uclar(5, "2027-01-02")).toEqual(tek("2027-01-08"));
});

test("elektronik_ve_tatil_donemi", () => {
  expect(uclar(12, "2026-07-03", { teblig: "elektronik", tatilde_gorulur: "hayir" })).toEqual(tek("2026-09-07"));
  expect(uclar(12, "2026-07-03", { teblig: "elektronik", tatilde_gorulur: "evet" })).toEqual(tek("2026-07-22"));
});

test("teblig_bilinmiyor", () => {
  const s = tamam(hesap(8, "2026-10-28", { teblig: "bilinmiyor" }));
  expect([s.en_erken.gun, s.en_gec.gun]).toEqual(["2026-12-28", "2027-01-04"]);
  expect(s.degistiren).toEqual(["teblig"]);
});

test("iki_sinirin_kucugu", () => {
  const s = tamam(kurulaSikayet("2026-12-10", "2026-11-02"));
  expect([s.en_erken.gun, s.en_gec.gun]).toEqual(["2026-12-31", "2027-01-04"]);
  // birinci sınır küçükse o alınır; yanıt yoksa yalnız altmış gün
  expect(tamam(kurulaSikayet("2026-11-10", "2026-11-02")).en_gec.gun).toBe("2026-12-10");
  const yok = tamam(kurulaSikayet("yok", "2026-11-10"));
  expect([yok.en_erken.gun, yok.en_gec.gun]).toEqual(["2027-01-08", "2027-01-11"]);
});

test("sonucu_degistirmeyen_secim_yazilmaz", () => {
  const s = tamam(hesap(12, "2026-12-16"));
  expect([s.en_erken.gun, s.en_gec.gun]).toEqual(tek("2026-12-30"));
  expect(s.degistiren).toEqual([]);
  expect(s.donem_uygulandi).toBe(false);
});

test("degistiren birden çok seçimi sabit sırayla yazar", () => {
  // 1: ilk gün sayılırsa 31 Aralık (uzama işlemez); sayılmazsa 1 Ocak, uzarsa 4 Ocak
  expect(tamam(hesap(1, "2026-12-02")).degistiren).toEqual<SecimKodu[]>(["ilk_gun", "tatil_uzamasi"]);
  expect(tamam(hesap(13, "2026-07-10", { teblig: "bilinmiyor" })).degistiren).toEqual<SecimKodu[]>(["teblig", "tatil_donemi"]);
});

describe("bakilan_yilin_listesi_yoksa_tarih_yok", () => {
  const yalniz2026 = yalnizYillar(2026);

  test("bitiş listesiz yıla geçerse tarih yoktur ve yıl yazılır", () => {
    expect(hesap(8, "2026-10-28", { teblig: "elektronik", takvim: yalniz2026 })).toEqual({ tur: "liste_yok", yil: 2027 });
    expect(uclar(16, "2026-12-23", { takvim: yalniz2026 })).toEqual(tek("2026-12-30"));
  });

  test("okumalardan yalnız biri listesiz yıla bakıyorsa da yarım sonuç dönmez", () => {
    // ilk gün sayılırsa 31 Aralık 2026, sayılmazsa 1 Ocak 2027 → 4 Ocak
    expect(hesap(1, "2026-12-02", { takvim: yalniz2026 })).toEqual({ tur: "liste_yok", yil: 2027 });
    // fiziki 28 Aralık 2026, elektronik 4 Ocak 2027
    expect(hesap(8, "2026-10-28", { teblig: "bilinmiyor", takvim: yalniz2026 })).toEqual({ tur: "liste_yok", yil: 2027 });
  });

  test("hiç liste yoksa hiçbir süre için tarih yoktur; eksik yılların en erkeni yazılır", () => {
    const listesiz = yalnizYillar();
    for (const no of Object.keys(SURELER).map(Number)) expect(hesap(no, "2026-06-15", { takvim: listesiz }).tur, String(no)).toBe("liste_yok");
    expect(hesap(8, "2026-10-28", { teblig: "bilinmiyor", takvim: listesiz })).toEqual({ tur: "liste_yok", yil: 2026 });
  });

  test("eksik yazılan yıl, listesi olmayan günün yılıdır", () => {
    // ham gün 31 Aralık 2022 cumartesi (listesi var), varılan gün 2 Ocak 2023 (listesi yok)
    expect(hesap(16, "2022-12-24", { takvim: yalnizYillar(2022) })).toEqual({ tur: "liste_yok", yil: 2023 });
  });

  test("iş günü sayılırken geçilen günlerin de listesi aranır", () => {
    // 29 Aralık 2026 salıdan beş iş günü: 2027'de biter
    expect(hesap(5, "2026-12-29", { takvim: yalniz2026 })).toEqual({ tur: "liste_yok", yil: 2027 });
    expect(hesap(5, "2026-12-29", { takvim: yalnizYillar(2027) })).toEqual({ tur: "liste_yok", yil: 2026 });
  });

  test("bakilan_yillar: bakılan günlerin listesi olan yılları, sıralı", () => {
    expect(tamam(hesap(16, "2026-12-23")).bakilan_yillar).toEqual([2026]);
    expect(tamam(hesap(8, "2026-10-28", { teblig: "elektronik" })).bakilan_yillar).toEqual([2027]);
    expect(tamam(hesap(1, "2026-12-02")).bakilan_yillar).toEqual([2026, 2027]);
    // 31 Aralık 2022 cumartesi: iki yılın günlerine de bakılır
    expect(tamam(hesap(16, "2022-12-24")).bakilan_yillar).toEqual([2022, 2023]);
    // o cumartesinin tatil olduğu listesiz de bellidir, 2 Ocak 2023'e gider
    expect(uclar(16, "2022-12-24", { takvim: yalnizYillar(2023) })).toEqual(tek("2023-01-02"));
    expect(tamam(hesap(16, "2022-12-24", { takvim: yalnizYillar(2023) })).bakilan_yillar).toEqual([2023]);
  });
});

describe("adimlar", () => {
  test("örnek yanıtın adımları: başlangıç, tebliğ sayılan gün, ham gün, izleyen iş günü", () => {
    const s = tamam(hesap(8, "2026-10-28", { teblig: "elektronik" }));
    expect(s.en_erken).toEqual(s.en_gec);
    expect(s.en_gec.adimlar).toEqual([
      { kod: "baslangic", gun: "2026-10-28" },
      { kod: "elektronik_teblig", gun: "2026-11-02" },
      { kod: "ham_gun", gun: "2027-01-01" },
      { kod: "tatil_uzamasi", gun: "2027-01-04" },
    ]);
  });

  test("gün değişmediyse adım yazılmaz", () => {
    expect(tamam(hesap(16, "2026-12-23")).en_gec.adimlar).toEqual([
      { kod: "baslangic", gun: "2026-12-23" },
      { kod: "ham_gun", gun: "2026-12-30" },
    ]);
  });

  test("ham gün dönemdeyse tatile rastlaması ayrı adım değildir: doğrudan 7 Eylül'e gider", () => {
    // 31 Ağustos ve 7 Eylül 2025 pazar
    expect(tamam(hesap(15, "2025-08-01", { tatilde_gorulur: "hayir" })).en_gec.adimlar).toEqual([
      { kod: "baslangic", gun: "2025-08-01" },
      { kod: "ham_gun", gun: "2025-08-31" },
      { kod: "tatil_donemi", gun: "2025-09-07" },
      { kod: "tatil_uzamasi", gun: "2025-09-08" },
    ]);
  });

  test("iki sınır aynı iş gününde bitiyorsa ham günü küçük olan yazılır, hangi sınırda olursa olsun", () => {
    // küçüğü ikinci sınır: yanıttan otuz gün 11 Ocak pazartesi, başvurudan altmış gün 10 Ocak pazar
    expect(tamam(kurulaSikayet("2026-12-12", "2026-11-11")).en_gec.adimlar).toEqual([
      { kod: "baslangic", gun: "2026-12-12" },
      { kod: "ham_gun", gun: "2027-01-11" },
      { kod: "ikinci_sinir", gun: "2027-01-10" },
      { kod: "tatil_uzamasi", gun: "2027-01-11" },
    ]);
    // küçüğü birinci sınır: yanıttan otuz gün 10 Ocak pazar, başvurudan altmış gün 11 Ocak pazartesi
    expect(tamam(kurulaSikayet("2026-12-11", "2026-11-12")).en_gec.adimlar).toEqual([
      { kod: "baslangic", gun: "2026-12-11" },
      { kod: "ham_gun", gun: "2027-01-10" },
      { kod: "ikinci_sinir", gun: "2027-01-10" },
      { kod: "tatil_uzamasi", gun: "2027-01-11" },
    ]);
  });

  test("iki sınırda küçüğü ayrı adımdır", () => {
    const s = tamam(kurulaSikayet("2026-12-10", "2026-11-02"));
    expect(s.en_gec.adimlar).toEqual([
      { kod: "baslangic", gun: "2026-12-10" },
      { kod: "ham_gun", gun: "2027-01-09" },
      { kod: "ikinci_sinir", gun: "2027-01-01" },
      { kod: "tatil_uzamasi", gun: "2027-01-04" },
    ]);
  });

  test("donem_uygulandi: 7 Eylül'e uzama okumalardan birinde işlediyse", () => {
    expect(tamam(hesap(14, "2026-06-15", { tatilde_gorulur: "hayir" })).donem_uygulandi).toBe(true);
    expect(tamam(hesap(14, "2026-06-15")).donem_uygulandi).toBe(true);
    expect(tamam(hesap(14, "2026-06-15", { tatilde_gorulur: "evet" })).donem_uygulandi).toBe(false);
    expect(tamam(hesap(13, "2026-08-18", { tatilde_gorulur: "hayir" })).donem_uygulandi).toBe(false);
  });
});

describe("secim: okumanın hangi seçimlerle çıktığı", () => {
  const OLAGAN: Secim = { teblig: "fiziki", ilk_gun: "sayilmaz", yarim_gun: "is_gunu", tatil_uzamasi: "uzar", tatil_donemi: "uzamaz" };

  test("31 Ocak'tan bir ay: en erken okumada ilk gün sayılır ve tatil uzatmaz", () => {
    const s = tamam(hesap(11, "2027-01-31"));
    expect(s.en_erken).toEqual({
      gun: "2027-02-27",
      adimlar: [
        { kod: "baslangic", gun: "2027-01-31" },
        { kod: "ham_gun", gun: "2027-02-27" },
      ],
      secim: { ...OLAGAN, ilk_gun: "sayilir", tatil_uzamasi: "uzamaz" },
    });
    // 1 Mart'a ilk gün sayılsa da (27 Şubat cumartesi) sayılmasa da (28 Şubat pazar) varılır: olağan okuma yazılır
    expect([s.en_gec.gun, s.en_gec.secim]).toEqual(["2027-03-01", OLAGAN]);
  });

  test("aynı günü veren birleşimlerden sabit sırayla ilki yazılır: önce tebliğ, her seçimde olağan değer önce", () => {
    const tekTarih = tamam(hesap(12, "2026-12-16"));
    expect([tekTarih.en_erken.secim, tekTarih.en_gec.secim]).toEqual([OLAGAN, OLAGAN]);
    // fiziki de elektronik de 7 Eylül'de biter
    expect(tamam(hesap(13, "2026-07-10", { teblig: "bilinmiyor", tatilde_gorulur: "hayir" })).en_gec.secim).toEqual({ ...OLAGAN, tatil_donemi: "ham_gun" });
    // 7 Eylül'e iki yoldan varılır: fiziki, ham gün 31 Ağustos, dönem uzaması; elektronik, ham gün 5 Eylül cumartesi, iş gününe kayma
    expect(tamam(hesap(13, "2026-08-17", { teblig: "bilinmiyor" })).en_gec).toMatchObject({ gun: "2026-09-07", secim: { ...OLAGAN, tatil_donemi: "ham_gun" } });
    // susan kanunda tatile rastlamayan gün: uzama işlemez ama olağan değer yazılıdır
    expect(tamam(hesap(3, "2027-01-04")).en_erken.secim).toEqual({ ...OLAGAN, ilk_gun: "sayilir" });
  });

  test("her seçimin olağandan ayrılan değeri", () => {
    expect(tamam(hesap(8, "2026-10-28", { teblig: "bilinmiyor" })).en_gec.secim).toEqual({ ...OLAGAN, teblig: "elektronik" });
    expect(tamam(hesap(16, "2026-10-21")).en_gec.secim).toEqual({ ...OLAGAN, yarim_gun: "tatil" });
    const kayan = tamam(hesap(13, "2025-07-05"));
    expect([kayan.en_erken.secim, kayan.en_gec.secim]).toEqual([OLAGAN, { ...OLAGAN, tatil_donemi: "kayan_gun" }]);
  });

  test("dönem uzaması işlemediyse tatil_donemi 'uzamaz'dır: 'hayir' girdisi tek başına uzama değildir", () => {
    const ocak = tamam(hesap(13, "2026-01-05", { tatilde_gorulur: "hayir" }));
    expect([ocak.en_erken.gun, ocak.en_erken.secim, ocak.en_gec.secim]).toEqual(["2026-01-19", OLAGAN, OLAGAN]);
    // aynı girdinin bir ucunda uzama işlemiş, öbüründe işlememiştir
    const kayan = tamam(hesap(13, "2025-07-05", { tatilde_gorulur: "hayir" }));
    expect([kayan.en_erken.secim, kayan.en_gec.secim]).toEqual([OLAGAN, { ...OLAGAN, tatil_donemi: "kayan_gun" }]);
  });

  test("degistiren denenen birleşimlere bakar, yazılan secim'e değil", () => {
    // fiziki: ham gün 28 Ağustos, 7 Eylül'e uzar; elektronik: ham gün 2 Eylül, uzamaz
    const s = tamam(hesap(13, "2026-08-14", { teblig: "bilinmiyor", tatilde_gorulur: "hayir" }));
    expect([s.en_erken.gun, s.en_gec.gun, s.degistiren]).toEqual(["2026-09-02", "2026-09-07", ["teblig"]]);
    expect([s.en_erken.secim, s.en_gec.secim]).toEqual([
      { ...OLAGAN, teblig: "elektronik" },
      { ...OLAGAN, tatil_donemi: "ham_gun" },
    ]);
  });

  test("girdinin belirlediği tebliğ, günü değiştirmese de yazılır", () => {
    // 10 Temmuz fiziki de elektronik de 7 Eylül'de biter
    const s = tamam(hesap(13, "2026-07-10", { teblig: "elektronik", tatilde_gorulur: "hayir" }));
    expect([s.en_gec.gun, s.en_gec.secim]).toEqual(["2026-09-07", { ...OLAGAN, teblig: "elektronik", tatil_donemi: "ham_gun" }]);
    // tebliğle başlamayan sürede olağan değer
    expect(tamam(hesap(3, "2027-01-04")).en_gec.secim.teblig).toBe("fiziki");
  });

  test("denenen seçimde olağandan ayrılan değer gereklidir: öbürleri aynıyken olağan olsaydı gün değişirdi", () => {
    let ayrilan = 0;
    for (let g = "2026-01-01"; g < "2027-12-01"; g = gunEkle(g, 1)) {
      const s = tamam(hesap(13, g, { teblig: "bilinmiyor" }));
      for (const uc of ["en_erken", "en_gec"] as const) {
        if (s[uc].secim.teblig === "elektronik") {
          ayrilan++;
          expect(tamam(hesap(13, g))[uc].gun, g).not.toBe(s[uc].gun);
        }
        if (s[uc].secim.tatil_donemi !== "uzamaz") {
          ayrilan++;
          expect(tamam(hesap(13, g, { teblig: s[uc].secim.teblig, tatilde_gorulur: "evet" }))[uc].gun, g).not.toBe(s[uc].gun);
        }
      }
    }
    expect(ayrilan).toBeGreaterThan(500);
  });
});

test("tanınmayan birim ve rejim hata verir, gün uydurulmaz", () => {
  for (const birim of ["saat", "yil", "GUN", "", null, undefined]) {
    expect(() => hesap(16, "2026-10-01", { uzunluk: { deger: 72, birim } as unknown as Uzunluk }), String(birim)).toThrow(RangeError);
  }
  for (const rejim of ["IIK", "tbk", "", null, undefined]) {
    const girdi = { sinirlar: [{ baslangic: "2026-08-03", uzunluk: gun(7) }], rejim, ara_verme: "uygulanir", teblig: "fiziki", tatilde_gorulur: "bilinmiyor" };
    expect(() => oku(girdi as OkumaGirdisi, denemeTakvimi), String(rejim)).toThrow(RangeError);
  }
});

test("sınır verilmezse anlaşılır hata", () => {
  expect(() => hesap(2, "2026-11-10", { sinirlar: [] })).toThrow(new RangeError("süre için en az bir sınır gerekir"));
});

test("bozuk uzunlukla gün uydurulmaz", () => {
  for (const deger of [0, -3, 1.5, Number.NaN]) {
    for (const birim of ["gun", "is_gunu", "hafta", "ay"] as const) expect(() => hesap(16, "2026-12-23", { uzunluk: { deger, birim } }), `${deger} ${birim}`).toThrow(RangeError);
  }
});

test("sirasi_bozulmaz", () => {
  // mulberry32, sabit tohum: her koşuda aynı 5.000 girdi
  let durum = 20261223;
  const rastgele = (n: number): number => {
    durum = (durum + 0x6d2b79f5) | 0;
    let t = Math.imul(durum ^ (durum >>> 15), 1 | durum);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4_294_967_296) * n);
  };
  const sec = <T>(liste: readonly T[]): T => liste[rastgele(liste.length)]!;
  const sabitTatil = new Set(SABIT_GUNLER.filter((s) => s.tur === "tatil").map((s) => s.ay_gun));

  let ikiTarih = 0;
  for (let i = 0; i < 5_000; i++) {
    const no = 1 + rastgele(16); // ilk on altı: sonradan eklenenler aynı rejimlerdedir, girdi dizisi değişmesin
    const baslangic = gunEkle("2017-01-01", rastgele(4_290)); // en geç 29 Eylül 2028: bitiş 2028'i aşmaz
    const k: Kosul = { teblig: sec(["elektronik", "fiziki", "bilinmiyor"] as const), tatilde_gorulur: sec(["evet", "hayir", "bilinmiyor"] as const) };
    const s = tamam(hesap(no, baslangic, k));
    const ad = `${no} ${baslangic} ${k.teblig} ${k.tatilde_gorulur}`;

    expect(s.en_erken.gun <= s.en_gec.gun, ad).toBe(true);
    expect(s.en_erken.gun > baslangic, ad).toBe(true);
    // iki tarih çıkıyorsa bir seçim değiştirmiştir; tek tarihte hiçbir seçim değiştirmemiştir
    expect(s.degistiren.length > 0, ad).toBe(s.en_erken.gun !== s.en_gec.gun);
    for (const o of [s.en_erken, s.en_gec]) {
      const kodlar = o.adimlar.map((a) => a.kod);
      expect(o.adimlar.at(-1)!.gun, ad).toBe(o.gun);
      expect(kodlar.includes("elektronik_teblig"), ad).toBe(o.secim.teblig === "elektronik");
      if (o.secim.tatil_uzamasi === "uzamaz") expect(kodlar, ad).not.toContain("tatil_uzamasi");
      expect(kodlar.includes("tatil_donemi"), ad).toBe(o.secim.tatil_donemi !== "uzamaz");
    }
    if (SURELER[no]!.rejim === "iik" && k.teblig === "fiziki") {
      expect([0, 6], ad).not.toContain(haftaGunu(s.en_erken.gun));
      expect(sabitTatil.has(s.en_erken.gun.slice(5)), ad).toBe(false);
    }
    if (s.en_erken.gun !== s.en_gec.gun) ikiTarih++;
  }
  expect(ikiTarih).toBeGreaterThan(1_000);
});
