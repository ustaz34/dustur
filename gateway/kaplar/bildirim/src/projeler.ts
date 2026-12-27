// Proje kaydı ve olaydan habere, haberden teslimata giden bağ (tasarım 2026-12-27 proje aboneliği §6.2, §7, §8). Durumu, içinde yaşadığı Durable Object'in SQLite deposundadır; tablolarını kendisi kurar.
//
// HABER KAYBOLMAZ. Her projenin iki imleci vardır (`islenen_olay_sirasi`, `islenen_islenme_sirasi`). Bir sayfa olay önce bütünüyle hazırlanır (kapıya sorulacaklar burada sorulur), sonra haberler, teslimat
// sırası ve imleç TEK parçada yazılır (`tekParca`): nesne yolda düşerse hiçbiri yazılmamıştır, aynı olay yeniden işlenir; aynı kimlik ikinci haberi düşürür.
//   - İşlenemeyen olay (beklenmeyen biçim) imleci durdurmaz ve düşmez: `proje_islenemeyen`e yazılır, haftalık listede başlığıyla çıkar.
//   - Bir projedeki hata öbür projeleri bekletmez; kalan iş `sonraki` ile erken denenir. 36 saat sürerse o projeye «takip çalışmıyor» denir: gazete okunuyor ama haber çıkmıyordur.
//   - Kapı yanıt vermezse haber beklemez: «eskiden» alanları null gider.
//
// Aynı projeye dokunan bekleyen işler (`#sirayla`) sıraya girer: abonelik değişirken eski abonelikle hazırlanmış haber yazılmaz.
// `kaldir` sırayı beklemez, geldiği anda tek parçada siler. O sırada süren iş dışarıyı beklemekten döndüğünde projeyi arar (`#proje`), bulamaz (`ProjeKaldirildi`) ve hiçbir şey yazmaz: projeye satır yazan her
// parça bekleyişten sonra önce `#proje`yi çağırır.
// Günlüğe yalnız sabit olay adı, proje ve olay kimliği yazılır.
//
// `okuma.ts`in üç tablosundan yalnız okunur: `okuma_kalem.durum`, `okuma_olay.metinli` (metni okunup olay çıkmayan kalem) ve `okuma_fihrist.okundu` (günün fihristi hiç gelmedi mi, eksik mi geldi).

import { z } from "zod";

import { BULUNAMADI, type ArsivMaddesi, type KapiYaniti, type KapiYuzu } from "../../../src/gazete/kapi-yuzu";
import { ALINTI_AZAMI, EK_CETVEL, type Olay } from "../../../src/gazete/tipler";
import { gunMu, istanbulZamani } from "../../../src/gun";
import type { Saat } from "../../../src/saat";
import { ayristir, kanunNoNormallestir } from "../../../src/tr-uri";
import { AD_GEREKLI, aboneligiDenetle, type AbonelikHatasi, esles, type Eslesme, KESIN_TURLER, okunamadiMi, okunanMaddeler, type SunucuAboneligi, yeniSatirlar } from "./esles";
import { type EslesenOlay, type Eskiden, GUN_ACIKLAMASI, type Haber, haberKimligi, type HaberOlayi, kesinHaberler, okunamayanlarHaberi, olasiHaber, sigdir } from "./haber";
import { GUNLUK_TAVAN, type Teslimat } from "./teslimat";
import {
  type AbonelikKaynagi,
  type Durum,
  DURUM_TURU,
  type DurumMesaji,
  type EsitlemeSonucu,
  HABER_TURU,
  type HaberSayfasi,
  type IslenmeHali,
  NABIZ_TURU,
  type OkumaDurumu,
  type OkumaSonucu,
  type OkunamayanKalem,
  RED,
  type RpcIslemi,
  type RpcIslemleri,
  type SiraliHaber,
  type SiraliOlay,
  type Yanit,
} from "./yuz";

/** `okuma.ts`teki `Okuma`nın buradan kullanılan yüzü. `olaylar` ve `islenmeler` sıraya göre artan, `sonra`dan (hariç) başlayan satırları verir. */
export interface OkumaYuzu {
  oku(an: Date): Promise<OkumaSonucu>;
  olaylar(g: { sonra?: number; gunden?: string; azami?: number }): SiraliOlay[];
  islenmeYokla(an: Date): Promise<void>;
  islenmeler(g: { sonra: number; azami?: number }): IslenmeHali[];
  durum(): OkumaDurumu;
}
export type ProjelerAyari = {
  sql: SqlStorage;
  /** `ctx.storage.transactionSync`: içindeki yazımların ya hepsi kalır ya hiçbiri. */
  tekParca: <T>(is: () => T) => T;
  okuma: OkumaYuzu;
  kapi: Pick<KapiYuzu, "madde" | "ad" | "islendiMi">;
  teslimat: Teslimat;
  saat: Saat;
  kendiKokeni: string;
};

export const PROJE_AZAMI = 20;
/** `HaberSayfasi`ndaki en çok haber. Haber 20.000 baytı aşmaz (`HABER_AZAMI_BAYT`): sayfa da 1 MB'ı aşmaz. */
export const SAYFA_HABER = 50;
const SAAT_MS = 3_600_000;
const GUN_MS = 24 * SAAT_MS;
/** Yeni abonelik satırı için geriye taranan gün. `teslimat.ts`in yineleme koruması bundan uzundur. */
const TARAMA_GUN = 30;
const SAKLAMA_MS = 730 * GUN_MS;
/** Yeni adreslere yollanan geçmişin günlük payı; tavanın kalanı o günün haberlerinindir. */
const GECMIS_PAYI = GUNLUK_TAVAN / 2;
const OKUMA_SESSIZLIGI_MS = 36 * SAAT_MS;
/** Fihristi bundan uzun süredir okunamayan (ya da eksik okunan) gün haftalık listeye yazılır. */
const ACIK_GUN_AZAMI = 3;
const GITHUB_SESSIZLIGI_MS = 3 * GUN_MS;
const NABIZ_ARALIGI_MS = 7 * GUN_MS;
/** Alarm en geç bu kadar sonra çalar: cron durursa da denetim sürer. Yarım kalan iş varsa daha erken. */
export const ALARM_AZAMI_MS = 6 * SAAT_MS;
export const YARIM_IS_MS = 15 * 60_000;
/** Bir seferde hazırlanıp tek parçada yazılan satır. */
const PARCA = 50;
const KAPI_SURESI_MS = 10_000;
/** Kapı üst üste bu kadar kez yanıt vermezse o işin geri kalanında sorulmaz. */
const KAPI_HATA_AZAMI = 3;
/** Bir kayıtta metni sorulan en çok madde; fazlası varsa metin `kisaltildi` işaretini taşır. */
const MADDE_AZAMI = 8;
/** Günün son okuması: cron 20.10 UTC, İstanbul 23.10. */
const SON_OKUMA_SAATI = 23;

const TABLOLAR = `
  CREATE TABLE IF NOT EXISTS defter_imlec (ad TEXT PRIMARY KEY, deger INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS proje (no TEXT PRIMARY KEY, ad TEXT NOT NULL UNIQUE, kurulus INTEGER NOT NULL, ham TEXT, abonelik TEXT, guncelleme INTEGER, kaynak TEXT,
    islenen_olay_sirasi INTEGER NOT NULL DEFAULT 0, islenen_islenme_sirasi INTEGER NOT NULL DEFAULT 0, mcp_okunan INTEGER NOT NULL DEFAULT 0, mcp_verilen INTEGER NOT NULL DEFAULT 0,
    olasi_gun TEXT, okunamayan_hafta TEXT NOT NULL, okunamayan_sirasi INTEGER NOT NULL DEFAULT 0, nabiz_an INTEGER, yarim_an INTEGER);
  CREATE TABLE IF NOT EXISTS proje_depo (depo_no TEXT PRIMARY KEY, proje TEXT NOT NULL UNIQUE, dal TEXT NOT NULL, eklenme INTEGER NOT NULL, ugrama INTEGER);
  CREATE TABLE IF NOT EXISTS proje_kanal (proje TEXT NOT NULL, kanal TEXT NOT NULL, an INTEGER NOT NULL, PRIMARY KEY (proje, kanal));
  CREATE TABLE IF NOT EXISTS proje_eslesme (proje TEXT NOT NULL, olay_id TEXT NOT NULL, an INTEGER NOT NULL, PRIMARY KEY (proje, olay_id));
  CREATE TABLE IF NOT EXISTS proje_olasi (proje TEXT NOT NULL, olay_id TEXT NOT NULL, json TEXT NOT NULL, an INTEGER NOT NULL, PRIMARY KEY (proje, olay_id));
  CREATE TABLE IF NOT EXISTS proje_islenemeyen (proje TEXT NOT NULL, olay_id TEXT NOT NULL, gun TEXT NOT NULL, baslik TEXT NOT NULL, resmi_link TEXT NOT NULL, PRIMARY KEY (proje, olay_id));
  CREATE TABLE IF NOT EXISTS proje_acik_gun (proje TEXT NOT NULL, gun TEXT NOT NULL, PRIMARY KEY (proje, gun));
  CREATE TABLE IF NOT EXISTS haber (sira INTEGER PRIMARY KEY AUTOINCREMENT, proje TEXT NOT NULL, id TEXT NOT NULL UNIQUE, json TEXT NOT NULL, an INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS haber_proje ON haber (proje, sira);
  CREATE TABLE IF NOT EXISTS haber_kaydi (id TEXT PRIMARY KEY, proje TEXT NOT NULL, olay_id TEXT NOT NULL, metinsiz INTEGER NOT NULL, surduruldu INTEGER NOT NULL DEFAULT 0, adresler TEXT NOT NULL,
    an INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS haber_kaydi_olay ON haber_kaydi (olay_id, proje);
  CREATE TABLE IF NOT EXISTS dizin_degisen (olay_id TEXT NOT NULL, adres TEXT NOT NULL, madde TEXT NOT NULL, gun TEXT NOT NULL, mukerrer INTEGER NOT NULL, rg_sira INTEGER NOT NULL, no TEXT NOT NULL,
    PRIMARY KEY (adres, madde, olay_id));
  CREATE INDEX IF NOT EXISTS dizin_degisen_olay ON dizin_degisen (olay_id);
  CREATE TABLE IF NOT EXISTS dizin_islenme (olay_id TEXT NOT NULL, adres TEXT NOT NULL, hal TEXT NOT NULL, metin_gunu TEXT, PRIMARY KEY (olay_id, adres));
  CREATE TABLE IF NOT EXISTS dizin_okunamayan (olay_id TEXT PRIMARY KEY, sira INTEGER NOT NULL, gun TEXT NOT NULL, baslik TEXT NOT NULL, resmi_link TEXT NOT NULL);
`;
// `proje.ham`: aboneliğin gelen hâli; `abonelik`: kapıdan alınan adlar yazılmış hâli, eşleştirme bununla yapılır.
// `proje.yarim_an`: projenin olayları bu andan beri işlenemiyor (süren hata); işlenince null.
// `proje_acik_gun`: fihristinin okunamadığı haftalık listeyle bildirilmiş günler.
// `haber_kaydi`: kesin haberin hangi olayın ve hangi düzenlemelerin haberi olduğu. `surduruldu`: metni okununca yerine geçen haber kuruldu.
// `dizin_*`: bütün projelere ortak, olay ve işlenme satırlarından çıkarılmış arama tabloları (`#dizinle`). `dizin_degisen.madde`: '' hangi madde olduğu bilinmiyor ya da düzenlemenin tamamı.

/** Kalemin metni okundu ve olay çıkmadı (ret kararı); okunamamışken yazılan metinsiz satırı artık bir şey söylemez. */
const OLAYSIZ = (id: string): string =>
  `EXISTS (SELECT 1 FROM okuma_kalem k WHERE k.id = ${id} AND k.durum = 'okundu' AND NOT EXISTS (SELECT 1 FROM okuma_olay m WHERE m.id = k.id AND m.metinli = 1))`;

type ProjeSatiri = {
  no: string;
  ad: string;
  kurulus: number;
  ham: string | null;
  abonelik: string | null;
  guncelleme: number | null;
  kaynak: AbonelikKaynagi | null;
  islenen_olay_sirasi: number;
  islenen_islenme_sirasi: number;
  mcp_okunan: number;
  mcp_verilen: number;
  olasi_gun: string | null;
  okunamayan_hafta: string;
  okunamayan_sirasi: number;
  nabiz_an: number | null;
  yarim_an: number | null;
};
type DepoSatiri = { depo_no: string; proje: string; dal: string; eklenme: number; ugrama: number | null };
type Kayit = { id: string; adresler: string; json: string };
/** `bulunamayan`: kapının adını bilmediği adresler; `uyarilar`: kapı yanıt vermediği için adı öğrenilemeyenler. */
type Adlar = { dolu: SunucuAboneligi; bulunamayan: string[]; uyarilar: AbonelikHatasi[] };
/** `eslesme: null`: ilgisiz. `islenemedi`: eşleştirme beklenmedik biçimde düştü. */
type Hazir = { olay: Olay; eslesme: Eslesme | null; eskiden: Eskiden[]; islenemedi: boolean };

const gunluk = (olay: string, ek: object = {}) => console.log(JSON.stringify({ olay, ...ek }));
const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());
const gunu = (ms: number): string => istanbulZamani(ms).slice(0, 10);
const gunEkle = (gun: string, n: number): string => new Date(Date.parse(`${gun}T00:00:00Z`) + n * GUN_MS).toISOString().slice(0, 10);
/** ISO haftası: `2026-W53`. Dizgi sırası zaman sırasıdır. */
export function isoHafta(gun: string): string {
  const persembe = new Date(Date.parse(`${gun}T00:00:00Z`) + (3 - ((new Date(`${gun}T00:00:00Z`).getUTCDay() + 6) % 7)) * GUN_MS);
  const yil = persembe.getUTCFullYear();
  return `${yil}-W${String(Math.floor((persembe.getTime() - Date.UTC(yil, 0, 1)) / (7 * GUN_MS)) + 1).padStart(2, "0")}`;
}
const onalti = (bayt: number): string => [...crypto.getRandomValues(new Uint8Array(bayt))].map((b) => b.toString(16).padStart(2, "0")).join("");
const adDuz = (ad: string): string => ad.normalize("NFC").replace(/\s+/gu, " ").trim();
/** `tr://kanun/6698/m9` → `tr://kanun/6698`; düzenleme adresi değilse null. */
function duzenlemeAdresi(adres: string): string | null {
  const a = ayristir(adres);
  const no = a?.parcalar.no === undefined ? null : kanunNoNormallestir(a.parcalar.no);
  return a === null || no === null ? null : `tr://${a.tur}/${no}`;
}
const kanunMu = (adres: string): boolean => adres.startsWith("tr://kanun/");
const adsizMi = (s: SunucuAboneligi["takip"][number]): s is { adres: string } => s.adres !== undefined && s.ad === undefined && !kanunMu(s.adres);
const gunYaDaNull = (g: string | null): string | null => (gunMu(g) ? g : null);
const BOS_ESKIDEN: Eskiden = { metin: null, metin_gunu: null, son_degisiklik: null, bekleyen_degistiren: null };

/** Projeye bağlı, `proje` sütunlu tablolar; `kaldir` hepsini boşaltır. Yenisi eklenince buraya da yazılır (sınaması `kaldir.workers.test.ts`te). */
const PROJE_TABLOLARI = ["proje_depo", "proje_kanal", "proje_eslesme", "proje_olasi", "proje_islenemeyen", "proje_acik_gun", "haber", "haber_kaydi"] as const;
/** Proje artık yok: iş dışarıyı beklerken kaldırıldı. Hata sayılmaz. */
export class ProjeKaldirildi extends Error {}

const ADI_SORULAMADI = "düzenlemenin adı şimdi öğrenilemedi, yeniden sorulacak; o zamana kadar yalnız adresiyle izlenir";
const BASKA_PROJE = "dosyadaki proje adı bu deponun bağlı olduğu projenin adı değil";

// --- RPC girdileri ----------------------------------------------------------------------------------------------------

const proje = z.string().min(1).max(100);
const uc = z.string().regex(/^[\x21-\x7e]{1,100}$/);
const GIRDILER = {
  // İçini `aboneligiDenetle` denetler: hatası satır satır döner.
  esitle: z.strictObject({ abonelik: z.unknown() }),
  yeni: z.strictObject({ proje, okundu: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional() }),
  durum: z.strictObject({ proje: proje.optional() }),
  adres_ekle: z.strictObject({ proje, url: z.string().min(1).max(4_096) }),
  adres_sil: z.strictObject({ proje, uc }),
  depo_ekle: z.strictObject({ proje, depo_no: z.string().regex(/^[1-9]\d{0,19}$/), dal: z.string().regex(/^(?!refs\/heads\/$)[^\s\p{Cc}]{1,255}$/u) }),
  dene: z.strictObject({ proje }),
  yeniden_yolla: z.strictObject({ proje, uc, id: z.string().min(1).max(256).optional() }),
  kaldir: z.strictObject({ proje }),
} satisfies Record<RpcIslemi, z.ZodType>;

const ret = (neden: string, hatalar?: AbonelikHatasi[]): { tamam: false; neden: string; hatalar?: AbonelikHatasi[] } => ({ tamam: false, neden, ...(hatalar !== undefined && { hatalar }) });
const ver = <T>(veri: T): { tamam: true; veri: T } => ({ tamam: true, veri });

export class Projeler {
  readonly #a: ProjelerAyari;
  readonly #sql: SqlStorage;
  #kilit: Promise<unknown> = Promise.resolve();
  /** Kapının üst üste yanıt vermediği çağrılar. */
  #kapiHatasi = 0;
  /** Son koşuda bir projenin işi yarım kaldı: yeniden deneneceği an. Araya giren çağrılar onu ertelemez. */
  #yarimIs = Infinity;

  constructor(a: ProjelerAyari) {
    this.#a = a;
    this.#sql = a.sql;
    this.#sql.exec(TABLOLAR);
    // Hiç okuma yapılamadıysa 36 saat buradan sayılır.
    this.#sql.exec("INSERT INTO defter_imlec (ad, deger) VALUES ('kurulus', ?) ON CONFLICT (ad) DO NOTHING", a.saat.simdi());
  }

  // --- koşular ----------------------------------------------------------------------------

  /** Zamanlanmış okuma: gazeteyi okur, haberleri kurar, günlük ve haftalık listeleri yazar, kanalları denetler. Fırlatmaz: okuma düşse de birikmiş olaylar işlenir. */
  async kos(an: Date): Promise<void> {
    await this.#guvenli("okuma_dustu", () => this.#a.okuma.oku(an));
    await this.#guvenli("islenme_yoklamasi_dustu", () => this.#a.okuma.islenmeYokla(an));
    await this.#isle(true);
    await this.#guvenli("denetim_dustu", () => this.#denetle());
    await this.#guvenli("temizlik_dustu", () => this.#temizle());
  }

  /** Alarm: yarım kalmış olayları işler, kanalları denetler, zamanı gelen mesajları yollar. Gazeteyi okumaz. Fırlatmaz. */
  async alarm(an: Date): Promise<void> {
    await this.#isle(false);
    await this.#guvenli("denetim_dustu", () => this.#denetle());
    await this.#guvenli("teslimat_dustu", () => this.#a.teslimat.calistir(an));
  }

  /** Alarmın kurulacağı an: teslimatın sıradaki işi, en geç `ALARM_AZAMI_MS` sonra. Fırlatmaz. */
  sonraki(): number {
    const enGec = Math.min(this.#an() + ALARM_AZAMI_MS, this.#yarimIs);
    try {
      return Math.min(this.#a.teslimat.sonraki()?.getTime() ?? enGec, enGec);
    } catch {
      return enGec;
    }
  }

  async #guvenli(olay: string, is: () => unknown): Promise<void> {
    try {
      await is();
    } catch {
      gunluk(olay);
    }
  }

  async #isle(okumadanSonra: boolean): Promise<void> {
    let yarim = false;
    let nolar: string[] = [];
    try {
      this.#dizinle();
      nolar = this.#sql.exec<{ no: string }>("SELECT no FROM proje WHERE abonelik IS NOT NULL ORDER BY rowid").toArray().map((p) => p.no);
    } catch {
      gunluk("dizin_dustu");
      yarim = true;
      await this.#guvenli("yarim_yazilamadi", () => this.#sql.exec("UPDATE proje SET yarim_an = COALESCE(yarim_an, ?) WHERE abonelik IS NOT NULL", this.#an()));
    }
    for (const no of nolar) {
      try {
        await this.#sirayla(async () => {
          await this.#biriken(no);
          if (okumadanSonra) await this.#adlariYenidenSor(no);
          this.#listeleriKur(no, okumadanSonra);
          this.#sql.exec("UPDATE proje SET yarim_an = NULL WHERE no = ? AND yarim_an IS NOT NULL", no);
        });
      } catch (hata) {
        if (hata instanceof ProjeKaldirildi) continue;
        gunluk("proje_islenemedi", { proje: no });
        yarim = true;
        await this.#guvenli("yarim_yazilamadi", () => this.#sql.exec("UPDATE proje SET yarim_an = COALESCE(yarim_an, ?) WHERE no = ?", this.#an(), no));
      }
    }
    this.#yarimIs = yarim ? this.#an() + YARIM_IS_MS : Infinity;
  }

  /** İşler birbirini bekler; biri düşerse sıradaki yine koşar. */
  #sirayla<T>(is: () => Promise<T>): Promise<T> {
    const sonuc = this.#kilit.then(() => {
      this.#kapiHatasi = 0;
      return is();
    });
    this.#kilit = sonuc.catch(() => {});
    return sonuc;
  }

  #an(): number {
    return this.#a.saat.simdi();
  }

  // --- ortak dizin ------------------------------------------------------------------------

  #imlec(ad: "olay" | "islenme" | "kurulus"): number {
    return this.#sql.exec<{ deger: number }>("SELECT deger FROM defter_imlec WHERE ad = ?", ad).toArray()[0]?.deger ?? 0;
  }
  #imlecYaz(ad: "olay" | "islenme", deger: number): void {
    this.#sql.exec("INSERT INTO defter_imlec (ad, deger) VALUES (?, ?) ON CONFLICT (ad) DO UPDATE SET deger = excluded.deger", ad, deger);
  }

  /** `sonra`dan sonraki sayfa. İlerlemeyen sıra sonsuz döngü olurdu: hatadır. */
  #olaySayfasi(sonra: number): SiraliOlay[] {
    const sayfa = this.#a.okuma.olaylar({ sonra, azami: PARCA });
    if (sayfa.some((x) => x.sira <= sonra)) throw new Error("projeler: olay sırası ilerlemiyor");
    return sayfa;
  }

  /** Yeni olay ve işlenme satırlarını ortak dizine alır. Bekleme yoktur. */
  #dizinle(): void {
    for (;;) {
      const sayfa = this.#olaySayfasi(this.#imlec("olay"));
      if (sayfa.length === 0) break;
      this.#a.tekParca(() => {
        for (const x of sayfa) {
          try {
            this.#olayiDizinle(x);
          } catch {
            gunluk("olay_dizinlenemedi", { olay_id: x.olay.id }); // dizin yardımcıdır: eksik satır bütün projeleri durdurmaz, olay yine işlenir
          }
        }
        this.#imlecYaz("olay", Math.max(...sayfa.map((x) => x.sira)));
      });
    }
    for (;;) {
      const sonra = this.#imlec("islenme");
      const sayfa = this.#a.okuma.islenmeler({ sonra, azami: PARCA });
      if (sayfa.length === 0) return;
      if (sayfa.some((x) => x.sira <= sonra)) throw new Error("projeler: işlenme sırası ilerlemiyor");
      this.#a.tekParca(() => {
        for (const x of sayfa)
          this.#sql.exec("INSERT OR REPLACE INTO dizin_islenme (olay_id, adres, hal, metin_gunu) VALUES (?, ?, ?, ?)", x.olay_id, duzenlemeAdresi(x.adres) ?? x.adres, x.hal, x.metin_gunu);
        this.#imlecYaz("islenme", Math.max(...sayfa.map((x) => x.sira)));
      });
    }
  }

  /** Metni sonradan okunan olayın yeni satırı eskisinin yerine geçer. */
  #olayiDizinle({ sira, olay }: SiraliOlay): void {
    const { id, rg, degistiren } = olay;
    this.#sql.exec("DELETE FROM dizin_degisen WHERE olay_id = ?", id);
    // Haberde yalnız düz numara yazılır (şema): Anayasa Mahkemesi kararı bekleyen değişiklik sayılmaz.
    if (degistiren !== null && /^\d{1,5}$/.test(degistiren.no)) {
      for (const e of olay.etkilenenler) {
        const adres = e.adres === null || e.iliski !== "degisen" ? null : duzenlemeAdresi(e.adres);
        if (adres === null) continue;
        const okunan = okunanMaddeler(e.maddeler);
        const eksik = e.butunuyle || okunan.length === 0 || okunan.length < e.maddeler!.length;
        for (const madde of [...okunan, ...(eksik ? [""] : [])])
          this.#sql.exec("INSERT OR IGNORE INTO dizin_degisen (olay_id, adres, madde, gun, mukerrer, rg_sira, no) VALUES (?, ?, ?, ?, ?, ?, ?)", id, adres, madde, rg.gun, rg.mukerrer ?? 0, rg.sira, degistiren.no);
      }
    }
    let okunamadi = true;
    try {
      okunamadi = okunamadiMi(olay);
    } catch {
      // karar verilemeyen olay da listelenir
    }
    if (okunamadi) this.#sql.exec("INSERT OR REPLACE INTO dizin_okunamayan (olay_id, sira, gun, baslik, resmi_link) VALUES (?, ?, ?, ?, ?)", id, sira, rg.gun, rg.baslik, rg.resmi_link);
    else this.#sql.exec("DELETE FROM dizin_okunamayan WHERE olay_id = ?", id);
  }

  // --- olaydan habere ---------------------------------------------------------------------

  /** Projenin işlenmemiş olaylarını, sonra işlenme hâllerini haber yapar. İşlenme hâli, olayının haberinden önce ele alınmaz. */
  async #biriken(no: string): Promise<void> {
    for (;;) {
      const p = this.#proje(no);
      const sayfa = this.#olaySayfasi(p.islenen_olay_sirasi);
      if (sayfa.length > 0) {
        await this.#olaylariYaz(p, sayfa);
        continue;
      }
      const haller = this.#a.okuma.islenmeler({ sonra: p.islenen_islenme_sirasi, azami: PARCA });
      if (haller.length === 0) return;
      if (haller.some((x) => x.sira <= p.islenen_islenme_sirasi)) throw new Error("projeler: işlenme sırası ilerlemiyor");
      await this.#islenmeleriYaz(p, haller);
    }
  }

  async #olaylariYaz(p: ProjeSatiri, sayfa: SiraliOlay[]): Promise<void> {
    this.#dizinle();
    const hazir = await this.#hazirla(sayfa.map((x) => x.olay), JSON.parse(p.abonelik!) as SunucuAboneligi);
    this.#a.tekParca(() => {
      this.#proje(p.no);
      const an = this.#an();
      for (const h of hazir) {
        const x = this.#eslesen(p.no, h, an);
        // Yeni satır günün listesinde bekleyen eskisinin yerine geçer: aynı kalem iki kez, metni okunup ilgisiz çıkan hiç yazılmaz.
        if (x !== null || !(h.islenemedi || h.olay.bilinmeyenler.includes("metin"))) this.#sql.exec("DELETE FROM proje_olasi WHERE proje = ? AND olay_id = ?", p.no, h.olay.id);
        if (x === null) continue;
        if (x.eslesme.kesinlik === "kesin") {
          const haber = this.#kesinYaz(p.no, x, false, an);
          if (haber !== null) this.#islenmisleriEkle(p.no, haber.id, x.olay.id, an);
        } else this.#sql.exec("INSERT INTO proje_olasi (proje, olay_id, json, an) VALUES (?, ?, ?, ?)", p.no, x.olay.id, JSON.stringify(x), an);
      }
      this.#sql.exec("UPDATE proje SET islenen_olay_sirasi = ? WHERE no = ?", Math.max(...sayfa.map((x) => x.sira)), p.no);
    });
  }

  /** Eşleştirir ve «eskiden» için kapıya sorar; hiçbir şey yazmaz. */
  async #hazirla(olaylar: readonly Olay[], abonelik: SunucuAboneligi, yeni?: ReadonlySet<string>): Promise<Hazir[]> {
    const hazir: Hazir[] = [];
    for (const olay of olaylar) {
      let eslesme: Eslesme | null;
      try {
        eslesme = esles(olay, abonelik, yeni);
      } catch {
        hazir.push({ olay, eslesme: null, eskiden: [], islenemedi: true });
        continue;
      }
      let eskiden: Eskiden[] = [];
      try {
        if (eslesme?.kesinlik === "kesin") eskiden = await this.#eskiden(olay, eslesme.satirlar, abonelik);
      } catch {
        gunluk("eskiden_dustu", { olay_id: olay.id }); // haber eski metinsiz gider
      }
      hazir.push({ olay, eslesme, eskiden, islenemedi: false });
    }
    return hazir;
  }

  /** Eşleştiğini yazar. İlgisizse ve işlenemediyse null; işlenemeyen haftalık listeye gider. */
  #eslesen(no: string, h: Hazir, an: number): EslesenOlay | null {
    if (h.islenemedi) this.#islenemeyen(no, h.olay);
    if (h.eslesme === null) return null;
    this.#sql.exec("INSERT OR IGNORE INTO proje_eslesme (proje, olay_id, an) VALUES (?, ?, ?)", no, h.olay.id, an);
    const metinsiz = this.#sql
      .exec<{ id: string }>("SELECT id FROM haber_kaydi WHERE olay_id = ? AND proje = ? AND metinsiz = 1 AND surduruldu = 0 ORDER BY rowid DESC LIMIT 1", h.olay.id, no)
      .toArray()[0];
    return { olay: h.olay, eslesme: h.eslesme, eskiden: h.eskiden, ...(metinsiz !== undefined && { metinsiz_id: metinsiz.id }) };
  }

  #islenemeyen(no: string, { id, rg }: Olay): void {
    gunluk("olay_islenemedi", { proje: no, olay_id: id });
    this.#sql.exec("INSERT OR REPLACE INTO proje_islenemeyen (proje, olay_id, gun, baslik, resmi_link) VALUES (?, ?, ?, ?, ?)", no, id, rg.gun, rg.baslik, rg.resmi_link);
  }

  /** Kesin haberi yazar; yazılan haberi döner (yinelenen ve kurulamayan null). */
  #kesinYaz(no: string, x: EslesenOlay, once: boolean, an: number): Haber | null {
    let haber: Haber;
    try {
      haber = this.#kimligiAyir(kesinHaberler({ projeNo: no, eslesenler: [x], abonelikten_once: once })[0]!);
    } catch {
      this.#islenemeyen(no, x.olay);
      return null;
    }
    if (!this.#haberYaz(no, haber, an)) return null;
    this.#sql.exec(
      "INSERT INTO haber_kaydi (id, proje, olay_id, metinsiz, adresler, an) VALUES (?, ?, ?, ?, ?, ?)",
      haber.id,
      no,
      x.olay.id,
      x.olay.bilinmeyenler.includes("metin") ? 1 : 0,
      JSON.stringify(this.#ilgiliAdresler(no, x)),
      an,
    );
    this.#surduruldu(no, x.olay);
    if (haber.onceki !== null) this.#sql.exec("UPDATE haber_kaydi SET surduruldu = 1 WHERE id = ?", haber.onceki);
    return haber;
  }

  /**
   * Aynı kimlikle gitmiş haberin olayı bundan farklıysa yeni haber ona çarpıp düşmesin: metni hiç okunamamış kalemin sonradan KESİK okunan metni de «metinsiz» kimliğini alır, ama artık neyin değiştiğini söyler.
   * Sıra numarası eklenir, öncekini sürdürür. Olay aynıysa kimlik de aynı kalır ve haber düşer.
   */
  #kimligiAyir(haber: Haber): Haber {
    const olayi = (h: Haber): string => JSON.stringify(h.olaylar[0]!.olay);
    let onceki: string | null = null;
    for (let no = 1; ; no++) {
      const id = no === 1 ? haber.id : `${haber.id}:${no}`;
      const giden = this.#sql.exec<{ json: string }>("SELECT json FROM haber WHERE id = ?", id).toArray()[0];
      if (giden === undefined) return onceki === null ? haber : sigdir({ ...haber, id, onceki });
      if (olayi(JSON.parse(giden.json) as Haber) === olayi(haber)) return { ...haber, id };
      onceki = id;
    }
  }

  /** Metni okunmuş olayın haberi yazıldı: metinsizken gidenlerin ikinci aşaması artık bu haberindir. */
  #surduruldu(no: string, olay: Olay): void {
    if (!olay.bilinmeyenler.includes("metin")) this.#sql.exec("UPDATE haber_kaydi SET surduruldu = 1 WHERE olay_id = ? AND proje = ? AND metinsiz = 1", olay.id, no);
  }

  /** Kesin satırların dayandığı düzenlemeler: ikinci aşama yalnız bunlar için gider. Yalnız başlıkla tutan satırda aboneliğin adresi. */
  #ilgiliAdresler(no: string, { olay, eslesme }: EslesenOlay): string[] {
    const ham = this.#proje(no).abonelik;
    const takip = ham === null ? [] : (JSON.parse(ham) as SunucuAboneligi).takip;
    const adresler = eslesme.satirlar
      .filter((s) => KESIN_TURLER.has(s.tur))
      .flatMap((s) => (s.etkilenen.length > 0 ? s.etkilenen.map((i) => olay.etkilenenler[i]?.adres) : [s.takip === null ? undefined : takip[s.takip]?.adres]))
      .map((a) => (a == null ? null : duzenlemeAdresi(a)));
    return [...new Set(adresler.filter((a) => a !== null))];
  }

  /** Haberi yazar ve projenin bütün adreslerine sıraya koyar. Aynı kimlik ikinci kez yazılmaz: false. Çağıran `tekParca` içindedir. */
  #haberYaz(no: string, haber: Haber, an: number): boolean {
    if (this.#sql.exec("INSERT INTO haber (proje, id, json, an) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING sira", no, haber.id, JSON.stringify(haber), an).toArray().length === 0) return false;
    for (const u of this.#a.teslimat.durum(no).uclar) this.#a.teslimat.ekle(u.uc, { id: haber.id, tur: HABER_TURU, govde: haber });
    return true;
  }

  /**
   * Yeni adrese projenin son 30 gündeki haberleri: ilk listenin taraması adres eklenmeden önce biter. Doğrulanınca gider; adreste bulunan kimlik ikinci kez eklenmez. Deneme haberi ile yerine yenisi geçmiş
   * haber (metinsiz hâli ve onun «islendi»si) yollanmaz. Projenin sırasında `GECMIS_PAYI`na sığmayan geçmiş izleyen günlere yayılır.
   */
  #gecmisiEkle(no: string, uc: string): void {
    const an = this.#an();
    const gecersiz = new Set(this.#sql.exec<{ id: string }>("SELECT id FROM haber_kaydi WHERE proje = ? AND surduruldu = 1", no).toArray().map((k) => k.id));
    const { bugun_yollanan, uclar } = this.#a.teslimat.durum(no);
    let yer = uclar.reduce((n, u) => n + u.bekleyen + (u.durum === "dogrulanmadi" ? u.dogrulama_bekleyen : 0), bugun_yollanan);
    for (const { json } of this.#sql.exec<{ json: string }>("SELECT json FROM haber WHERE proje = ? AND an >= ? ORDER BY sira", no, an - TARAMA_GUN * GUN_MS).toArray()) {
      const haber = JSON.parse(json) as Haber;
      if (haber.asama === "deneme" || gecersiz.has((haber.asama === "islendi" ? haber.onceki : null) ?? haber.id)) continue;
      const enErken = Date.parse(`${gunEkle(gunu(an), Math.floor(yer++ / GECMIS_PAYI))}T00:00:00+03:00`);
      this.#a.teslimat.ekle(uc, { id: haber.id, tur: HABER_TURU, govde: haber }, enErken);
    }
  }

  // --- «eskiden» --------------------------------------------------------------------------

  /** Kapıya sorar. Yanıt gecikirse, düşerse ya da kapı üst üste susarsa null: haber kapıyı beklemez. */
  async #kapidan<T>(sor: () => Promise<KapiYaniti<T>>): Promise<KapiYaniti<T> | null> {
    if (this.#kapiHatasi >= KAPI_HATA_AZAMI) return null;
    const bitti = new AbortController();
    try {
      const y = await Promise.race([sor(), this.#a.saat.bekle(KAPI_SURESI_MS, bitti.signal).then(() => null)]);
      if (y !== null && (y.tamam || y.sebep === BULUNAMADI)) {
        this.#kapiHatasi = 0;
        return y;
      }
    } catch {
      // aşağıda sayılır
    } finally {
      bitti.abort();
    }
    this.#kapiHatasi += 1;
    return null;
  }

  /**
   * Kesin satırların dayandığı, metni değişen kayıtların arşivdeki eski metni; `olay.etkilenenler` ile aynı sırada, sorulmayanlar null alanlıdır. Hiçbiri sorulmayacaksa boş.
   * Değişikliği taşıyan metin «eskiden» diye yazılmaz (geç abonelik, uzun kesinti): işlenmişse ya da metnin son değişikliği gazetenin gününden eski değilse alanlar null kalır.
   */
  async #eskiden(olay: Olay, satirlar: Eslesme["satirlar"], abonelik: SunucuAboneligi): Promise<Eskiden[]> {
    const istenen = new Map<number, { maddeler: Set<string>; adres: string | null }>();
    for (const s of satirlar) {
      if (!KESIN_TURLER.has(s.tur)) continue;
      for (const i of s.etkilenen) {
        const e = olay.etkilenenler[i];
        if (e === undefined || e.iliski !== "degisen" || e.islem === "eklendi" || e.butunuyle) continue;
        const maddeler = okunanMaddeler(e.maddeler).filter((m) => m !== EK_CETVEL && (s.tur !== "madde" || s.maddeler?.includes(m) === true));
        if (maddeler.length === 0) continue;
        const kayit = istenen.get(i) ?? { maddeler: new Set<string>(), adres: null };
        for (const m of maddeler) kayit.maddeler.add(m);
        kayit.adres ??= duzenlemeAdresi(e.adres ?? (s.takip === null ? "" : (abonelik.takip[s.takip]?.adres ?? "")));
        istenen.set(i, kayit);
      }
    }
    if (istenen.size === 0) return [];
    const sonuc: Eskiden[] = [];
    const islenmis = new Map<string, boolean>();
    for (const [i, e] of olay.etkilenenler.entries()) {
      const k = istenen.get(i);
      if (k?.adres != null && !islenmis.has(k.adres)) islenmis.set(k.adres, await this.#islendiMi(olay, k.adres));
      const metin = k === undefined || (k.adres !== null && islenmis.get(k.adres) === true) ? null : await this.#arsivMetni(k.adres, e.ad, [...k.maddeler]);
      sonuc.push(
        metin === null || (metin.son_degisiklik !== null && metin.son_degisiklik >= olay.rg.gun)
          ? BOS_ESKIDEN
          : { ...metin, bekleyen_degistiren: k!.adres === null ? null : this.#bekleyenDegistiren(olay, k!.adres, [...k!.maddeler]) },
      );
    }
    return sonuc;
  }

  /** Günlük yoklama görmüşse defterden; görmediyse gazetesi eski günün olan kanun için kapıya sorulur. */
  async #islendiMi(olay: Olay, adres: string): Promise<boolean> {
    if (this.#sql.exec("SELECT hal FROM dizin_islenme WHERE olay_id = ? AND adres = ? AND hal = 'islendi'", olay.id, adres).toArray().length > 0) return true;
    const degistiren = olay.degistiren?.no ?? "";
    if (!kanunMu(adres) || !/^\d{1,5}$/.test(degistiren) || olay.rg.gun >= gunu(this.#an())) return false;
    const y = await this.#kapidan(() => this.#a.kapi.islendiMi({ kanun: adres.slice("tr://kanun/".length), degistiren }));
    return y?.tamam === true && y.veri.islendi;
  }

  /** Maddelerin arşivdeki metni, alt alta; hiçbiri yoksa null. */
  async #arsivMetni(adres: string | null, ad: string | null, maddeler: readonly string[]): Promise<(Eskiden & { kisaltildi?: true }) | null> {
    if (adres === null && ad === null) return null;
    const bulunan: ArsivMaddesi[] = [];
    let boy = 0;
    let eksik = false;
    for (const [n, madde] of maddeler.entries()) {
      if (n >= MADDE_AZAMI || boy > ALINTI_AZAMI) {
        eksik = true;
        break;
      }
      const y = await this.#kapidan(() => this.#a.kapi.madde({ ...(adres !== null ? { adres } : { ad: ad! }), madde }));
      if (y?.tamam !== true || y.veri.metin === null) continue;
      bulunan.push(y.veri);
      boy += y.veri.metin.length;
    }
    if (bulunan.length === 0) return null;
    const son = bulunan.map((b) => gunYaDaNull(b.son_degisiklik)).filter((g) => g !== null).sort();
    return { metin: bulunan.map((b) => b.metin).join("\n\n"), metin_gunu: gunYaDaNull(bulunan[0]!.metin_gunu), son_degisiklik: son.at(-1) ?? null, bekleyen_degistiren: null, ...(eksik && { kisaltildi: true as const }) };
  }

  /** Aynı maddeye değen, gazetede daha önce çıkmış ve metne işlendiği görülmemiş değişikliklerin ilki: arşivdeki metin ondan öncedir. Hangi maddeye değdiği bilinmeyen değişiklik de sayılır. */
  #bekleyenDegistiren(olay: Olay, adres: string, maddeler: readonly string[]): string | null {
    const { gun, mukerrer, sira } = olay.rg;
    return (
      this.#sql
        .exec<{ no: string }>(
          `SELECT d.no FROM dizin_degisen d WHERE d.adres = ? AND d.olay_id != ? AND d.no != ? AND (d.madde = '' OR d.madde IN (SELECT value FROM json_each(?)))
              AND (d.gun, d.mukerrer, d.rg_sira) < (?, ?, ?)
              AND NOT EXISTS (SELECT 1 FROM dizin_islenme i WHERE i.olay_id = d.olay_id AND i.adres = d.adres AND i.hal = 'islendi')
            ORDER BY d.gun, d.mukerrer, d.rg_sira LIMIT 1`,
          adres,
          olay.id,
          olay.degistiren?.no ?? "",
          JSON.stringify(maddeler),
          gun,
          mukerrer ?? 0,
          sira,
        )
        .toArray()[0]?.no ?? null
    );
  }

  // --- metne işlenme ----------------------------------------------------------------------

  async #islenmeleriYaz(p: ProjeSatiri, haller: IslenmeHali[]): Promise<void> {
    this.#dizinle();
    const haberler: Haber[] = [];
    for (const hal of haller) {
      const adres = duzenlemeAdresi(hal.adres);
      if (adres === null) continue;
      for (const k of this.#kayitlar(p.no, hal.olay_id, adres)) haberler.push(await this.#islenmeHaberi(k, adres, hal.hal));
    }
    this.#a.tekParca(() => {
      this.#proje(p.no);
      for (const h of haberler) this.#haberYaz(p.no, h, this.#an());
      this.#sql.exec("UPDATE proje SET islenen_islenme_sirasi = ? WHERE no = ?", Math.max(...haller.map((x) => x.sira)), p.no);
    });
  }

  /** Projenin, bu olayın bu düzenlemesi için aldığı kesin haberler. Metinsizken gidip yerine yenisi geçmiş olan sayılmaz. */
  #kayitlar(no: string, olayId: string, adres: string): Kayit[] {
    return this.#sql
      .exec<Kayit>("SELECT k.id, k.adresler, h.json FROM haber_kaydi k JOIN haber h ON h.id = k.id WHERE k.olay_id = ? AND k.proje = ? AND k.surduruldu = 0 ORDER BY h.sira", olayId, no)
      .toArray()
      .filter((k) => (JSON.parse(k.adresler) as string[]).includes(adres));
  }

  async #islenmeHaberi(k: Kayit, adres: string, hal: IslenmeHali["hal"]): Promise<Haber> {
    const h = islenmeHaberiKur(k, adres, hal);
    const o = h.olaylar[0]!;
    if (hal === "islendi" || o.eskiden.length === 0) return h;
    // Kaynak eski metni veriyor: metin bugünkü okunuşuyla gider, kapı susarsa ilk haberdekiyle.
    const eskiden: HaberOlayi["eskiden"] = [];
    for (const [i, e] of o.olay.etkilenenler.entries()) {
      const maddeler = okunanMaddeler(e.maddeler).filter((m) => m !== EK_CETVEL);
      const yeni = o.eskiden[i]!.metin === null || maddeler.length === 0 ? null : await this.#arsivMetni(adres, null, maddeler);
      eskiden.push(yeni === null ? o.eskiden[i]! : { ...yeni, bekleyen_degistiren: o.eskiden[i]!.bekleyen_degistiren });
    }
    return sigdir({ ...h, olaylar: [{ ...o, eskiden }] });
  }

  // --- günlük ve haftalık listeler --------------------------------------------------------

  #listeleriKur(no: string, okumadanSonra: boolean): void {
    this.#a.tekParca(() => {
      this.#olasilariKur(this.#proje(no), okumadanSonra);
      if (okumadanSonra) this.#okunamayanlariKur(this.#proje(no));
    });
  }

  /**
   * Günün olasıları son okumadan sonra, o günün adıyla gider. O koşu kaçtıysa sonraki okumada, kaçan günün adıyla: bugünün adı akşama kalır, akşamın haberi ona çarpıp düşmez. Adı kullanılmış güne ikinci haber
   * kurulmaz, birikenler sıradakine kalır. Alarm yalnız iki günlük gecikmeyi kapatır.
   */
  #olasilariKur(p: ProjeSatiri, okumadanSonra: boolean): void {
    const an = this.#an();
    this.#sql.exec(`DELETE FROM proje_olasi WHERE proje = ? AND ${OLAYSIZ("proje_olasi.olay_id")}`, p.no);
    const satirlar = this.#sql.exec<{ olay_id: string; json: string; an: number }>("SELECT olay_id, json, an FROM proje_olasi WHERE proje = ? ORDER BY an, rowid", p.no).toArray();
    if (satirlar.length === 0) return;
    const bugun = gunu(an);
    const dun = gunEkle(bugun, -1);
    const enEski = gunu(satirlar[0]!.an);
    const sonOkuma = okumadanSonra && Number(istanbulZamani(an).slice(11, 13)) >= SON_OKUMA_SAATI;
    const gun = sonOkuma ? bugun : enEski < (okumadanSonra ? bugun : dun) ? dun : null;
    if (gun === null || (p.olasi_gun !== null && p.olasi_gun >= gun)) return;
    this.#olasiYaz(p.no, satirlar.map((s) => JSON.parse(s.json) as EslesenOlay), gun, false, an);
    this.#sql.exec("DELETE FROM proje_olasi WHERE proje = ?", p.no);
    this.#sql.exec("UPDATE proje SET olasi_gun = ? WHERE no = ?", gun, p.no);
  }

  #olasiYaz(no: string, olasilar: readonly EslesenOlay[], kurulus_gunu: string, once: boolean, an: number): void {
    const kur = (eslesenler: readonly EslesenOlay[]) => olasiHaber({ projeNo: no, eslesenler, abonelikten_once: once, kurulus_gunu });
    // Kurulamayan bir olay günün listesini düşürmez.
    const saglam = olasilar.filter((x) => {
      try {
        return kur([x]) !== null;
      } catch {
        this.#islenemeyen(no, x.olay);
        return false;
      }
    });
    const haber = kur(saglam);
    if (haber !== null && this.#haberYaz(no, haber, an)) for (const x of saglam) this.#surduruldu(no, x.olay);
  }

  /**
   * Haftanın ilk okumasında: hangi düzenlemeye değdiği hâlâ okunamamış ve projeyle hiç eşleşmemiş kalemler, başta da fihristi okunamayan günler (gün başına bir kez). Projenin henüz işlemediği olay sonraki
   * haftaya kalır. Metni sonradan okunup olay çıkmayan kalem (ret kararı) yazılmaz. Okuma durmuşsa liste dönüşünü bekler.
   */
  #okunamayanlariKur(p: ProjeSatiri): void {
    const an = this.#an();
    const hafta = isoHafta(gunu(an));
    if (p.okunamayan_hafta >= hafta) return;
    const okuma = this.#gazeteDurumu({ yarim_an: null }, an);
    if (okuma.takip_calismiyor) return; // okuma durmuş: açık günlerin çoğu dönünce okunur
    const bugun = gunu(an);
    const gunler = this.#bildirilmemisGunler(p, okuma.acik_gunler).filter((g) => g < gunEkle(bugun, -ACIK_GUN_AZAMI));
    for (const gun of gunler) this.#sql.exec("INSERT INTO proje_acik_gun (proje, gun) VALUES (?, ?)", p.no, gun);
    const okunamayan = this.#sql
      .exec<OkunamayanKalem>(
        `SELECT gun, baslik, resmi_link FROM (
            SELECT o.olay_id, o.gun, o.baslik, o.resmi_link FROM dizin_okunamayan o WHERE o.sira > ? AND o.sira <= ? AND o.gun >= ?
              AND NOT EXISTS (SELECT 1 FROM proje_eslesme e WHERE e.proje = ? AND e.olay_id = o.olay_id) AND NOT ${OLAYSIZ("o.olay_id")}
            UNION SELECT olay_id, gun, baslik, resmi_link FROM proje_islenemeyen WHERE proje = ?
          ) GROUP BY olay_id ORDER BY gun, olay_id`,
        p.okunamayan_sirasi,
        p.islenen_olay_sirasi,
        gunEkle(gunu(p.kurulus), -TARAMA_GUN),
        p.no,
        p.no,
      )
      .toArray();
    const haber = okunamayanlarHaberi({ projeNo: p.no, kurulus_haftasi: hafta, kalemler: [...gunler.map((gun) => this.#gunSatiri(gun)), ...okunamayan] });
    if (haber !== null) this.#haberYaz(p.no, haber, an);
    this.#sql.exec("DELETE FROM proje_islenemeyen WHERE proje = ?", p.no);
    this.#sql.exec("UPDATE proje SET okunamayan_hafta = ?, okunamayan_sirasi = islenen_olay_sirasi WHERE no = ?", hafta, p.no);
  }

  #gunSatiri(gun: string): OkunamayanKalem {
    const geldi = this.#sql.exec("SELECT 1 FROM okuma_fihrist WHERE gun = ? AND okundu IS NOT NULL", gun).toArray().length > 0;
    return { gun, baslik: "", resmi_link: `https://www.resmigazete.gov.tr/eskiler/${gun.slice(0, 4)}/${gun.slice(5, 7)}/${gun.replaceAll("-", "")}.htm`, aciklama: geldi ? GUN_ACIKLAMASI.eksik : GUN_ACIKLAMASI.okunamadi };
  }

  // --- kanallar (tasarım §7.4) --------------------------------------------------------------

  /** Kapanmamış ama haftalık listeyle henüz bildirilmemiş günler. Projenin baktığı aralıktan eskisi onu ilgilendirmez. */
  #bildirilmemisGunler({ no, kurulus }: Pick<ProjeSatiri, "no" | "kurulus">, acikGunler: readonly string[]): string[] {
    const bildirilen = new Set(this.#sql.exec<{ gun: string }>("SELECT gun FROM proje_acik_gun WHERE proje = ?", no).toArray().map((g) => g.gun));
    const enEski = gunEkle(gunu(kurulus), -TARAMA_GUN);
    return acikGunler.filter((g) => g >= enEski && !bildirilen.has(g));
  }

  #gazeteDurumu({ yarim_an }: Pick<ProjeSatiri, "yarim_an">, an: number): Durum["gazete"] {
    const d = this.#a.okuma.durum();
    const sonOkuma = d.son_okuma === null ? this.#imlec("kurulus") : Date.parse(d.son_okuma);
    const son = Math.min(sonOkuma, yarim_an ?? sonOkuma);
    return { ...d, takip_calismiyor: an - son > OKUMA_SESSIZLIGI_MS };
  }
  #depo(no: string): DepoSatiri | null {
    return this.#sql.exec<DepoSatiri>("SELECT depo_no, proje, dal, eklenme, ugrama FROM proje_depo WHERE proje = ?", no).toArray()[0] ?? null;
  }
  #sessizMi(d: DepoSatiri, an: number): boolean {
    return an - (d.ugrama ?? d.eklenme) > GITHUB_SESSIZLIGI_MS;
  }

  /** Susan kanalı programa bir kez, düzelince bir kez bildirir; yalnız programı olan projeye haftada bir nabız yollar. Bekleme yoktur. */
  #denetle(): void {
    const an = this.#an();
    for (const p of this.#sql.exec<Pick<ProjeSatiri, "no" | "kurulus" | "nabiz_an" | "yarim_an">>("SELECT no, kurulus, nabiz_an, yarim_an FROM proje").toArray()) {
      const { no, nabiz_an } = p;
      const g = this.#gazeteDurumu(p, an);
      // Kesintinin günleri kapanmadan düzeldi denmez. Kalıcı açık gün listeyle bildirilince beklenmez: yoksa sonraki kesinti hiç duyulmazdı.
      const bosluk = p.yarim_an !== null || this.#bildirilmemisGunler(p, g.acik_gunler).length > 0;
      const depo = this.#depo(no);
      this.#a.tekParca(() => {
        this.#kanaliDenetle(no, "gazete", { sustu: g.takip_calismiyor, duzeldi: !g.takip_calismiyor && !bosluk, son: g.son_okuma }, an);
        if (depo === null) this.#sql.exec("DELETE FROM proje_kanal WHERE proje = ? AND kanal = 'github'", no);
        else this.#kanaliDenetle(no, "github", { sustu: this.#sessizMi(depo, an), duzeldi: depo.ugrama !== null && !this.#sessizMi(depo, an), son: iso(depo.ugrama) }, an);
        if (depo === null && an - (nabiz_an ?? 0) >= NABIZ_ARALIGI_MS && this.#programa(no, `nabiz:${an}:${no}`, NABIZ_TURU, { son_okuma: g.son_okuma })) this.#sql.exec("UPDATE proje SET nabiz_an = ? WHERE no = ?", an, no);
      });
    }
  }

  #kanaliDenetle(no: string, kanal: DurumMesaji["kanal"], d: { sustu: boolean; duzeldi: boolean; son: string | null }, an: number): void {
    const suren = this.#sql.exec<{ an: number }>("SELECT an FROM proje_kanal WHERE proje = ? AND kanal = ?", no, kanal).toArray()[0];
    const yolla = (durum: DurumMesaji["durum"], bas: number) => this.#programa(no, `durum:${kanal}:${durum}:${bas}:${no}`, DURUM_TURU, { kanal, durum, son: d.son } satisfies DurumMesaji);
    // Programa ulaşan mesaj yoksa sustuğu yazılmaz: adres sonradan doğrulanırsa o zaman bildirilir.
    if (suren === undefined && d.sustu && yolla("calismiyor", an)) this.#sql.exec("INSERT INTO proje_kanal (proje, kanal, an) VALUES (?, ?, ?)", no, kanal, an);
    else if (suren !== undefined && d.duzeldi) {
      yolla("duzeldi", suren.an);
      this.#sql.exec("DELETE FROM proje_kanal WHERE proje = ? AND kanal = ?", no, kanal);
    }
  }

  /** Durum mesajını yalnız doğrulanmış adreslere sıraya koyar: günler sonra doğrulanan adrese eski durum gitmez. @returns en az bir adres var mıydı. */
  #programa(no: string, id: string, tur: string, govde: unknown): boolean {
    const acik = this.#a.teslimat.durum(no).uclar.filter((u) => u.durum === "acik");
    for (const u of acik) this.#a.teslimat.ekle(u.uc, { id, tur, govde });
    return acik.length > 0;
  }

  #temizle(): void {
    const an = this.#an() - SAKLAMA_MS;
    const gun = gunu(an);
    this.#a.tekParca(() => {
      this.#sql.exec("DELETE FROM haber WHERE an < ?", an);
      this.#sql.exec("DELETE FROM haber_kaydi WHERE an < ?", an);
      this.#sql.exec("DELETE FROM proje_eslesme WHERE an < ?", an);
      this.#sql.exec("DELETE FROM dizin_islenme WHERE olay_id IN (SELECT olay_id FROM dizin_degisen WHERE gun < ?)", gun);
      this.#sql.exec("DELETE FROM dizin_degisen WHERE gun < ?", gun);
      this.#sql.exec("DELETE FROM dizin_okunamayan WHERE gun < ?", gun);
      this.#sql.exec("DELETE FROM proje_acik_gun WHERE gun < ?", gun);
    });
  }

  // --- proje ve abonelik ------------------------------------------------------------------

  #proje(no: string): ProjeSatiri {
    const p = this.#sql.exec<ProjeSatiri>("SELECT * FROM proje WHERE no = ?", no).toArray()[0];
    if (p === undefined) throw new ProjeKaldirildi();
    return p;
  }
  #projeAdiyla(ad: string): ProjeSatiri | null {
    return this.#sql.exec<ProjeSatiri>("SELECT * FROM proje WHERE ad = ?", adDuz(ad)).toArray()[0] ?? null;
  }
  /** Yoksa kurar; sınır dolduysa null. Bekleme yoktur: aynı ad iki kez kurulmaz. */
  #projeKur(ad: string): ProjeSatiri | null {
    const eski = this.#projeAdiyla(ad);
    if (eski !== null) return eski;
    if (this.#sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM proje").one().n >= PROJE_AZAMI) return null;
    const no = `p${onalti(8)}`;
    const an = this.#an();
    this.#sql.exec("INSERT INTO proje (no, ad, kurulus, okunamayan_hafta) VALUES (?, ?, ?, ?)", no, adDuz(ad), an, isoHafta(gunu(an)));
    return this.#proje(no);
  }

  /** Adı yazılmamış kanun dışı adres hata değildir: adı kapıdan alınır. */
  #abonelikHatalari(abonelik: unknown): AbonelikHatasi[] {
    return aboneligiDenetle(abonelik).hatalar.filter((h) => h.neden !== AD_GEREKLI);
  }

  /** Adsız satırlara adını yazar: önce kayıttaki, sonra kapının bildiği. Bulunan ad gazetede aranamayacak bir adsa bulunmamış sayılır. */
  async #adlariDoldur(ham: SunucuAboneligi, eski: SunucuAboneligi | null): Promise<Adlar> {
    const bilinen = new Map<string, string | null>();
    for (const s of eski?.takip ?? []) if (s.adres !== undefined && s.ad !== undefined && !kanunMu(s.adres)) bilinen.set(duzenlemeAdresi(s.adres) ?? s.adres, s.ad);
    const bulunamayan: string[] = [];
    const uyarilar: AbonelikHatasi[] = [];
    const takip: SunucuAboneligi["takip"] = [];
    for (const [i, s] of ham.takip.entries()) {
      if (!adsizMi(s)) {
        takip.push(s);
        continue;
      }
      const adres = duzenlemeAdresi(s.adres) ?? s.adres;
      if (!bilinen.has(adres)) {
        const y = await this.#kapidan(() => this.#a.kapi.ad(adres));
        if (y !== null) {
          const ad = y.tamam ? y.veri.ad : null;
          bilinen.set(adres, ad !== null && aboneligiDenetle({ surum: 1, proje: "p", takip: [{ adres, ad }], konular: [], kurullar: [] }).gecerli ? ad : null);
        }
      }
      const ad = bilinen.get(adres);
      if (ad === undefined) uyarilar.push({ satir: `takip[${i}].ad`, neden: ADI_SORULAMADI });
      else if (ad === null) bulunamayan.push(s.adres);
      takip.push(ad == null ? s : { ...s, ad });
    }
    return { dolu: { ...ham, takip }, bulunamayan: [...new Set(bulunamayan)], uyarilar };
  }

  /**
   * Aboneliği yazar. Eski listenin işlenmemiş olayları önce ESKİ listeyle işlenir; sonra eklenen satırlar için defterin son 30 günü taranır ve hepsi abonelikle birlikte tek parçada yazılır. Tarama sürerken gelen olay
   * imlecin ilerisindedir: yeni listeyle, olağan yoldan işlenir.
   * @param kaynak null: yalnız adlar tamamlanıyor; listeyi kimin, ne zaman yazdığı değişmez.
   */
  async #abonelikUygula(no: string, ham: SunucuAboneligi, kaynak: AbonelikKaynagi | null, adlar?: Adlar): Promise<EsitlemeSonucu> {
    const oku = (json: string | null) => (json === null ? null : (JSON.parse(json) as SunucuAboneligi));
    const { dolu, bulunamayan, uyarilar } = adlar ?? (await this.#adlariDoldur(ham, oku(this.#proje(no).abonelik)));
    if (this.#proje(no).abonelik !== null) await this.#biriken(no);
    this.#dizinle();

    const p = this.#proje(no);
    const eski = oku(p.abonelik);
    const ilk = eski === null;
    const tavan = ilk ? this.#imlec("olay") : p.islenen_olay_sirasi;
    const islenmeTavani = ilk ? this.#imlec("islenme") : p.islenen_islenme_sirasi;
    const an = this.#an();
    const { defter_baslangici } = this.#a.okuma.durum();
    const gunden = gunEkle(gunu(an), -TARAMA_GUN);
    const yeni = yeniSatirlar(eski, dolu);
    const hazir = yeni.size === 0 ? [] : await this.#hazirla(this.#sonOlaylar(gunden, tavan), dolu, yeni);

    this.#a.tekParca(() => {
      this.#proje(no);
      this.#sql.exec("UPDATE proje SET ham = ?, abonelik = ?, islenen_olay_sirasi = ?, islenen_islenme_sirasi = ? WHERE no = ?", JSON.stringify(ham), JSON.stringify(dolu), tavan, islenmeTavani, no);
      if (kaynak !== null) this.#sql.exec("UPDATE proje SET guncelleme = ?, kaynak = ? WHERE no = ?", an, kaynak, no);
      const olasilar: EslesenOlay[] = [];
      for (const h of hazir) {
        const x = this.#eslesen(no, h, an);
        if (x?.eslesme.kesinlik === "olasi") olasilar.push(x);
        const haber = x?.eslesme.kesinlik === "kesin" ? this.#kesinYaz(no, x, true, an) : null;
        if (haber !== null) this.#islenmisleriEkle(no, haber.id, x!.olay.id, an);
      }
      this.#olasiYaz(no, olasilar, gunu(an), true, an);
    });
    const onceki = oku(p.ham);
    return {
      eklenen: satirEtiketleri(onceki, ham),
      cikan: onceki === null ? [] : satirEtiketleri(ham, onceki),
      adi_bulunamayan: bulunamayan,
      uyarilar: [...aboneligiDenetle(ham).uyarilar, ...uyarilar],
      tarama_baslangici: defter_baslangici === null ? null : defter_baslangici > gunden ? defter_baslangici : gunden,
    };
  }

  /** Taranan günlerin olayları, her birinin son satırıyla. */
  #sonOlaylar(gunden: string, tavan: number): Olay[] {
    const olaylar = new Map<string, Olay>();
    for (let sonra = 0; ; ) {
      const sayfa = this.#a.okuma.olaylar({ gunden, sonra, azami: PARCA });
      if (sayfa.some((x) => x.sira <= sonra)) throw new Error("projeler: olay sırası ilerlemiyor");
      for (const { sira, olay } of sayfa) if (sira <= tavan && olay.rg.gun >= gunden) olaylar.set(olay.id, olay);
      if (sayfa.length === 0) return [...olaylar.values()];
      sonra = Math.max(...sayfa.map((x) => x.sira));
    }
  }

  /** Olayın metne işlendiği haberinden önce görülmüşse (geç abonelik, geç okunan metin) devamı da hemen yazılır: işlenme satırı imlecin gerisinde kalmıştır. */
  #islenmisleriEkle(no: string, haberId: string, olayId: string, an: number): void {
    for (const { adres, hal } of this.#sql.exec<{ adres: string; hal: IslenmeHali["hal"] }>("SELECT adres, hal FROM dizin_islenme WHERE olay_id = ?", olayId).toArray()) {
      const k = this.#kayitlar(no, olayId, adres).find((x) => x.id === haberId);
      if (k !== undefined) this.#haberYaz(no, islenmeHaberiKur(k, adres, hal), an);
    }
  }

  /** Kapının geçen sefer veremediği adlar yeniden sorulur; bulunan ad yeni satır sayılır ve son 30 gün onunla taranır. */
  async #adlariYenidenSor(no: string): Promise<void> {
    const p = this.#proje(no);
    const dolu = JSON.parse(p.abonelik!) as SunucuAboneligi;
    if (!dolu.takip.some(adsizMi)) return;
    const ham = JSON.parse(p.ham!) as SunucuAboneligi;
    const adlar = await this.#adlariDoldur(ham, dolu);
    if (adlar.dolu.takip.some((s, i) => s.ad !== dolu.takip[i]?.ad)) await this.#abonelikUygula(no, ham, null, adlar);
  }

  // --- dışarıya açılan işler --------------------------------------------------------------

  depoProjesi(depoNo: string): { projeNo: string; dal: string } | null {
    const d = this.#sql.exec<DepoSatiri>("SELECT * FROM proje_depo WHERE depo_no = ?", depoNo).toArray()[0];
    return d === undefined ? null : { projeNo: d.proje, dal: d.dal };
  }

  /** GitHub işinin sorusu. İşin uğradığını yazar; sessiz sanılıyorsa düzeldiğini programa bildirir. */
  haberler(no: string, sonra: number): HaberSayfasi {
    const p = this.#proje(no);
    this.#sql.exec("UPDATE proje_depo SET ugrama = ? WHERE proje = ?", this.#an(), no);
    try {
      this.#denetle();
    } catch {
      gunluk("denetim_dustu"); // haberler yine verilir
    }
    return { ...this.#sayfa(no, sonra), durum: this.#durum(p) };
  }

  /** `sonra` hiç verilmemiş bir sıraysa (defter yeniden kurulmuş) baştan verilir: yoksa yeni haberler o sıraya gelene kadar görünmezdi. */
  #sayfa(no: string, istenen: number): Omit<HaberSayfasi, "durum"> {
    const { son: enSon } = this.#sql.exec<{ son: number | null }>("SELECT MAX(sira) AS son FROM haber").one();
    const sonra = istenen > (enSon ?? 0) ? 0 : istenen;
    const satirlar = this.#sql.exec<{ sira: number; json: string }>("SELECT sira, json FROM haber WHERE proje = ? AND sira > ? ORDER BY sira LIMIT ?", no, sonra, SAYFA_HABER + 1).toArray();
    const haberler = satirlar.slice(0, SAYFA_HABER).map((s): SiraliHaber => ({ sira: s.sira, haber: JSON.parse(s.json) as Haber }));
    return { haberler, son: haberler.at(-1)?.sira ?? sonra, dahasi: satirlar.length > SAYFA_HABER };
  }

  #durum(p: ProjeSatiri): Durum {
    const an = this.#an();
    const a = p.abonelik === null ? null : (JSON.parse(p.abonelik) as SunucuAboneligi);
    const d = this.#depo(p.no);
    return {
      proje: p.ad,
      gazete: this.#gazeteDurumu(p, an),
      abonelik: { satir: a === null ? 0 : a.takip.length + a.konular.length + a.kurullar.length, guncelleme: iso(p.guncelleme), kaynak: p.kaynak },
      github: d === null ? null : { depo_no: d.depo_no, dal: d.dal, son_ugrama: iso(d.ugrama), sessiz: this.#sessizMi(d, an) },
      teslimat: this.#a.teslimat.durum(p.no),
    };
  }

  /** GitHub işinin yolladığı liste: yalnız deponun bağlı olduğu projeye, projenin kendi adıyla. */
  abonelikYaz(no: string, abonelik: unknown): Promise<Yanit<EsitlemeSonucu>> {
    return kaldirildiysaYok(() =>
      this.#sirayla(async () => {
        if (this.#depo(no) === null) return ret(RED.proje_yok);
        const hatalar = this.#abonelikHatalari(abonelik);
        if (hatalar.length > 0) return ret(RED.abonelik, hatalar);
        const a = abonelik as SunucuAboneligi;
        if (adDuz(a.proje) !== this.#proje(no).ad) return ret(RED.abonelik, [{ satir: "proje", neden: BASKA_PROJE }]);
        return ver(await this.#abonelikUygula(no, a, "github"));
      }),
    );
  }

  /** Beklenmeyen hata dışarı fırlar; iletisini gizlemek çağıranın işidir (`defter.ts`). */
  async cagir(islem: string, girdi: unknown): Promise<Yanit<unknown>> {
    if (!Object.hasOwn(GIRDILER, islem)) return ret(RED.islem_yok);
    const ad = islem as RpcIslemi;
    const g = GIRDILER[ad].safeParse(girdi);
    // Değerin kendisi yinelenmez, yalnız yeri yazılır.
    if (!g.success) return ret(RED.girdi, g.error.issues.map((i) => ({ satir: i.path.join(".") || "girdi", neden: "alan eksik, fazla ya da biçimi yanlış" })));
    return kaldirildiysaYok(() => (this.#islemler[ad] as unknown as (g: unknown) => Yanit<unknown> | Promise<Yanit<unknown>>)(g.data));
  }

  readonly #islemler: { [K in RpcIslemi]: (g: RpcIslemleri[K]["girdi"]) => Yanit<RpcIslemleri[K]["veri"]> | Promise<Yanit<RpcIslemleri[K]["veri"]>> } = {
    esitle: ({ abonelik }) => {
      const hatalar = this.#abonelikHatalari(abonelik);
      if (hatalar.length > 0) return ret(RED.abonelik, hatalar);
      const varOlan = this.#projeAdiyla(abonelik.proje);
      return this.#sirayla(async () => {
        if (varOlan !== null) this.#proje(varOlan.no); // sırasını beklerken kaldırılan proje yeniden kurulmaz
        const p = this.#projeKur(abonelik.proje);
        if (p === null) return ret(RED.proje_dolu);
        if (this.#depo(p.no) !== null) return ret(RED.depo_var);
        return ver(await this.#abonelikUygula(p.no, abonelik, "mcp"));
      });
    },
    // İmleç yalnız verilmiş sıraya kadar ilerler: uydurma bir `okundu` görülmemiş haberi atlatmaz.
    yeni: ({ proje, okundu }) =>
      this.#projede(proje, (p) => {
        const okunan = Math.max(p.mcp_okunan, Math.min(okundu ?? 0, p.mcp_verilen));
        const sayfa = this.#sayfa(p.no, okunan);
        this.#sql.exec("UPDATE proje SET mcp_okunan = ?, mcp_verilen = MAX(mcp_verilen, ?) WHERE no = ?", okunan, sayfa.son, p.no);
        return ver({ ...sayfa, durum: this.#durum(p) });
      }),
    durum: ({ proje }) =>
      proje === undefined
        ? ver({ projeler: this.#sql.exec<ProjeSatiri>("SELECT * FROM proje ORDER BY rowid").toArray().map((p) => this.#durum(p)) })
        : this.#projede(proje, (p) => ver({ projeler: [this.#durum(p)] })),
    adres_ekle: ({ proje, url }) =>
      this.#projede(proje, async (p) => {
        const y = this.#a.tekParca(() => {
          const y = this.#a.teslimat.adresEkle(p.no, url);
          if (y.tamam) this.#gecmisiEkle(p.no, y.uc);
          return y;
        });
        if (!y.tamam) return ret(RED.girdi, [{ satir: "url", neden: y.neden }]);
        const anahtarlar = await this.#a.teslimat.anahtarlar();
        this.#proje(p.no);
        return ver({ uc: y.uc, durum: y.durum, anahtarlar });
      }),
    adres_sil: ({ proje, uc }) =>
      this.#projede(proje, (p) => {
        const birakilan = this.#a.teslimat.adresSil(p.no, uc);
        return birakilan === null ? ret(RED.uc_yok) : ver({ birakilan_haber: birakilan });
      }),
    depo_ekle: ({ proje, depo_no, dal: yazilan }) => {
      const dal = yazilan.replace(/^refs\/heads\//, "");
      const sahibi = this.depoProjesi(depo_no);
      if (sahibi !== null && sahibi.projeNo !== this.#projeAdiyla(proje)?.no) return ret(RED.depo_baskasinda);
      const p = this.#projeKur(proje);
      if (p === null) return ret(RED.proje_dolu);
      if (sahibi !== null) this.#sql.exec("UPDATE proje_depo SET dal = ? WHERE depo_no = ?", dal, depo_no);
      // Projenin tek deposu olur: yenisi eskisinin yerine geçer.
      else this.#sql.exec("INSERT OR REPLACE INTO proje_depo (depo_no, proje, dal, eklenme) VALUES (?, ?, ?, ?)", depo_no, p.no, dal, this.#an());
      return ver({ hedef_kitle: this.#a.kendiKokeni });
    },
    dene: ({ proje }) =>
      this.#projede(proje, (p) => {
        const github = this.#depo(p.no) !== null;
        const uc_sayisi = this.#a.teslimat.durum(p.no).uclar.filter((u) => u.durum !== "kapali").length;
        if (!github && uc_sayisi === 0) return ret(RED.kanal_yok);
        const an = this.#an();
        const id = haberKimligi.deneme(`${an.toString(36)}-${onalti(4)}`, p.no);
        this.#a.tekParca(() => this.#haberYaz(p.no, { id, asama: "deneme", onceki: null, abonelikten_once: false, olaylar: [] }, an));
        return ver({ id, github, uc_sayisi });
      }),
    yeniden_yolla: ({ proje, uc, id }) =>
      this.#projede(proje, (p) =>
        this.#a.teslimat.durum(p.no).uclar.some((u) => u.uc === uc) ? ver({ yollanan: this.#a.teslimat.yenidenYolla(uc, id ?? null) }) : ret(RED.uc_yok),
      ),
    kaldir: ({ proje }) =>
      this.#projede(proje, ({ no }) => {
        const veri = this.#a.tekParca(() => {
          const depo_no = this.#depo(no)?.depo_no ?? null;
          const { n: silinen_haber } = this.#sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM haber WHERE proje = ?", no).one();
          const silinen_uc = this.#a.teslimat.projeSil(no);
          for (const tablo of PROJE_TABLOLARI) this.#sql.exec(`DELETE FROM ${tablo} WHERE proje = ?`, no);
          this.#sql.exec("DELETE FROM proje WHERE no = ?", no);
          return { silinen_haber, silinen_uc, depo_no };
        });
        gunluk("proje_kaldirildi", { proje: no });
        return ver(veri);
      }),
  };

  #projede<T>(ad: string, is: (p: ProjeSatiri) => Yanit<T> | Promise<Yanit<T>>): Yanit<T> | Promise<Yanit<T>> {
    const p = this.#projeAdiyla(ad);
    return p === null ? ret(RED.proje_yok) : is(p);
  }
}

async function kaldirildiysaYok<T>(is: () => Yanit<T> | Promise<Yanit<T>>): Promise<Yanit<T>> {
  try {
    return await is();
  } catch (hata) {
    if (hata instanceof ProjeKaldirildi) return ret(RED.proje_yok);
    throw hata;
  }
}

/** `simdiki`nde olup `onceki`nde olmayan satırlar, yazıldığı gibi. */
function satirEtiketleri(onceki: SunucuAboneligi | null, simdiki: SunucuAboneligi): string[] {
  const yeni = yeniSatirlar(onceki, simdiki);
  const bos = { surum: 1 as const, proje: "", takip: [], konular: [], kurullar: [] };
  const yeniMi = (satir: Partial<SunucuAboneligi>): boolean => [...yeniSatirlar(null, { ...bos, ...satir })].some((k) => yeni.has(k));
  return [
    ...simdiki.takip.filter((s) => yeniMi({ takip: [s] })).map((s) => s.adres ?? s.ad!),
    ...simdiki.konular.filter((k) => yeniMi({ konular: [k] })).map((k) => `konu: ${k}`),
    ...simdiki.kurullar.filter((k) => yeniMi({ kurullar: [k] })).map((k) => `kurul: ${k}`),
  ];
}

/**
 * İkinci aşama: ilk haberin olayı, yalnız metni işlenen (ya da işlenmeyen) düzenlemesiyle. `islendi`de «eskiden» yoktur (arşivdeki artık yeni metindir); `eski`de ilk haberin metni durur. Kaydı ilk habere sığmamış
 * düzenlemenin adresi `diger_adresler`dedir.
 */
function islenmeHaberiKur(k: Kayit, adres: string, hal: IslenmeHali["hal"]): Haber {
  const ilk = JSON.parse(k.json) as Haber;
  const { olay, eslesme, eskiden } = ilk.olaylar[0]!;
  const tutulan = olay.etkilenenler.flatMap((e, i) => (e.iliski === "degisen" && e.adres !== null && duzenlemeAdresi(e.adres) === adres ? [i] : []));
  const yeniSira = new Map(tutulan.map((eskisi, yeni) => [eskisi, yeni]));
  const satirlar = eslesme.satirlar.map((s) => ({ ...s, etkilenen: s.etkilenen.flatMap((i) => yeniSira.get(i) ?? []) }));
  const dayanan = satirlar.filter((s) => s.etkilenen.length > 0 && KESIN_TURLER.has(s.tur));
  return sigdir({
    id: haberKimligi[hal](k.id, adres),
    asama: "islendi",
    onceki: k.id,
    abonelikten_once: ilk.abonelikten_once,
    olaylar: [
      {
        olay: { ...olay, etkilenenler: tutulan.map((i) => olay.etkilenenler[i]!) },
        eslesme: { kesinlik: "kesin", satirlar: dayanan.length > 0 ? dayanan : satirlar },
        eskiden: hal === "islendi" || eskiden.length === 0 ? [] : tutulan.map((i) => eskiden[i]!),
        ...(tutulan.length === 0 && { diger_adresler: [adres] }),
      },
    ],
  });
}
