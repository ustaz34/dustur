// Programa imzalı mesaj ve yeniden deneme (tasarım 2026-12-27 proje aboneliği §8.2). Durumu, içinde yaşadığı Durable Object'in SQLite deposundadır; tablolarını kendisi kurar.
//
// Alarmı kurmaz: `sonraki()` bir sonraki işin zamanını söyler (geçmişte olabilir: kalan iş var), Durable Object alarmı ona kurar ve alarmda `calistir` çağırır. `ekle`, `adresEkle`, `yenidenYolla`
// ve `calistir`den sonra alarm yeniden kurulmalıdır.
//
//   - Sahiplik: yeni adrese önce `takip.sinama` mesajı gider. Program 2xx ve `application/json` ile `{"dogrulama": "<base64(SHA-256("<uç>.<data.deger>"))>"}` dönene kadar o adrese haber gitmez. Uç kimliği
//     mesajda yoktur, kurulumda verilir: gelen gövdeyi yansıtan adres sınamayı geçemez. On denemede geçmezse uç `dogrulanamadi` olur, sınama 30 gün daha günde bir yinelenir; geçince bekleyen haberler
//     kendiliğinden gider.
//   - Başarı: 15 saniye içinde 2xx. Haberin yanıt gövdesi okunmaz. Yönlendirme izlenmez. 410 adresi kapatır.
//   - En az bir kez teslim: deneme, istekten ÖNCE yazılır. Nesne yolda düşerse mesaj aynı `webhook-id` ile yeniden gider; alıcı kimliğe bakıp yineleneni atar. Deneme sayısı düşmeyle sıfırlanmaz.
//   - Hiçbir haber görünmeden beklemez ya da düşmez: `durum` bekleyeni, doğrulama bekleyeni ve teslim edilemeyeni ayrı sayar, ucun sıradaki denemesini yazar (`sonraki_deneme: null`: planlı deneme yok).
//
// Günlüğe yalnız sabit olay adı, uç kimliği ve neden kodu yazılır; adres, gövde ve hata iletisi yazılmaz.

import { istanbulZamani } from "../../../src/gun";
import { GERCEK_SAAT, type Saat } from "../../../src/saat";
import { adresiDenetle } from "./adres";
import { anahtarUret, imzala, kimlikGecerliMi, ozelAnahtar, sinamaYaniti } from "./imza";

/** Bir önceki denemeden sonra beklenen süre (Standard Webhooks'un örnek aralıkları); ilk deneme hemendir. */
export const ARALIKLAR_SN = [0, 5, 300, 1_800, 7_200, 18_000, 36_000, 50_400, 72_000, 86_400] as const;
/** Bir projenin doğrulanmış adreslerine bir İstanbul gününde İLK KEZ yollanan en çok haber. Yeniden denemeler sayılmaz: onları haber başına deneme sayısı sınırlar, ölü bir adres sağlam adresi bekletmez. */
export const GUNLUK_TAVAN = 200;
/**
 * Bir projenin bir İstanbul günündeki en çok sınama İSTEĞİ, yeniden denemeler dahil. Sahipliği bilinmeyen adrese giden bütün istek budur: sayaç projeye bağlıdır, adresi silip yeniden eklemek ya da
 * sorgusunu, alt alanını değiştirmek onu sıfırlamaz. Projenin kendisi silinirse sayı `SILINEN` satırına geçer.
 */
export const SINAMA_TAVANI = 50;
/** `teslimat_gun`da bugün silinen projelerin sınama istekleri. Her projenin tavanına sayılır: projeyi silip yeniden kurmak payı yenilemez. Hiçbir proje numarası bu biçimde değildir. */
const SILINEN = "silinen";
/** Bir projenin en çok kayıtlı adresi. */
export const UC_AZAMI = 10;

const GUN_MS = 24 * 3_600_000;
/** Sınamanın deneme sayısı: aralıklardan sonra 30 gün, günde bir. */
const SINAMA_DENEMESI = ARALIKLAR_SN.length + 30;
/** `adresEkle`nin aynı uca açtığı iki sınama arasındaki en kısa süre ve bir İstanbul gününde aynı uca açılan en çok sınama. */
const SINAMA_ARASI_MS = 60_000;
const SINAMA_GUNLUK = 10;
/** Saklama süreleri. Teslim edilen satır yineleme korumasıdır: süresi, Defter'in yeni abonelik satırı için geriye taradığı 30 günden uzun olmalıdır. */
const TESLIM_SAKLAMA_MS = 90 * GUN_MS;
const TESLIMSIZ_SAKLAMA_MS = 180 * GUN_MS;
/** Bir ekleme sırasında silinen en çok eski satır. */
const TEMIZLIK_PARCASI = 20;

const ZAMAN_ASIMI_MS = 15_000;
/** Zarfıyla birlikte en büyük gövde (bayt). */
const GOVDE_AZAMI = 20 * 1_024;
const SINAMA_OKUMA_AZAMI = 4 * 1_024;
/** Aralığa eklenen rastgele payın üst sınırı: aralığın onda biri. */
const PAY = 0.1;
/** `Retry-After`ın üst sınırı: bozuk bir değer haberi süresiz bekletmesin. */
const RETRY_AFTER_AZAMI_MS = GUN_MS;
const ESKI_ANAHTAR_MS = 30 * GUN_MS;
/** Bir `calistir` çağrısının en çok işi ve aynı anda açık isteği: bütün alıcılar asılı kalsa bile koşu bir dakikada biter. */
const KOSU_AZAMI = 20;
const ESZAMANLI = 5;
/** İç hatadan sonra en az bu kadar beklenir: alarm sıcak döngüye girmesin. */
const IC_HATA_BEKLEME_MS = 60_000;
const IC_HATA = "teslimat_ic_hata";

/** Yollanacak mesaj. `id` `webhook-id` olur (nokta taşıyamaz), `tur` gövdenin `type`ı, `govde` `data`sıdır. */
export type TeslimatHaberi = { id: string; tur: string; govde: unknown };
/** `dogrulanamadi`: ilk on sınama geçmedi, günde bir sürüyor ya da bitti. `kapali`: adres 410 döndü. */
export type UcDurumu = "dogrulanmadi" | "dogrulanamadi" | "acik" | "kapali";
export type UcBilgisi = {
  uc: string;
  url: string;
  durum: UcDurumu;
  /** Doğrulanmış adreste yollanmayı bekleyen haber. */
  bekleyen: number;
  /** Adres doğrulanmadığı için bekleyen haber; doğrulanınca kendiliğinden gider. */
  dogrulama_bekleyen: number;
  teslim_edilemeyen: number;
  /** Bu uca planlı ilk istek (sınama dahil); geçmişteyse sıradadır. null: planlı istek yok. Bekleyen varken null ise adres yeniden eklenmelidir. */
  sonraki_deneme: string | null;
  son_teslim: string | null;
  /** Teslim edilmemiş mesajların en son hatası (sınama dahil). */
  son_neden: string | null;
};
export type TeslimatDurumu = {
  /** Bugün ilk kez yollanan haber; tavan bununla ölçülür. */
  bugun_yollanan: number;
  gunluk_tavan: number;
  /** Doluysa yeni haberler ertesi güne kaldı. */
  tavan_doldu: boolean;
  /** Bugünkü sınama isteği, yeniden denemeler ve bugün silinmiş projelerinki dahil; tavan bununla ölçülür. */
  bugun_sinama: number;
  sinama_tavani: number;
  /** Doluysa sınamalar ertesi güne kaldı, yeni adres eklenmez. */
  sinama_tavani_doldu: boolean;
  /** Son koşu iç hatayla bittiyse sabit kodu; bütün projeleri etkiler. */
  ic_hata: typeof IC_HATA | null;
  uclar: UcBilgisi[];
};
/** `bitis`: eski anahtarın son günü (İstanbul); etkin anahtarda null. */
export type AcikAnahtar = { acik: string; bitis: string | null };
export type TeslimatAyari = {
  sql: SqlStorage;
  /** Kendi sunucularımızın ana makine adları (`adresiDenetle`). */
  yasakHostlar: readonly string[];
  saat?: Saat;
  getir?: (url: string, istek: RequestInit) => Promise<Response>;
  /** [0, 1) */
  rastgele?: () => number;
};

type Is = { sira: number; uc: string; proje: string; url: string; id: string; govde: string; sinama: string | null; deneme: number; son_deneme: number | null };
/** `neden: null` teslim edildi demektir. `bekleMs`: alıcının `Retry-After` ile istediği süre. */
type Sonuc = { neden: string | null; kapandi?: boolean; bekleMs?: number };

// `teslimat_uc.hizmet`: uca en son istek gittiğinde artan sıra numarası; küçük olan daha uzun süredir bekliyor.
// `teslimat_is.sonraki`: bekleyende sıradaki denemenin, bitmişte (`teslim`, `teslim_edilemedi`) silinmenin zamanı.
const TABLOLAR = `
  CREATE TABLE IF NOT EXISTS teslimat_uc (uc TEXT PRIMARY KEY, proje TEXT NOT NULL, url TEXT NOT NULL, durum TEXT NOT NULL, bekle INTEGER NOT NULL DEFAULT 0,
    hizmet INTEGER NOT NULL DEFAULT 0, sinama_an INTEGER NOT NULL, sinama_sayi INTEGER NOT NULL, UNIQUE (proje, url));
  CREATE TABLE IF NOT EXISTS teslimat_is (sira INTEGER PRIMARY KEY AUTOINCREMENT, uc TEXT NOT NULL, id TEXT NOT NULL, govde TEXT NOT NULL, sinama TEXT, durum TEXT NOT NULL,
    deneme INTEGER NOT NULL DEFAULT 0, sonraki INTEGER NOT NULL, son_deneme INTEGER, son_neden TEXT, UNIQUE (uc, id));
  CREATE INDEX IF NOT EXISTS teslimat_is_bekleyen ON teslimat_is (durum, sonraki);
  CREATE TABLE IF NOT EXISTS teslimat_gun (proje TEXT NOT NULL, gun TEXT NOT NULL, haber INTEGER NOT NULL, sinama INTEGER NOT NULL, PRIMARY KEY (proje, gun));
  CREATE TABLE IF NOT EXISTS teslimat_anahtar (no INTEGER PRIMARY KEY AUTOINCREMENT, ozel TEXT NOT NULL, acik TEXT NOT NULL, bitis INTEGER);
  CREATE TABLE IF NOT EXISTS teslimat_hata (no INTEGER PRIMARY KEY CHECK (no = 1), an INTEGER NOT NULL);
`;
/** Gidebilecek iş: doğrulanmış adresin bütün mesajları, doğrulanmamışın yalnız sınaması. Kapalı adresin bekleyen işi olmaz. */
const GIDEBILIR = "i.durum = 'bekliyor' AND (u.durum = 'acik' OR i.sinama IS NOT NULL)";
const GIDEBILEN = `FROM teslimat_is i JOIN teslimat_uc u ON u.uc = i.uc WHERE ${GIDEBILIR}`;

const rastgeleKimlik = () => crypto.randomUUID().replaceAll("-", "");
const gun = (ms: number) => istanbulZamani(ms).slice(0, 10);
const ertesiGun = (ms: number) => Date.parse(`${gun(ms)}T00:00:00+03:00`) + GUN_MS;
const gunluk = (olay: string, ek: object = {}) => console.log(JSON.stringify({ olay, ...ek }));

function retryAfterMs(deger: string | null, simdi: number): number | undefined {
  if (deger === null) return undefined;
  const ms = /^\d+$/.test(deger) ? Number(deger) * 1_000 : Date.parse(deger) - simdi;
  return ms > 0 ? Math.min(ms, RETRY_AFTER_AZAMI_MS) : undefined;
}

/** Sınama yanıtındaki `dogrulama` değeri; yanıt JSON değilse, bozuksa ya da `SINAMA_OKUMA_AZAMI` baytı aşıyorsa undefined. Sınırdan sonrası okunmaz. */
async function dogrulamaOku(yanit: Response): Promise<unknown> {
  if (yanit.body === null || !/^application\/json *(;|$)/i.test(yanit.headers.get("content-type") ?? "")) return undefined;
  const okuyucu = (yanit.body as ReadableStream<Uint8Array>).getReader();
  const cozucu = new TextDecoder();
  let metin = "";
  for (let boy = 0; ; ) {
    const { done, value } = await okuyucu.read();
    if (done) break;
    boy += value.length;
    if (boy > SINAMA_OKUMA_AZAMI) {
      okuyucu.cancel().catch(() => {});
      return undefined;
    }
    metin += cozucu.decode(value, { stream: true });
  }
  try {
    return (JSON.parse(metin) as { dogrulama?: unknown } | null)?.dogrulama;
  } catch {
    return undefined;
  }
}

export class Teslimat {
  readonly #sql: SqlStorage;
  readonly #yasakHostlar: readonly string[];
  readonly #saat: Saat;
  readonly #getir: (url: string, istek: RequestInit) => Promise<Response>;
  readonly #rastgele: () => number;
  #kosan: Promise<void> | undefined;
  #ilkAnahtar: Promise<void> | undefined;
  /** İç hatadan sonra alarmın kurulabileceği en erken an; 0: süren iç hata yok. Depoda da durur (`teslimat_hata`): yeniden kurulan nesne sıcak döngüye girmez, hatayı unutmaz. */
  #enErken = 0;

  constructor(a: TeslimatAyari) {
    this.#sql = a.sql;
    this.#yasakHostlar = a.yasakHostlar;
    this.#saat = a.saat ?? GERCEK_SAAT;
    this.#getir = a.getir ?? ((url, istek) => fetch(url, istek));
    this.#rastgele = a.rastgele ?? Math.random;
    this.#sql.exec(TABLOLAR);
    const hata = this.#sql.exec<{ an: number }>("SELECT an FROM teslimat_hata").toArray()[0];
    if (hata !== undefined) this.#enErken = hata.an + IC_HATA_BEKLEME_MS;
  }

  // --- adresler ---------------------------------------------------------------------------

  /**
   * Adresi ekler ve sınama mesajını sıraya koyar. Doğrulanmış adres olduğu gibi kalır; öbürleri aynı uç kimliğiyle yeniden sınanır (sınırlı sıklıkta). Doğrulama bekleyen haberler geçince kendiliğinden
   * gider; 410'la kapanışta kalanlar için doğrulamadan sonra `yenidenYolla` gerekir. `uc` programa açık anahtarla birlikte verilir: imzayı ve sınama yanıtını onunla hesaplar.
   */
  adresEkle(proje: string, url: string): { tamam: true; uc: string; durum: UcDurumu } | { tamam: false; neden: string } {
    const y = adresiDenetle(url, this.#yasakHostlar);
    if (!y.tamam) return y;
    const an = this.#saat.simdi();
    const eski = this.#sql
      .exec<{ uc: string; durum: UcDurumu; sinama_an: number; sinama_sayi: number }>("SELECT uc, durum, sinama_an, sinama_sayi FROM teslimat_uc WHERE proje = ? AND url = ?", proje, y.url)
      .toArray()[0];
    if (eski?.durum === "acik") return { tamam: true, uc: eski.uc, durum: eski.durum };
    if (eski === undefined && this.#sql.exec("SELECT uc FROM teslimat_uc WHERE proje = ?", proje).toArray().length >= UC_AZAMI)
      return { tamam: false, neden: `bir projede en çok ${UC_AZAMI} adres olur; önce kullanılmayan birini silin` };
    if (eski && an - eski.sinama_an < SINAMA_ARASI_MS) return { tamam: false, neden: "bu adrese az önce sınama açıldı; en az bir dakika sonra yeniden deneyin" };
    const bugunku = eski && gun(eski.sinama_an) === gun(an) ? eski.sinama_sayi : 0;
    if (bugunku >= SINAMA_GUNLUK) return { tamam: false, neden: `bu adres bugün ${SINAMA_GUNLUK} kez sınandı; yarın yeniden deneyin` };
    const { sinama, silinen } = this.#bugun(proje, an);
    if (sinama >= SINAMA_TAVANI)
      return { tamam: false, neden: silinen > 0 ? "bugünün sınama payı doldu (silinen projelerin istekleri de sayılır); yeni adres yarın eklenir" : `bu projenin bugünkü ${SINAMA_TAVANI} sınama isteği doldu; yarın yeniden deneyin` };
    const uc = eski?.uc ?? `uc_${rastgeleKimlik()}`;
    this.#sql.exec(
      `INSERT INTO teslimat_uc (uc, proje, url, durum, sinama_an, sinama_sayi) VALUES (?, ?, ?, 'dogrulanmadi', ?, ?)
        ON CONFLICT (uc) DO UPDATE SET durum = 'dogrulanmadi', bekle = 0, sinama_an = excluded.sinama_an, sinama_sayi = excluded.sinama_sayi`,
      uc,
      proje,
      y.url,
      an,
      bugunku + 1,
    );
    this.#sql.exec("DELETE FROM teslimat_is WHERE uc = ? AND sinama IS NOT NULL", uc);
    const deger = rastgeleKimlik();
    this.#yaz(uc, { id: `sinama:${rastgeleKimlik()}`, tur: "takip.sinama", govde: { deger } }, deger);
    return { tamam: true, uc, durum: "dogrulanmadi" };
  }

  /** Adresi ve bütün mesajlarını siler; onunla birlikte düşen, teslim edilmemiş haber sayısını döner. null: projenin böyle bir adresi yok. Aynı adres yeniden eklenirse uç kimliği değişir. */
  adresSil(proje: string, uc: string): number | null {
    if (this.#sql.exec("DELETE FROM teslimat_uc WHERE uc = ? AND proje = ? RETURNING uc", uc, proje).toArray().length === 0) return null;
    const { n } = this.#sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM teslimat_is WHERE uc = ? AND sinama IS NULL AND durum != 'teslim'", uc).one();
    this.#sql.exec("DELETE FROM teslimat_is WHERE uc = ?", uc);
    return n;
  }

  /**
   * Projenin bütün adreslerini, mesajlarını ve günlük sayacını siler; silinen adres sayısını döner. Bugünün sınama sayısı `SILINEN` satırına geçer. Yolda olan isteğin sonucu yazılmaz. Çağıran tek parçada
   * çalıştırır.
   */
  projeSil(proje: string): number {
    this.#sql.exec(
      `INSERT INTO teslimat_gun (proje, gun, haber, sinama) SELECT ?, gun, 0, sinama FROM teslimat_gun WHERE proje = ? AND gun = ? AND sinama > 0
        ON CONFLICT (proje, gun) DO UPDATE SET sinama = sinama + excluded.sinama`,
      SILINEN,
      proje,
      gun(this.#saat.simdi()),
    );
    this.#sql.exec("DELETE FROM teslimat_is WHERE uc IN (SELECT uc FROM teslimat_uc WHERE proje = ?)", proje);
    this.#sql.exec("DELETE FROM teslimat_gun WHERE proje = ?", proje);
    return this.#sql.exec("DELETE FROM teslimat_uc WHERE proje = ? RETURNING uc", proje).toArray().length;
  }

  // --- mesajlar ---------------------------------------------------------------------------

  /** Haberi sıraya koyar; aynı uçta aynı kimlik ikinci kez eklenmez. `enErken`: haber bu andan önce yollanmaz. Bilinmeyen uç ve imzalanamayan kimlik çağıranın hatasıdır, fırlatılır. */
  ekle(uc: string, haber: TeslimatHaberi, enErken = 0): void {
    if (!kimlikGecerliMi(haber.id)) throw new TypeError("teslimat: haber kimliği geçersiz");
    this.#yaz(uc, haber, null, enErken);
  }

  #yaz(uc: string, haber: TeslimatHaberi, sinama: string | null, enErken = 0): void {
    const u = this.#sql.exec<{ durum: UcDurumu }>("SELECT durum FROM teslimat_uc WHERE uc = ?", uc).toArray()[0];
    if (u === undefined) throw new Error("teslimat: bilinmeyen uç");
    const an = this.#saat.simdi();
    const govde = JSON.stringify({ type: haber.tur, timestamp: new Date(an).toISOString(), data: haber.govde });
    const neden = new TextEncoder().encode(govde).length > GOVDE_AZAMI ? "cok_buyuk" : u.durum === "kapali" ? "adres_kapandi" : null;
    this.#sql.exec(
      "INSERT INTO teslimat_is (uc, id, govde, sinama, durum, sonraki, son_neden) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (uc, id) DO NOTHING",
      uc,
      haber.id,
      govde,
      sinama,
      neden === null ? "bekliyor" : "teslim_edilemedi",
      neden === null ? Math.max(an, enErken) : an + TESLIMSIZ_SAKLAMA_MS,
      neden,
    );
    this.#temizle(an);
  }

  /** Süresi dolan satırları küçük parça hâlinde siler. 180 gündür sırası geldiği hâlde gitmemiş bekleyen, sınaması bitmiş adresindir. */
  #temizle(an: number): void {
    this.#sql.exec(
      `DELETE FROM teslimat_is WHERE sira IN (SELECT sira FROM teslimat_is
        WHERE (durum IN ('teslim', 'teslim_edilemedi') AND sonraki <= ?) OR (durum = 'bekliyor' AND sonraki <= ?) LIMIT ?)`,
      an,
      an - TESLIMSIZ_SAKLAMA_MS,
      TEMIZLIK_PARCASI,
    );
  }

  /**
   * Teslim edilemeyen haberleri aynı `webhook-id` ve aynı gövdeyle baştan dener, ucun `Retry-After` beklemesini sıfırlar; sıraya giren sayısını döner. Kapalı adreste 0'dır: önce `adresEkle` ile yeniden
   * doğrulanır.
   */
  yenidenYolla(uc: string, id: string | null = null): number {
    this.#sql.exec("UPDATE teslimat_uc SET bekle = 0 WHERE uc = ?", uc);
    return this.#sql
      .exec(
        `UPDATE teslimat_is SET durum = 'bekliyor', deneme = 0, sonraki = ? WHERE uc = ? AND id = COALESCE(?, id) AND sinama IS NULL AND durum = 'teslim_edilemedi' AND son_neden IS NOT 'cok_buyuk'
          AND EXISTS (SELECT 1 FROM teslimat_uc u WHERE u.uc = teslimat_is.uc AND u.durum != 'kapali') RETURNING sira`,
        this.#saat.simdi(),
        uc,
        id,
      )
      .toArray().length;
  }

  durum(proje: string): TeslimatDurumu {
    const { haber, sinama } = this.#bugun(proje, this.#saat.simdi());
    const uclar = this.#sql
      .exec<Omit<UcBilgisi, "sonraki_deneme" | "son_teslim"> & { sonraki_deneme: number | null; son_teslim: number | null }>(
        `SELECT u.uc, u.url, u.durum,
            COUNT(CASE WHEN i.sinama IS NULL AND i.durum = 'bekliyor' AND u.durum = 'acik' THEN 1 END) AS bekleyen,
            COUNT(CASE WHEN i.sinama IS NULL AND i.durum = 'bekliyor' AND u.durum != 'acik' THEN 1 END) AS dogrulama_bekleyen,
            COUNT(CASE WHEN i.sinama IS NULL AND i.durum = 'teslim_edilemedi' THEN 1 END) AS teslim_edilemeyen,
            MIN(CASE WHEN ${GIDEBILIR} THEN MAX(i.sonraki, u.bekle) END) AS sonraki_deneme,
            MAX(CASE WHEN i.sinama IS NULL AND i.durum = 'teslim' THEN i.son_deneme END) AS son_teslim,
            (SELECT n.son_neden FROM teslimat_is n WHERE n.uc = u.uc AND n.son_neden IS NOT NULL ORDER BY n.son_deneme DESC, n.sira DESC LIMIT 1) AS son_neden
          FROM teslimat_uc u LEFT JOIN teslimat_is i ON i.uc = u.uc WHERE u.proje = ? GROUP BY u.uc ORDER BY u.rowid`,
        proje,
      )
      .toArray();
    const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
    return {
      bugun_yollanan: haber,
      gunluk_tavan: GUNLUK_TAVAN,
      tavan_doldu: haber >= GUNLUK_TAVAN,
      bugun_sinama: sinama,
      sinama_tavani: SINAMA_TAVANI,
      sinama_tavani_doldu: sinama >= SINAMA_TAVANI,
      ic_hata: this.#enErken > 0 ? IC_HATA : null,
      uclar: uclar.map((u) => ({ ...u, sonraki_deneme: iso(u.sonraki_deneme && Math.max(u.sonraki_deneme, this.#enErken)), son_teslim: iso(u.son_teslim) })),
    };
  }

  // --- koşu -------------------------------------------------------------------------------

  /** Bir sonraki işin zamanı; iş yoksa null. Süren iç hatada iş kalmasa ya da ileri tarihte olsa da bir koşu istenir: başarılı koşu hatayı kaldırır. */
  sonraki(): Date | null {
    if (this.#enErken > 0) return new Date(this.#enErken);
    const { an } = this.#sql.exec<{ an: number | null }>(`SELECT MIN(MAX(i.sonraki, u.bekle)) AS an ${GIDEBILEN}`).one();
    return an === null ? null : new Date(an);
  }

  /** Zamanı gelen mesajları yollar. Fırlatmaz: iç hata günlüğe yazılır, iş yerinde kalır. Koşu sürerken gelen ikinci çağrı aynı koşuyu bekler. */
  calistir(an: Date): Promise<void> {
    this.#kosan ??= this.#kos(an.getTime())
      .then(
        () => this.#hataYaz(null),
        () => {
          gunluk(IC_HATA);
          this.#hataYaz(this.#simdi(an.getTime()));
        },
      )
      .finally(() => {
        this.#kosan = undefined;
      });
    return this.#kosan;
  }

  /** Süren iç hatayı yazar (`an`) ya da kaldırır (null). Depo da yazılamıyorsa bellekteki yeter: fırlatmaz. */
  #hataYaz(an: number | null): void {
    if (an === null && this.#enErken === 0) return;
    this.#enErken = an === null ? 0 : an + IC_HATA_BEKLEME_MS;
    try {
      if (an === null) this.#sql.exec("DELETE FROM teslimat_hata");
      else this.#sql.exec("INSERT OR REPLACE INTO teslimat_hata (no, an) VALUES (1, ?)", an);
    } catch {
      // bellekteki kayıt sürer
    }
  }

  /** Alarm saatinden geri kalan saat aynı işi yeniden seçtirmesin diye ikisinin büyüğü. */
  #simdi(an: number): number {
    return Math.max(an, this.#saat.simdi());
  }

  async #kos(an: number): Promise<void> {
    for (let kalan = KOSU_AZAMI; kalan > 0; ) {
      // Uçlar dönüşümlü seçilir, en uzun süredir istek gitmeyen önce: bir ucun birikmiş işi öbür ucun haberini sıranın sonuna atmaz.
      const isler = this.#sql
        .exec<Is>(
          `SELECT i.sira, i.uc, u.proje, u.url, i.id, i.govde, i.sinama, i.deneme, i.son_deneme ${GIDEBILEN} AND MAX(i.sonraki, u.bekle) <= ?
            ORDER BY ROW_NUMBER() OVER (PARTITION BY i.uc ORDER BY i.sonraki, i.sira), u.hizmet, i.sonraki, i.sira LIMIT ?`,
          this.#simdi(an),
          Math.min(kalan, ESZAMANLI),
        )
        .toArray();
      if (isler.length === 0) return;
      kalan -= isler.length;
      const anahtarlar = await Promise.all((await this.#gecerliAnahtarlar(this.#simdi(an))).map((a) => ozelAnahtar(a.ozel)));
      await Promise.all(
        isler
          .filter((i) => this.#basla(i, this.#simdi(an)))
          .map(async (i) => {
            const sonuc = await this.#yolla(i, anahtarlar, an);
            if (sonuc !== null) this.#bitir(i, sonuc, this.#simdi(an));
          }),
      );
    }
  }

  /** Denemeyi istekten önce yazar. `false`: bu iş şimdi yollanmaz. Anahtar beklenirken silinmiş ya da kapanmış iş de yollanmaz. */
  #basla(i: Is, an: number): boolean {
    if (!this.#gidebilirMi(i)) return false;
    if (this.#hakBitti(i)) {
      // Son deneme yolda kesilmiş: sonucu bilinmiyor.
      this.#birak(i, "yarim_kaldi", an);
      return false;
    }
    // Haberin ilk denemesi, sınamanın her denemesi sayılır.
    const sinama = i.sinama !== null;
    if (sinama || i.son_deneme === null) {
      const bugun = this.#bugun(i.proje, an);
      if (sinama ? bugun.sinama >= SINAMA_TAVANI : bugun.haber >= GUNLUK_TAVAN) {
        const yarin = ertesiGun(an);
        this.#sql.exec(
          `UPDATE teslimat_is SET sonraki = ? WHERE durum = 'bekliyor' AND sonraki < ? AND ${sinama ? "sinama IS NOT NULL" : "sinama IS NULL AND son_deneme IS NULL"}
            AND uc IN (SELECT uc FROM teslimat_uc WHERE proje = ?)`,
          yarin,
          yarin,
          i.proje,
        );
        return false;
      }
      this.#sql.exec("DELETE FROM teslimat_gun WHERE gun < ?", gun(an));
      this.#sql.exec(
        "INSERT INTO teslimat_gun (proje, gun, haber, sinama) VALUES (?, ?, ?, ?) ON CONFLICT (proje, gun) DO UPDATE SET haber = haber + excluded.haber, sinama = sinama + excluded.sinama",
        i.proje,
        gun(an),
        sinama ? 0 : 1,
        sinama ? 1 : 0,
      );
    }
    this.#sql.exec("UPDATE teslimat_uc SET hizmet = (SELECT MAX(hizmet) + 1 FROM teslimat_uc) WHERE uc = ?", i.uc);
    i.deneme += 1;
    this.#sql.exec("UPDATE teslimat_is SET deneme = ?, son_deneme = ?, sonraki = ? WHERE sira = ?", i.deneme, an, this.#sonrakiDeneme(i, an), i.sira);
    return true;
  }

  /** İş hâlâ yerinde mi: seçildikten sonra silinmiş ya da adresi kapanmış olabilir. */
  #gidebilirMi(i: Is): boolean {
    return this.#sql.exec(`SELECT i.sira ${GIDEBILEN} AND i.sira = ?`, i.sira).toArray().length > 0;
  }

  #hakBitti(i: Is): boolean {
    return i.deneme >= (i.sinama === null ? ARALIKLAR_SN.length : SINAMA_DENEMESI);
  }

  /** Yapılan son denemeden sonraki denemenin zamanı; sınama aralıklar bitince günde birdir. Hak bittiyse: yolda kesilen kaydın kapatılacağı an. */
  #sonrakiDeneme(i: Is, an: number): number {
    const sn = this.#hakBitti(i) ? 60 : (ARALIKLAR_SN[i.deneme] ?? 86_400);
    return an + Math.round(sn * 1_000 * (1 + PAY * this.#rastgele()));
  }

  /** null: imzalanırken silindi, istek çıkmadı. */
  async #yolla(i: Is, anahtarlar: readonly CryptoKey[], an: number): Promise<Sonuc | null> {
    const zaman = Math.floor(this.#simdi(an) / 1_000);
    const imzalar = await Promise.all(anahtarlar.map((a) => imzala(a, { uc: i.uc, id: i.id, zaman, govde: i.govde })));
    if (!this.#gidebilirMi(i)) return null;
    const headers = { "content-type": "application/json", "user-agent": "loop-hukuk-altyapi", "webhook-id": i.id, "webhook-timestamp": String(zaman), "webhook-signature": imzalar.join(" ") };
    const istek = new AbortController();
    const bitti = new AbortController();
    const sor = async (): Promise<Sonuc> => {
      const yanit = await this.#getir(i.url, { method: "POST", redirect: "manual", signal: istek.signal, headers, body: i.govde });
      try {
        const kod = yanit.status;
        if (!yanit.ok) return { neden: kod >= 300 && kod < 400 ? "yonlendirme" : `http_${kod}`, kapandi: kod === 410, bekleMs: retryAfterMs(yanit.headers.get("retry-after"), this.#simdi(an)) };
        return { neden: i.sinama === null || (await dogrulamaOku(yanit)) === (await sinamaYaniti(i.uc, i.sinama)) ? null : "sinama_donmedi" };
      } finally {
        yanit.body?.cancel().catch(() => {});
      }
    };
    try {
      return await Promise.race([sor(), this.#saat.bekle(ZAMAN_ASIMI_MS, bitti.signal).then(() => ({ neden: "zaman_asimi" }))]);
    } catch {
      return { neden: "baglanti" };
    } finally {
      istek.abort();
      bitti.abort();
    }
  }

  /** Sonucu yazar. Yanıt beklenirken silinen işin (silinen adres, yenisi açılmış sınama) sonucu, kapanan adreste kalmış işin başarısız sonucu atılır; kapanan adres açılmaz. */
  #bitir(i: Is, s: Sonuc, an: number): void {
    const satir = this.#sql.exec<{ durum: string }>("SELECT durum FROM teslimat_is WHERE sira = ?", i.sira).toArray()[0];
    if (satir === undefined || (s.neden !== null && satir.durum !== "bekliyor")) return;
    if (s.neden === null) {
      // Gövde artık gerekmez; satır, aynı haberin yeniden eklenmesini önlemek için kalır.
      this.#sql.exec("UPDATE teslimat_is SET durum = 'teslim', govde = '', son_neden = NULL, sonraki = ? WHERE sira = ?", an + TESLIM_SAKLAMA_MS, i.sira);
      if (i.sinama !== null) this.#sql.exec("UPDATE teslimat_uc SET durum = 'acik' WHERE uc = ? AND durum != 'kapali'", i.uc);
    } else if (s.kapandi) {
      this.#sql.exec("UPDATE teslimat_uc SET durum = 'kapali' WHERE uc = ?", i.uc);
      this.#sql.exec("UPDATE teslimat_is SET durum = 'teslim_edilemedi', son_neden = 'adres_kapandi', sonraki = ? WHERE uc = ? AND durum = 'bekliyor'", an + TESLIMSIZ_SAKLAMA_MS, i.uc);
      gunluk("adres_kapandi", { uc: i.uc });
    } else {
      if (s.bekleMs !== undefined) this.#sql.exec("UPDATE teslimat_uc SET bekle = MAX(bekle, ?) WHERE uc = ?", an + s.bekleMs, i.uc);
      if (i.sinama !== null && i.deneme >= ARALIKLAR_SN.length) this.#sql.exec("UPDATE teslimat_uc SET durum = 'dogrulanamadi' WHERE uc = ? AND durum = 'dogrulanmadi'", i.uc);
      if (this.#hakBitti(i)) this.#birak(i, s.neden, an);
      else this.#sql.exec("UPDATE teslimat_is SET sonraki = ?, son_neden = ? WHERE sira = ? AND durum = 'bekliyor'", this.#sonrakiDeneme(i, an), s.neden, i.sira);
    }
  }

  #birak(i: Is, neden: string, an: number): void {
    const vardi =
      this.#sql
        .exec("UPDATE teslimat_is SET durum = 'teslim_edilemedi', son_neden = ?, sonraki = ? WHERE sira = ? AND durum = 'bekliyor' RETURNING sira", neden, an + TESLIMSIZ_SAKLAMA_MS, i.sira)
        .toArray().length > 0;
    if (vardi) gunluk("teslim_edilemedi", { uc: i.uc, neden });
  }

  /** `sinama`ya bugün silinen projelerinki (`silinen`) de girer. */
  #bugun(proje: string, an: number): { haber: number; sinama: number; silinen: number } {
    return this.#sql
      .exec<{ haber: number; sinama: number; silinen: number }>(
        "SELECT COALESCE(SUM(haber), 0) AS haber, COALESCE(SUM(sinama), 0) AS sinama, COALESCE(SUM(CASE WHEN proje = ?3 THEN sinama END), 0) AS silinen FROM teslimat_gun WHERE gun = ?1 AND proje IN (?2, ?3)",
        gun(an),
        proje,
        SILINEN,
      )
      .one();
  }

  // --- anahtarlar -------------------------------------------------------------------------

  /** İmzalayan açık anahtarlar (`whpk_`), en yenisi önce; eskisi varsa bitiş günüyle. İlk çağrıda çift üretilir. */
  async anahtarlar(): Promise<AcikAnahtar[]> {
    return (await this.#gecerliAnahtarlar(this.#saat.simdi())).map((a) => ({ acik: a.acik, bitis: a.bitis === null ? null : gun(a.bitis) }));
  }

  /** Yeni çift üretir; eskisi 30 gün daha birlikte imzalar, sonra silinir. Günde en çok bir kez: her geçerli anahtar imza başlığını uzatır. */
  async anahtarYenile(): Promise<{ tamam: true } | { tamam: false; neden: string }> {
    const cift = await anahtarUret();
    // Denetim ile yazma arasında bekleme yok: eşzamanlı iki çağrıdan biri yeniler. Son yenilemenin anı, o gün bitişi yazılan anahtardan okunur.
    const an = this.#saat.simdi();
    const { bitis } = this.#sql.exec<{ bitis: number | null }>("SELECT MAX(bitis) AS bitis FROM teslimat_anahtar").one();
    if (bitis !== null && gun(bitis - ESKI_ANAHTAR_MS) === gun(an)) return { tamam: false, neden: "anahtar bugün yenilendi; günde en çok bir kez yenilenir" };
    this.#sql.exec("UPDATE teslimat_anahtar SET bitis = ? WHERE bitis IS NULL", an + ESKI_ANAHTAR_MS);
    this.#sql.exec("INSERT INTO teslimat_anahtar (ozel, acik) VALUES (?, ?)", cift.ozel, cift.acik);
    return { tamam: true };
  }

  async #gecerliAnahtarlar(an: number): Promise<{ ozel: string; acik: string; bitis: number | null }[]> {
    const oku = () => this.#sql.exec<{ ozel: string; acik: string; bitis: number | null }>("SELECT ozel, acik, bitis FROM teslimat_anahtar ORDER BY no DESC").toArray();
    this.#sql.exec("DELETE FROM teslimat_anahtar WHERE bitis <= ?", an);
    const var_ = oku();
    if (var_.length > 0) return var_;
    // Eşzamanlı ilk çağrılar tek çift üretir.
    this.#ilkAnahtar ??= this.anahtarYenile()
      .then(() => {})
      .finally(() => {
        this.#ilkAnahtar = undefined;
      });
    await this.#ilkAnahtar;
    return oku();
  }
}
