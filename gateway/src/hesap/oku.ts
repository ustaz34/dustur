// En erken ve en geç okuma (tasarım §5).
//
// Kanunun açık bıraktığı ya da girdide bilinmeyen her nokta bir SEÇİMDİR. Bütün seçim birleşimleri ayrı ayrı hesaplanır; en küçük gün `en_erken`, en büyük gün `en_gec`tir.
// Hangi rejimde hangi seçimin açık kaldığını yalnız `REJIMLER` ve `acikSecimler` söyler; sayımın kendisi (`sinirOku`) rejime bakmaz.
//
// Saf işlevdir: ağ, veritabanı ve saat kullanmaz, sonucu bugünle karşılaştırmaz. Takvim dışarıdan verilir. Herhangi bir okuma bayram listesi olmayan bir güne bakarsa
// yarım sonuç yerine `liste_yok` döner.

import { ayEkle, gunEkle } from "./gun";
import { isGunune } from "./takvim";
import type { AraVerme, Gun, Rejim, Takvim, Teblig, UcDeger, Uzunluk } from "./tipler";

type Sinir = { baslangic: Gun; uzunluk: Uzunluk };

export type OkumaGirdisi = {
  /** Birden çoksa her okumada en küçüğü alınır (Kurula şikâyet: yanıttan 30, başvurudan 60 gün). */
  sinirlar: Sinir[];
  rejim: Rejim;
  ara_verme: AraVerme;
  /** `null`: süre tebliğle başlamıyor. */
  teblig: Teblig | null;
  tatilde_gorulur: UcDeger;
};

/**
 * `ikinci_sinir`: birden çok sınırdan küçüğü alındıktan sonra kalan ham gün. `tatil_donemi`: adli tatil ya da ara verme uzamasının götürdüğü 7 Eylül.
 * `tatil_uzamasi`: günün tatile rastladığı için gittiği iş günü.
 */
export type AdimKodu = "baslangic" | "elektronik_teblig" | "ham_gun" | "ikinci_sinir" | "tatil_donemi" | "tatil_uzamasi";
export type SecimKodu = "teblig" | "ilk_gun" | "yarim_gun" | "tatil_uzamasi" | "tatil_donemi";
type Adim = { kod: AdimKodu; gun: Gun };

/** Her seçimin ilk yazılan değeri olağan okumadır; `acikSecimler` değerleri bu sırayla dener. */
export type Secim = {
  teblig: "fiziki" | "elektronik";
  ilk_gun: "sayilmaz" | "sayilir";
  yarim_gun: "is_gunu" | "tatil";
  tatil_uzamasi: "uzar" | "uzamaz";
  /** `ham_gun`: ham gün dönemin içindeyse uzar. `kayan_gun`: ayrıca, dönemden önceki ham gün tatil yüzünden dönemin içine kayıyorsa da uzar. */
  tatil_donemi: "uzamaz" | "ham_gun" | "kayan_gun";
};

export type Okuma = {
  gun: Gun;
  /** Son adımın günü her zaman `gun`dür. */
  adimlar: Adim[];
  /**
   * Günün hangi seçimlerle çıktığı. Olağan değer hiçbir şey söylemez: günü etkilememiş olabilir. Olağandan ayrılan değerin anlamı seçimin nasıl belirlendiğine bağlıdır:
   *
   * - **Denenen seçim** (kanun yazmıyor ya da girdi `bilinmiyor`): ayrılan değer gereklidir, öbür seçimler aynıyken olağana çevrilse gün değişirdi. Çünkü aynı günü veren
   *   birleşimlerden ilki yazılır: seçimler `SECIM_KODLARI` sırasıyla, her seçimde olağan değer önce.
   * - **Girdinin belirlediği `teblig`:** girdideki değerdir (süre tebliğle başlamıyorsa `fiziki`). `elektronik`te beş gün her zaman eklenmiş ve adımı yazılmıştır, ama
   *   `fiziki` de aynı güne varabilirdi (ikisi de 7 Eylül'de bitebilir).
   * - **`tatil_donemi`** her girdide adımlara uyar: `tatil_donemi` adımı varsa `ham_gun` ya da `kayan_gun`, yoksa `uzamaz`. `tatilde_gorulur: "hayir"` girdisi tek
   *   başına uzama değildir.
   */
  secim: Secim;
};
export type OkumaSonucu =
  | {
      tur: "tamam";
      en_erken: Okuma;
      en_gec: Okuma;
      /** Öbür seçimler aynıyken sonucu değiştiren seçimler, sabit sırayla; tek tarihte boştur. */
      degistiren: SecimKodu[];
      /** Okumalardan en az birinde 7 Eylül'e uzama işledi. */
      donem_uygulandi: boolean;
      /** Bakılan günlerin bayram listesi olan yılları, küçükten büyüğe. */
      bakilan_yillar: number[];
    }
  /** `yil`: bakılan ve listesi olmayan yılların en erkeni. */
  | { tur: "liste_yok"; yil: number };

const SECIM_KODLARI: readonly SecimKodu[] = ["teblig", "ilk_gun", "yarim_gun", "tatil_uzamasi", "tatil_donemi"];

/** 7201 m.7/a: iletinin adrese ulaştığı günü izleyen beşinci gün. */
const ELEKTRONIK_TEBLIG_GUNU = 5;

/** Adli tatil (6100 m.102) ve çalışmaya ara verme (2577 m.61/1): 20 Temmuz–31 Ağustos, uçlar dâhil. */
const donemde = (g: Gun): boolean => g.slice(5) >= "07-20" && g.slice(5) <= "08-31";
/** 6100 m.104: bir hafta; 2577 m.8/3: yedi gün (8 Eylül de okunabilir, erken olanı alınır: Karar 6). */
const donemSonrasi = (g: Gun): Gun => `${g.slice(0, 4)}-09-07`;

type RejimKurali = { ilk_gun: Secim["ilk_gun"][]; tatil_uzamasi: Secim["tatil_uzamasi"][]; donem: boolean };
/** §5'in rejim tablosu. İki değer: kanun yazmıyor, ikisi de denenir. `donem`: tatil dönemi uzaması bu rejimde var mı. */
const REJIMLER: Record<Rejim, RejimKurali> = {
  hmk: { ilk_gun: ["sayilmaz"], tatil_uzamasi: ["uzar"], donem: true },
  iyuk: { ilk_gun: ["sayilmaz"], tatil_uzamasi: ["uzar"], donem: true },
  iik: { ilk_gun: ["sayilmaz"], tatil_uzamasi: ["uzar"], donem: false },
  kanun_susuyor: { ilk_gun: ["sayilmaz", "sayilir"], tatil_uzamasi: ["uzar", "uzamaz"], donem: false },
};

/** Denenecek değerler; tek değerli seçim kapalıdır. */
function acikSecimler(g: OkumaGirdisi): { [K in SecimKodu]: Secim[K][] } {
  if (!Object.hasOwn(REJIMLER, g.rejim)) throw new RangeError(`tanınmayan sayım rejimi: ${g.rejim}`);
  const { ilk_gun, tatil_uzamasi, donem } = REJIMLER[g.rejim];
  const donemi = (): Secim["tatil_donemi"][] => {
    if (!donem || g.ara_verme === "uygulanmaz" || g.tatilde_gorulur === "evet") return ["uzamaz"];
    const uzarsa: Secim["tatil_donemi"][] = ["ham_gun", "kayan_gun"];
    return g.tatilde_gorulur === "hayir" && g.ara_verme === "uygulanir" ? uzarsa : ["uzamaz", ...uzarsa];
  };
  return {
    teblig: g.teblig === "bilinmiyor" ? ["fiziki", "elektronik"] : [g.teblig ?? "fiziki"],
    ilk_gun,
    yarim_gun: ["is_gunu", "tatil"],
    tatil_uzamasi,
    tatil_donemi: donemi(),
  };
}

const birlesimler = (s: { [K in SecimKodu]: Secim[K][] }): Secim[] =>
  s.teblig.flatMap((teblig) =>
    s.ilk_gun.flatMap((ilk_gun) =>
      s.yarim_gun.flatMap((yarim_gun) => s.tatil_uzamasi.flatMap((tatil_uzamasi) => s.tatil_donemi.map((tatil_donemi) => ({ teblig, ilk_gun, yarim_gun, tatil_uzamasi, tatil_donemi })))),
    ),
  );

function hamGun(b: Gun, { deger, birim }: Uzunluk, ilkGunSayilir: boolean, kaydir: (g: Gun) => Gun): Gun {
  if (!Number.isInteger(deger) || deger < 1) throw new RangeError(`süre uzunluğu pozitif tam sayı değil: ${deger}`);
  const eksigi = ilkGunSayilir ? 1 : 0;
  switch (birim) {
    case "gun":
      return gunEkle(b, deger - eksigi);
    case "hafta":
      return gunEkle(b, 7 * deger - eksigi);
    case "ay":
      return gunEkle(ayEkle(b, deger), -eksigi);
    case "is_gunu": {
      let g = kaydir(gunEkle(b, 1 - eksigi));
      for (let sayilan = 1; sayilan < deger; sayilan++) g = kaydir(gunEkle(g, 1));
      return g;
    }
    default:
      throw new RangeError(`tanınmayan süre birimi: ${String(birim)}`);
  }
}

/** Tek sınırın tek birleşimle okunması; `kaydir`: gün tatilse izleyen ilk iş günü, değilse kendisi. */
function sinirOku(sinir: Sinir, s: Secim, kaydir: (g: Gun) => Gun): { basi: Adim[]; ham: Gun; sonu: Adim[]; gun: Gun } {
  const basi: Adim[] = [{ kod: "baslangic", gun: sinir.baslangic }];
  let b = sinir.baslangic;
  if (s.teblig === "elektronik") {
    b = gunEkle(b, ELEKTRONIK_TEBLIG_GUNU);
    basi.push({ kod: "elektronik_teblig", gun: b });
  }
  const ham = hamGun(b, sinir.uzunluk, s.ilk_gun === "sayilir", kaydir);
  basi.push({ kod: "ham_gun", gun: ham });

  let gun = ham;
  const sonu: Adim[] = [];
  const git = (kod: AdimKodu, yeni: Gun): void => {
    if (yeni === gun) return;
    gun = yeni;
    sonu.push({ kod, gun });
  };
  const tatildenUzat = (): void => {
    if (s.tatil_uzamasi === "uzar") git("tatil_uzamasi", kaydir(gun));
  };
  const hamGunDonemde = donemde(ham);
  if (!hamGunDonemde || s.tatil_donemi === "uzamaz") tatildenUzat();
  if (s.tatil_donemi !== "uzamaz" && (hamGunDonemde || (s.tatil_donemi === "kayan_gun" && donemde(gun)))) {
    git("tatil_donemi", donemSonrasi(gun));
    tatildenUzat();
  }
  return { basi, ham, sonu, gun };
}

export function oku(g: OkumaGirdisi, t: Takvim): OkumaSonucu {
  if (g.sinirlar.length === 0) throw new RangeError("süre için en az bir sınır gerekir");
  const bakilan = new Set<number>();
  const listesiz = new Set<number>();

  const okumalar = birlesimler(acikSecimler(g)).map((secim) => {
    const kaydir = (ilk: Gun): Gun => {
      const varilan = isGunune(t, ilk, secim.yarim_gun);
      if (varilan.tur === "liste_yok") {
        listesiz.add(varilan.yil);
        return ilk; // sonuç aşağıda `liste_yok` olur, bu gün kullanılmaz
      }
      for (const gun of [ilk, varilan.gun]) bakilan.add(Number(gun.slice(0, 4)));
      return varilan.gun;
    };
    const sinirlar = g.sinirlar.map((sinir) => sinirOku(sinir, secim, kaydir));
    // aynı iş gününde bitiyorlarsa ham günü küçük olan
    const kucuk = sinirlar.reduce((a, b) => (b.gun < a.gun || (b.gun === a.gun && b.ham < a.ham) ? b : a));
    const ikinci: Adim[] = sinirlar.length > 1 ? [{ kod: "ikinci_sinir", gun: kucuk.ham }] : [];
    const donemIsledi = kucuk.sonu.some((a) => a.kod === "tatil_donemi");
    const okuma: Okuma = {
      gun: kucuk.gun,
      adimlar: [...sinirlar[0]!.basi, ...ikinci, ...kucuk.sonu],
      secim: donemIsledi ? secim : { ...secim, tatil_donemi: "uzamaz" },
    };
    return { denenen: secim, okuma };
  });
  if (listesiz.size > 0) return { tur: "liste_yok", yil: Math.min(...listesiz) };

  const degistirir = (kod: SecimKodu): boolean => {
    const gunler = new Map<string, Gun>();
    return okumalar.some(({ denenen, okuma }) => {
      const oburleri = JSON.stringify({ ...denenen, [kod]: null });
      const onceki = gunler.get(oburleri);
      gunler.set(oburleri, okuma.gun);
      return onceki !== undefined && onceki !== okuma.gun;
    });
  };
  return {
    tur: "tamam",
    // eşitlikte ilk birleşim kalır (bkz. `Okuma.secim`)
    en_erken: okumalar.map((o) => o.okuma).reduce((a, b) => (b.gun < a.gun ? b : a)),
    en_gec: okumalar.map((o) => o.okuma).reduce((a, b) => (b.gun > a.gun ? b : a)),
    degistiren: SECIM_KODLARI.filter(degistirir),
    donem_uygulandi: okumalar.some((o) => o.okuma.adimlar.some((a) => a.kod === "tatil_donemi")),
    bakilan_yillar: [...bakilan].filter((yil) => t.dini[String(yil)] !== undefined).sort((a, b) => a - b),
  };
}
