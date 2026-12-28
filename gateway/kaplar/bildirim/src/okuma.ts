// Resmî Gazete okuması ve olay defteri (tasarım 2026-12-27 proje aboneliği §6.1–§6.3). Durumu, içinde yaşadığı Durable Object'in SQLite deposundadır; tablolarını kendisi kurar.
//
// Günde dört kez `oku` çağrılır. Kaynağa kendisi gitmez: her şeyi kapının dar girişinden (`KapiYuzu`) ister.
//
//   - Gün: bir gün ancak SONRAKİ bir günde fihristi (mükerrerlerininki de) eksiksiz okununca kapanır. Kapanmayan geçmiş gün `acik_gunler`de durur. Bugün orada yalnız son denemesi yanıtsız kaldıysa görünür.
//     Boş defter dünden başlar; geriye dönük tarama yoktur.
//   - 404: o gün içinde «henüz çıkmadı»dır. Sonraki günlerde hâlâ yoksa iki yanındaki okunmuş günlerin sayı numarasına bakılır: ardışıksa o gün yayım yoktur, gün kapanır. Ardışık değilse ya da numaralardan biri
//     okunamadıysa gün açık kalır; ilk hafta günde bir, sonra haftada bir yeniden sorulur. Defterin ilk günü 404 ise önceki numara bilinmez, gün açık kalır. Numara fihristten, orada yoksa asıl sayının
//     okunan bir metninin başındaki künyeden alınır (`kunyeSayisi`): o gün hiçbir metni okunmayan komşu günün numarası da bilinmez.
//     404 sitenin yanıtıdır, `son_okuma`yı ilerletir; ama son gelen fihristin üzerinden 96 saat geçtiyse ilerletmez: site adresini değiştirmiş olabilir, 36 saat kuralı uyarmalıdır.
//   - Eksik fihrist (`okunamayan_satir`): gelen kalemler işlenir, gün kapanmaz; sonraki günlerde en çok üç gün, günde bir yeniden okunur, sonra açık kalır.
//   - Yanıtsız kalan geçmiş gün de seyrekleşir: ilk hafta günde bir, sonra haftada bir sorulur; ama yalnız aynı okumada başka bir fihrist geldiyse. Site bütünüyle susmuşsa kusur o günün değildir.
//     Dün hep önce sorulur, yanıt gelene kadar her okumada.
//   - Bir sayının kalemleri, fihristi o okumada gelmediyse istenmez: adresleri kaymış olabilir. Sonraki bir günde eksiksiz okunmuş sayı bunun dışındadır.
//     Kendi fihristi hiç gelmemiş mükerrer sonraki günlerde de değişebilir: kalemi yalnız o okumada gelen asıl sayfadaki adresinden istenir. Böyle bir kalem beklerken asıl sayfa her okumada yeniden sorulur.
//     Kalem orada yoksa ya da başlığı iki yerde geçiyorsa adresi bilinmez: istenmez, sitenin yanıt verdiği her gün başarısız deneme sayılır. Kendi fihristi gelirse yeri yeniden belli olur.
//     Böyle günler üst üste birikirse (ölçüldü: beş gün, asıl sayı 20 kalem) yeniden sorulan asıl sayfalar geçmiş günlerin payını tüketir: eski metinler gecikir, haber kaybolmaz.
//   - İstek payı: okuma başına 15. Geçmiş günler, bugünün işi bitmeden en çok 10'unu alır.
//   - Kalem: `bekliyor`, `okundu`, `okunamadi`. Metin alınamazsa HEMEN metinsiz olay yazılır ve kalem bekler; metin gelince aynı kimlikle yeni satır yazılır. Başarısız denemenin olduğu üç günün ardından
//     `okunamadi` olur. Günlük tavan deneme sayılmaz; hiç denenemeyen kalem ertesi güne sarkarsa ya da site engel gösterirse o da metinsiz olay olur.
//   - Site engel gösterirse, bağlantıyı keserse ya da hız sınırı dolarsa o okumada başka istek yapılmaz. Dönmeyen kapı çağrısı süresi dolunca yanıtsız sayılır, okuma sürer.
//
// KİMLİK `rg:<gün>/<mükerrer|0>/<sıra>`dır ve bir kez verilince değişmez. Fihristin sıraları sonradan kayabilir; bu yüzden kalem sırasıyla VE başlığıyla tanınır:
//   - Başlığı bilinen kalem yer değiştirmişse aynı kalemdir, kimliği eskisi kalır. Aynı başlıklı kalemler (küme), sayıları değişmediyse fihrist sırasıyla eşlenir.
//   - KUŞKUDA YENİDEN OKUNUR: kümenin sayısı değiştiyse, ya da fihrist değişmişken şimdiki ya da önceki hâli eksikse, hangi belgenin okunduğu anlaşılamaz. Okunmuş kalem fihristten ayrılır (`fihrist_sirasi`
//     boşalır), belgeler yeniden okunur; metni ayrılmış bir kaleminkiyle birebir aynı çıkan (`ozet`) odur, ikinci kez haber olmaz. Başlığı düzeltilen kalem de böyle tanınır.
//     Eksik fihristte başlığı tek olan kalem de yeniden okunur: satırı okunamaz olmuş, yerine aynı başlıklı başkası gelmiş olabilir. Bedeli yalnız istektir.
//   - Böyle bir belge alınamazsa metinsiz olayı, kesin okunamadı olana dek ertelenir (`kuskulu`): çoğu zaten haber olmuştur.
//     Alınamadan fihrist bir kez daha değişirse haberi yine çıkar: haber olmuş kaleme fazladan bir «metni okunamadı» yazılabilir, kayıp olmaz.
//   - Fihristten kalkan bekleyen kalem okunamadı sayılır; aynı başlıkla dönerse aynı kimlikle yeniden açılır.
//   - Görülemeyen tek durum: iki okuma arasında bir kalemin kalkıp yerine aynı başlıklı başkasının gelmesi. Sayı değişmez.
//   - Yeni kalemin sırası başka bir kaleme verilmişse kimliğine 1000 eklenmiş (o da doluysa 2000 …) sıra yazılır: `rg:2026-12-10/0/1003`, fihristte üçüncü sıraya sonradan giren kalemdir. Olayın `rg.sira`sı
//     da budur; doğru belgeye `resmi_link` götürür.
//
// ÇÖKME: bir kapı yanıtının bütün yazımları arada `await` olmadan yapılır; Durable Object bunları birlikte kaydeder. Yarıda kalan okumadan sonra kalem ya hiç işlenmemiştir ya da olayıyla birlikte işlenmiştir.
//
// Günlüğe yalnız sabit olay adı, kimlik, gün ve sayı yazılır; başlık, metin ve kapının sebep kodu yazılmaz.

import { kalemTuru, metniOkunur, type KalemTuru } from "../../../src/gazete/baslik";
import { BULUNAMADI, GUNLUK_TAVAN_DOLDU, type Fihrist, type KalemMetni, type KapiYaniti, type KapiYuzu } from "../../../src/gazete/kapi-yuzu";
import { olayKur } from "../../../src/gazete/olay";
import type { GazeteKalemi, Olay, OlayTuru } from "../../../src/gazete/tipler";
import { gunFarki, istanbulZamani } from "../../../src/gun";
import { trKucuk } from "../../../src/turkce";
import type { IslenmeHali, OkumaDurumu, OkumaSonucu, SiraliOlay } from "./yuz";

/** Bir okumanın en çok isteği. */
export const ISTEK_AZAMI = 15;
/** Bunun bugünün fihristi ve kalemleri için ayrılan bölümü. */
export const BUGUNE_AYRILAN = 5;
/** Metni alınamayan kalemin ve eksik gelen fihristin yeniden denendiği gün sayısı. */
export const DENEME_GUNU = 3;
/** Değişiklik bu kadar günde metne işlenmezse `eski` yazılır, yoklama haftada bire iner; `ISLENME_SON`da biter. */
export const ISLENME_GUNU = 30;
export const ISLENME_SON = 180;

const HAFTA = 7;
/** Son gelen fihristten sonra 404'ün başarılı okuma sayıldığı süre. */
const YAYIMSIZ_AZAMI_MS = 96 * 3_600_000;
/** Kapı çağrısının süre sınırı: kaynağa giden istek ve yalnız arşive bakan yoklama. */
const CAGRI_AZAMI_MS = 120_000;
const YOKLAMA_AZAMI_MS = 20_000;
/** Olayların ve defter satırlarının saklandığı gün: iki yıl. */
const SAKLAMA_GUNU = 731;
const SAYFA = 200;
/** Bir `islenmeYokla` çağrısının en çok sorusu; kalan, günün sonraki çağrısına kalır. */
const YOKLAMA_AZAMI = 50;
/** Sırası kapılmış yeni kalemin kimliğine eklenen adım. */
const SIRA_ADIMI = 1_000;
/** Kapının devresini açan sebepler (`bekci.ts` `devreSuresiSn`): dolaşılmaz, okuma durur. `YOGUN` olanlar saatler içinde geçer: sırası gelmeyen kalemler sonraki okumayı bekler. */
const ENGEL: ReadonlySet<string> = new Set(["insan_dogrulamasi", "http_403", "http_418", "http_428"]);
const YOGUN: ReadonlySet<string> = new Set(["hiz_siniri", "baglanti_kesildi"]);
const KAPI_HATASI = "kapi_hatasi";

const KANUN_ADRESI = /^tr:\/\/kanun\/([^/]+)$/;
/** Resmî Gazete'nin sayı numarası: `33105` ya da `33.105`. */
const SAYI_KALIBI = /^\s*(\d{1,3}\.\d{3}|\d{1,6})\s*$/;

// `okuma_durum.son_fihrist`: bir fihristin geldiği son an; `son_okuma` 404 ile de ilerler.
// `okuma_fihrist`: `mukerrer` asıl sayıda 0. `okundu`: fihristin geldiği son İstanbul günü; `yok`: ondan sonra 404 verdiği son gün. `eksik`: son gelişinde okunamayan satır; `eksik_gun`: sonraki günlerde eksik geldiği gün sayısı.
//   `yanitsiz`: son isteği ne geldi ne 404 verdiyse o gün; yanıt gelince boşalır.
// `okuma_kalem`: `sira` kimliktekidir, `fihrist_sirasi` fihristin son hâlindeki (null: son fihristte yok ya da yeri bilinmiyor). `kalem`: kapıya geri verilecek özgün kayıt, iş bitince silinir. `deneme_gun`: başarısız denemenin olduğu gün sayısı. `ozet`: okunan metnin SHA-256'sı.
//   `kuskulu`: okunmuş bir kalemin yeniden okunması olabilir.
// `okuma_olay.metinli`: 0 metinsiz satır, 1 metni okunmuş satır; bir kimlikten ikisi de en çok birer tanedir.
// `okuma_islenme_takip.gecikti`: 30 günü dolduktan sonra yanıt alındı; bundan sonra haftada bir sorulur.
const TABLOLAR = `
  CREATE TABLE IF NOT EXISTS okuma_durum (no INTEGER PRIMARY KEY CHECK (no = 1), son_okuma INTEGER NOT NULL, son_fihrist INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS okuma_gun (gun TEXT PRIMARY KEY, durum TEXT NOT NULL DEFAULT 'acik', sayi TEXT);
  CREATE TABLE IF NOT EXISTS okuma_fihrist (gun TEXT NOT NULL, mukerrer INTEGER NOT NULL, okundu TEXT, yok TEXT, yanitsiz TEXT, eksik INTEGER NOT NULL DEFAULT 0, eksik_gun INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (gun, mukerrer));
  CREATE TABLE IF NOT EXISTS okuma_kalem (id TEXT PRIMARY KEY, gun TEXT NOT NULL, mukerrer INTEGER NOT NULL, sira INTEGER NOT NULL, fihrist_sirasi INTEGER, baslik TEXT NOT NULL, tur TEXT NOT NULL,
    durum TEXT NOT NULL, goruldu TEXT NOT NULL, deneme INTEGER NOT NULL DEFAULT 0, deneme_gun INTEGER NOT NULL DEFAULT 0, son_deneme TEXT, olay INTEGER NOT NULL DEFAULT 0, ozet TEXT, kuskulu INTEGER NOT NULL DEFAULT 0, kalem TEXT);
  CREATE INDEX IF NOT EXISTS okuma_kalem_gun ON okuma_kalem (gun, mukerrer);
  CREATE INDEX IF NOT EXISTS okuma_kalem_durum ON okuma_kalem (durum);
  CREATE TABLE IF NOT EXISTS okuma_olay (sira INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, gun TEXT NOT NULL, metinli INTEGER NOT NULL, json TEXT NOT NULL, UNIQUE (id, metinli));
  CREATE INDEX IF NOT EXISTS okuma_olay_gun ON okuma_olay (gun);
  CREATE TABLE IF NOT EXISTS okuma_islenme_takip (olay_id TEXT NOT NULL, gun TEXT NOT NULL, adres TEXT NOT NULL, degistiren TEXT NOT NULL, baslangic TEXT NOT NULL, gecikti INTEGER NOT NULL DEFAULT 0,
    son_yoklama TEXT, son_deneme INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (olay_id, adres));
  CREATE TABLE IF NOT EXISTS okuma_islenme (sira INTEGER PRIMARY KEY AUTOINCREMENT, olay_id TEXT NOT NULL, gun TEXT NOT NULL, adres TEXT NOT NULL, hal TEXT NOT NULL, metin_gunu TEXT, UNIQUE (olay_id, adres, hal));
`;

/** `k` kaleminin mükerrerinin kendi fihristi hiç gelmedi. */
const FIHRISTSIZ = "NOT EXISTS (SELECT 1 FROM okuma_fihrist z WHERE z.gun = k.gun AND z.mukerrer = k.mukerrer AND z.okundu IS NOT NULL)";

type KalemSatiri = { id: string; gun: string; mukerrer: number; sira: number; fihrist_sirasi: number | null; baslik: string; tur: KalemTuru; durum: "bekliyor" | "okundu" | "okunamadi"; olay: number; kuskulu: number; kalem: string | null };
type FihristSatiri = { gun: string; mukerrer: number; okundu: string | null; yok: string | null; yanitsiz: string | null; eksik: number; eksik_gun: number };
type TakipSatiri = { olay_id: string; gun: string; adres: string; degistiren: string; baslangic: string };
/** Süren okuma. `durduran`: kapının günlük payı doldu, devresi açıldı (`YOGUN`) ya da site engel gösterdi. `sorulan`: bu okumada istenmiş fihrist ve kalemler. `gelen`: gelmiş fihristler. `taze`: fihristi hiç gelmemiş mükerrerin, adresi bu okumada asıl sayfada görülen kalemleri. `yanitsizlar`: yanıt vermeyen geçmiş fihristler. */
type Kosu = { bugun: string; an: number; istek: number; gecmisIstek: number; durduran: "tavan" | "yogun" | "engel" | null; sorulan: Set<string>; yeniOlay: number[]; gelen: Set<string>; taze: Set<string>; yanitsizlar: { gun: string; mukerrer: number }[] };
type Is = { gun: string; anahtar: string; yap: () => Promise<void> };

const istanbulGunu = (an: Date | number): string => istanbulZamani(an).slice(0, 10);
const gunEkle = (gun: string, n: number): string => new Date(Date.parse(gun) + n * 86_400_000).toISOString().slice(0, 10);
const gunluk = (olay: string, ek: object = {}): void => console.log(JSON.stringify({ olay, ...ek }));
const kimlikYaz = (gun: string, mukerrer: number, sira: number): string => `rg:${gun}/${mukerrer}/${sira}`;
const baslikAnahtari = (b: string): string => trKucuk(b.normalize("NFC")).replace(/\s+/gu, " ").trim();
const ozetle = async (metin: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(metin)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const sayiNo = (s: string | null): number | null => {
  const m = SAYI_KALIBI.exec(s ?? "");
  return m === null ? null : Number(m[1]!.replace(".", ""));
};

/** Kapının yanıtı. Fırlatan ve `ms` içinde dönmeyen çağrı yanıtsızdır; geç gelen yanıt atılır. */
async function sureyle<T>(istek: () => Promise<KapiYaniti<T>>, ms: number): Promise<KapiYaniti<T>> {
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  const sure = new Promise<KapiYaniti<T>>((coz) => {
    zamanlayici = setTimeout(() => coz({ tamam: false, sebep: KAPI_HATASI }), ms);
  });
  try {
    return await Promise.race([istek(), sure]);
  } catch {
    return { tamam: false, sebep: KAPI_HATASI };
  } finally {
    clearTimeout(zamanlayici);
  }
}

const AYLAR = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];
/** Metnin başındaki künyenin arandığı karakter sayısı. */
const KUNYE_AZAMI = 300;
/** Kalem metninin başındaki künye: `18 Ekim 2024 CUMA Resmî Gazete Sayı : 32696 KANUN …`. Başka günün künyesi ve mükerrerinki (`Sayı : 32154 (Mükerrer)`) sayılmaz; arama payının sonunda kesilen numara okunmaz. */
function kunyeSayisi(metin: string, gun: string): string | null {
  const bas = trKucuk(metin.slice(0, KUNYE_AZAMI).normalize("NFC")).replace(/\s+/gu, " ");
  const m = /(?<!\d)(\d{1,2}) (\p{L}{4,7}) (\d{4})(\D{1,80})(\d{1,3}\.\d{3}|\d{4,6})(?=\D)(.{20})/u.exec(bas);
  if (m === null || !/resm[îi] gazete\D*sayı ?: ?$/u.test(m[4]!) || /^ ?\([^)]*mükerrer/u.test(m[6]!)) return null;
  const tarih = `${m[3]}-${String(AYLAR.indexOf(m[2]!) + 1).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return tarih === gun ? m[5]! : null;
}

/** `olayKur` metinsiz kalemi bile kuramadığında: haber düşmez, bilinen yalnız başlık ve bağlantıdır. */
const EN_AZ_OLAY: Partial<Record<KalemTuru, OlayTuru>> = {
  kanun: "kanun_degisikligi", khk: "khk", cbk: "cbk", cb_karari: "cb_karari", yonetmelik: "yonetmelik", teblig: "teblig", kurul_karari: "kurul_karari", aym: "aym_iptal",
};
function metinsizOlay(kalem: GazeteKalemi, tur: KalemTuru): Olay | null {
  try {
    return olayKur(kalem, null, tur);
  } catch {
    const olayTuru = EN_AZ_OLAY[tur];
    if (olayTuru === undefined) return null;
    const { gun, mukerrer, sira, baslik, resmi_link } = kalem;
    return {
      id: kimlikYaz(gun, mukerrer ?? 0, sira),
      tur: olayTuru,
      rg: { gun, mukerrer, sira, baslik, resmi_link },
      degistiren: null,
      etkilenenler: [],
      yururluk: { gun: null, alinti: null },
      bilinmeyenler: ["duzenleme", "metin", "yururluk"],
    };
  }
}

export class Okuma {
  readonly #sql: SqlStorage;
  readonly #kapi: KapiYuzu;
  #okuma: Promise<OkumaSonucu> | undefined;
  #yoklama: Promise<void> | undefined;

  constructor(a: { sql: SqlStorage; kapi: KapiYuzu }) {
    this.#sql = a.sql;
    this.#kapi = a.kapi;
    this.#sql.exec(TABLOLAR);
  }

  // --- okuma ------------------------------------------------------------------------------

  /** Kapı hatasında fırlatmaz. Okuma sürerken gelen ikinci çağrı aynı okumayı bekler. */
  oku(an: Date): Promise<OkumaSonucu> {
    this.#okuma ??= this.#oku(an).finally(() => {
      this.#okuma = undefined;
    });
    return this.#okuma;
  }

  async #oku(an: Date): Promise<OkumaSonucu> {
    const o: Kosu = { bugun: istanbulGunu(an), an: an.getTime(), istek: 0, gecmisIstek: 0, durduran: null, sorulan: new Set(), yeniOlay: [], gelen: new Set(), taze: new Set(), yanitsizlar: [] };
    this.#gunleriAc(o.bugun);
    for (const k of this.#sql.exec<KalemSatiri>("SELECT * FROM okuma_kalem WHERE durum = 'bekliyor' AND deneme_gun >= ? AND son_deneme < ?", DENEME_GUNU, o.bugun).toArray()) this.#metinsizBitir(o, k, "okunamadi");
    while (o.istek < ISTEK_AZAMI && o.durduran === null) {
      const is = this.#siradaki(o);
      if (is === null) break;
      o.sorulan.add(is.anahtar);
      const onceki = o.istek;
      await is.yap();
      if (is.gun < o.bugun) o.gecmisIstek += o.istek - onceki;
    }
    if (o.gelen.size > 0) for (const f of o.yanitsizlar) this.#yanitsizYaz(o, f.gun, f.mukerrer);
    if (o.gelen.size > 0) this.#adressizleriSay(o.bugun);
    this.#sarkanlariYaz(o);
    this.#gunleriKapat(o.bugun);
    this.#eskileriSil(o.bugun);
    const acikGunler = this.#acikGunler();
    gunluk("gazete_okundu", { gun: o.bugun, istek: o.istek, yeni_olay: o.yeniOlay.length, acik_gun: acikGunler.length });
    return { istek: o.istek, yeniOlay: o.yeniOlay, acikGunler };
  }

  /** Son bilinen günden bugüne kadar her güne satır açar; boş defter dünden başlar. */
  #gunleriAc(bugun: string): void {
    const { son } = this.#sql.exec<{ son: string | null }>("SELECT MAX(gun) AS son FROM okuma_gun").one();
    for (let g = son === null ? gunEkle(bugun, -1) : gunEkle(son, 1); g <= bugun; g = gunEkle(g, 1)) {
      this.#sql.exec("INSERT INTO okuma_fihrist (gun, mukerrer) VALUES (?, 0) ON CONFLICT DO NOTHING", g);
      this.#sql.exec("INSERT INTO okuma_gun (gun) VALUES (?)", g);
    }
  }

  /**
   * Sıradaki istek. Bugünün fihristleri önce gelir; geçmiş günler (önce bütün fihristler, sonra hiç denenmemiş metinler) kendi paylarını alır; bugünün metinlerinden artan yer yine onlarındır. En sonda bugün
   * okunmuş mükerrer fihristlerine yeniden bakılır.
   */
  #siradaki(o: Kosu): Is | null {
    const { bugun } = o;
    const gecmisePayVar = o.gecmisIstek < ISTEK_AZAMI - BUGUNE_AYRILAN;
    return (
      this.#fihristIsi(o, "gun = ? AND (mukerrer = 0 OR okundu IS NULL OR EXISTS (SELECT 1 FROM okuma_kalem k WHERE k.gun = okuma_fihrist.gun AND k.mukerrer = okuma_fihrist.mukerrer AND k.durum = 'bekliyor'))", bugun) ??
      (gecmisePayVar ? (this.#gecmisFihristi(o) ?? this.#kalemIsi(o, "gun < ? AND deneme = 0", bugun)) : null) ??
      this.#kalemIsi(o, "gun = ?", bugun) ??
      this.#gecmisFihristi(o) ??
      this.#kalemIsi(o, "gun < ?", bugun) ??
      this.#fihristIsi(o, "gun = ?", bugun)
    );
  }

  #fihristIsi(o: Kosu, kosul: string, ...deger: string[]): Is | null {
    const satirlar = this.#sql.exec<FihristSatiri>(`SELECT * FROM okuma_fihrist WHERE ${kosul} ORDER BY gun, mukerrer`, ...deger).toArray();
    return this.#ilkFihrist(o, satirlar);
  }

  /** Kapanmamış geçmiş günlerin, bugün sorulması gereken fihristleri: önce dün, sonra eskiden yeniye. */
  #gecmisFihristi(o: Kosu): Is | null {
    const dun = gunEkle(o.bugun, -1);
    const satirlar = this.#sql
      .exec<FihristSatiri & { aranan: number }>(
        `SELECT f.*, f.mukerrer = 0 AND EXISTS (SELECT 1 FROM okuma_kalem k WHERE k.gun = f.gun AND k.mukerrer > 0 AND k.durum = 'bekliyor' AND ${FIHRISTSIZ}) AS aranan
          FROM okuma_fihrist f JOIN okuma_gun g ON g.gun = f.gun WHERE g.durum = 'acik' AND f.gun < ? ORDER BY f.gun != ?, f.gun, f.mukerrer`,
        o.bugun,
        dun,
      )
      .toArray()
      .filter((f) => {
        if (f.aranan === 0 && f.okundu !== null && f.okundu > f.gun && (f.eksik === 0 || f.eksik_gun >= DENEME_GUNU || f.okundu === o.bugun)) return false;
        const ara = gunFarki(f.gun, o.bugun) > HAFTA ? HAFTA : 1;
        const gecti = (son: string | null, gun: number): boolean => son === null || gunFarki(son, o.bugun) >= gun;
        return gecti(f.yok, ara) && gecti(f.yanitsiz, f.gun === dun ? 0 : ara);
      });
    return this.#ilkFihrist(o, satirlar);
  }

  #ilkFihrist(o: Kosu, satirlar: FihristSatiri[]): Is | null {
    for (const { gun, mukerrer } of satirlar) {
      const anahtar = `${gun}/${mukerrer}`;
      if (!o.sorulan.has(anahtar)) return { gun, anahtar, yap: () => this.#fihristOku(o, gun, mukerrer) };
    }
    return null;
  }

  /** Bekleyen kalem: az denenmiş olan önce, sonra yeni olduğu kesin olan, sonra fihrist sırası. */
  #kalemIsi(o: Kosu, kosul: string, bugun: string): Is | null {
    for (const k of this.#sql.exec<KalemSatiri>(`SELECT * FROM okuma_kalem WHERE durum = 'bekliyor' AND ${kosul} ORDER BY deneme, kuskulu, gun, mukerrer, fihrist_sirasi`, bugun).toArray())
      if (!o.sorulan.has(k.id) && this.#adresiTazeMi(o, k)) return { gun: k.gun, anahtar: k.id, yap: () => this.#kalemOku(o, k) };
    return null;
  }

  /**
   * Site sıraları kaydırmış olabilir: kalem, fihristi bu okumada gelmeden istenmez, yoksa adresindeki başka belge onun başlığıyla yazılırdı. Fihristi sonraki bir günde eksiksiz gelmiş (ya da eksiği artık
   * beklenmeyen) geçmiş gün değişmez sayılır; kendi fihristi hiç gelmemiş mükerrer sayılmaz.
   */
  #adresiTazeMi(o: Kosu, k: KalemSatiri): boolean {
    if (o.gelen.has(`${k.gun}/${k.mukerrer}`) || o.taze.has(k.id)) return true;
    if (k.gun >= o.bugun) return false;
    const f = this.#sql.exec<FihristSatiri>("SELECT * FROM okuma_fihrist WHERE gun = ? AND mukerrer = ?", k.gun, k.mukerrer).toArray()[0];
    return f !== undefined && f.okundu !== null && f.okundu > k.gun && (f.eksik === 0 || f.eksik_gun >= DENEME_GUNU);
  }

  async #cagir<T>(o: Kosu, istek: () => Promise<KapiYaniti<T>>): Promise<KapiYaniti<T>> {
    const y = await sureyle(istek, CAGRI_AZAMI_MS);
    if (!y.tamam && y.sebep === GUNLUK_TAVAN_DOLDU) {
      o.durduran = "tavan"; // istek kaynağa gitmedi: sayılmaz
      gunluk("gazete_gunluk_tavan", { gun: o.bugun });
      return y;
    }
    o.istek++;
    if (!y.tamam && (ENGEL.has(y.sebep) || YOGUN.has(y.sebep))) {
      o.durduran = YOGUN.has(y.sebep) ? "yogun" : "engel";
      gunluk(o.durduran === "yogun" ? "gazete_devre_acik" : "gazete_engel", { gun: o.bugun });
    }
    return y;
  }

  // --- fihrist ----------------------------------------------------------------------------

  async #fihristOku(o: Kosu, gun: string, mukerrer: number): Promise<void> {
    const y = await this.#cagir(o, () => this.#kapi.fihrist(mukerrer === 0 ? { gun } : { gun, mukerrer }));
    let yanitsiz = false;
    if (y.tamam) {
      try {
        this.#fihristYaz(o, gun, mukerrer, y.veri);
        o.gelen.add(`${gun}/${mukerrer}`);
      } catch {
        yanitsiz = true; // biçimsiz yanıt: fihrist okunmamış sayılır
        gunluk("gazete_fihrist_bicimsiz", { gun, mukerrer });
      }
    } else if (y.sebep === BULUNAMADI) {
      this.#sql.exec("UPDATE okuma_fihrist SET yok = ?, yanitsiz = NULL WHERE gun = ? AND mukerrer = ?", o.bugun, gun, mukerrer);
      this.#sql.exec("UPDATE okuma_durum SET son_okuma = ? WHERE son_fihrist > ?", o.an, o.an - YAYIMSIZ_AZAMI_MS);
    } else {
      yanitsiz = o.durduran !== "tavan" || gun === o.bugun; // tavan yüzünden sorulamayan geçmiş gün sırasını kaybetmez
      if (o.durduran !== "tavan") gunluk("gazete_fihrist_hatasi", { gun, mukerrer });
    }
    if (yanitsiz && gun === o.bugun) this.#yanitsizYaz(o, gun, mukerrer);
    else if (yanitsiz) o.yanitsizlar.push({ gun, mukerrer });
  }

  #yanitsizYaz(o: Kosu, gun: string, mukerrer: number): void {
    this.#sql.exec("UPDATE okuma_fihrist SET yanitsiz = ? WHERE gun = ? AND mukerrer = ?", o.bugun, gun, mukerrer);
  }

  #fihristYaz(o: Kosu, gun: string, mukerrer: number, f: Fihrist): void {
    const eksik = f.okunamayan_satir ?? 0;
    this.#kalemleriYaz(o, gun, mukerrer, f.kalemler.filter((k) => (k.mukerrer ?? 0) === mukerrer), eksik);
    // asıl sayının sayfasında geçen mükerrer kalemi: başlığı defterde varsa kararı mükerrerin kendi fihristi verir
    for (const k of f.kalemler) {
      const m = k.mukerrer ?? 0;
      if (m === mukerrer) continue;
      const bilinen = this.#kalemleri(gun, m);
      if (!bilinen.some((b) => baslikAnahtari(b.baslik) === baslikAnahtari(k.baslik))) this.#yeniKalem(o, gun, m, k, new Set(bilinen.map((b) => b.sira)), 0);
    }
    if (mukerrer === 0) this.#asildanTazele(o, gun, f.kalemler);
    for (const m of f.mukerrerler) if (Number.isInteger(m) && m > 0) this.#sql.exec("INSERT INTO okuma_fihrist (gun, mukerrer) VALUES (?, ?) ON CONFLICT DO NOTHING", gun, m);
    if (mukerrer === 0 && f.sayi !== null) this.#sql.exec("UPDATE okuma_gun SET sayi = ? WHERE gun = ?", f.sayi, gun);
    // en son: buraya gelinmeden hiçbir fihrist okunmuş sayılmaz
    this.#sql.exec(
      "UPDATE okuma_fihrist SET okundu = ?1, yok = NULL, yanitsiz = NULL, eksik = ?2, eksik_gun = CASE WHEN ?2 > 0 AND gun < ?1 THEN eksik_gun + 1 ELSE 0 END WHERE gun = ?3 AND mukerrer = ?4",
      o.bugun,
      eksik,
      gun,
      mukerrer,
    );
    if (eksik > 0) gunluk("gazete_fihrist_eksik", { gun, mukerrer, satir: eksik });
    this.#sql.exec("INSERT INTO okuma_durum (no, son_okuma, son_fihrist) VALUES (1, ?1, ?1) ON CONFLICT (no) DO UPDATE SET son_okuma = ?1, son_fihrist = ?1", o.an);
  }

  /**
   * Kendi fihristi hiç gelmemiş mükerrerin bekleyen kalemi asıl sayfadaki adresinden istenir: yoksa ertesi güne kalırdı. Başlığı iki yerde geçen kalemin hangisi olduğu bilinmez, o bekler.
   * Sonraki bir günün sayfasında yeri bulunamayan kalemin sırası silinir: `#adressizleriSay` onu sayar.
   */
  #asildanTazele(o: Kosu, gun: string, gelen: readonly GazeteKalemi[]): void {
    const bekleyen = this.#sql
      .exec<KalemSatiri>(`SELECT * FROM okuma_kalem k WHERE gun = ? AND mukerrer > 0 AND durum = 'bekliyor' AND ${FIHRISTSIZ}`, gun)
      .toArray();
    for (const b of bekleyen) {
      const ayni = (x: { mukerrer: number | null; baslik: string }): boolean => x.mukerrer === b.mukerrer && baslikAnahtari(x.baslik) === baslikAnahtari(b.baslik);
      const [k, ...obur] = gelen.filter(ayni);
      if (k !== undefined && obur.length === 0 && this.#kalemleri(gun, b.mukerrer).filter(ayni).length === 1) {
        this.#yerlestir(b, { ...k, gun, mukerrer: b.mukerrer }, false, b.kuskulu);
        o.taze.add(b.id);
      } else if (gun < o.bugun) this.#sql.exec("UPDATE okuma_kalem SET fihrist_sirasi = NULL WHERE id = ?", b.id);
    }
  }

  /** Yeri bilinmeyen kalem istenemez; sitenin yanıt verdiği her gün başarısız deneme sayılır, yoksa sonsuza dek beklerdi. */
  #adressizleriSay(bugun: string): void {
    this.#sql.exec(
      `UPDATE okuma_kalem AS k SET deneme_gun = deneme_gun + 1, son_deneme = ?1 WHERE durum = 'bekliyor' AND gun < ?1 AND mukerrer > 0 AND fihrist_sirasi IS NULL AND son_deneme IS NOT ?1 AND ${FIHRISTSIZ}`,
      bugun,
    );
  }

  #kalemleri(gun: string, mukerrer: number): KalemSatiri[] {
    return this.#sql.exec<KalemSatiri>("SELECT * FROM okuma_kalem WHERE gun = ? AND mukerrer = ? ORDER BY fihrist_sirasi", gun, mukerrer).toArray();
  }

  /** Bir sayının kendi fihristini defterle karşılaştırır, yeni kalemleri yazar (dosya başındaki KİMLİK kuralı). Çıkışta `fihrist_sirasi` dolu kalemler tam olarak bu fihristtekilerdir. */
  #kalemleriYaz(o: Kosu, gun: string, mukerrer: number, gelen: GazeteKalemi[], eksik: number): void {
    const onceki = this.#sql.exec<{ okundu: string | null; eksik: number }>("SELECT okundu, eksik FROM okuma_fihrist WHERE gun = ? AND mukerrer = ?", gun, mukerrer).one();
    const bilinen = this.#kalemleri(gun, mukerrer);
    const kullanilan = new Set(bilinen.map((b) => b.sira));
    const canli = bilinen.filter((b) => b.fihrist_sirasi !== null);
    const yer = (sira: number | null, baslik: string): string => `${sira} ${baslikAnahtari(baslik)}`;
    const yerler = new Set(gelen.map((k) => yer(k.sira, k.baslik)));
    const duruyor = (b: KalemSatiri): boolean => yerler.has(yer(b.fihrist_sirasi, b.baslik));
    const eskiAdresler = new Set(canli.map((b) => b.fihrist_sirasi)); // sıra belgenin adresindedir
    // Kendi fihristi ilk kez gelen mükerrerin kalemleri asıl sayfadan bilinir: başlığı, adresi ve sayısı aynıysa okunmuş olan yeniden istenmez.
    const degismedi = (onceki.okundu === null ? eksik === 0 : onceki.eksik === eksik) && canli.length === gelen.length && canli.every(duruyor);
    const ikisiDeTam = onceki.okundu !== null && onceki.eksik === 0 && eksik === 0;

    const kumeler = new Map<string, { canli: KalemSatiri[]; ayrilmis: KalemSatiri[]; yeni: GazeteKalemi[] }>();
    const kume = (baslik: string) => {
      const anahtar = baslikAnahtari(baslik);
      if (!kumeler.has(anahtar)) kumeler.set(anahtar, { canli: [], ayrilmis: [], yeni: [] });
      return kumeler.get(anahtar)!;
    };
    for (const b of bilinen) kume(b.baslik)[b.fihrist_sirasi === null ? "ayrilmis" : "canli"].push(b);
    for (const k of [...gelen].sort((a, b) => a.sira - b.sira)) kume(k.baslik).yeni.push(k);

    const yeniler: { k: GazeteKalemi; kuskulu: number }[] = [];
    for (const { canli: eski, ayrilmis, yeni } of kumeler.values()) {
      if (degismedi || (ikisiDeTam && eski.length === yeni.length)) {
        eski.forEach((b, i) => this.#yerlestir(b, yeni[i]!, false, b.kuskulu));
        continue;
      }
      // okunmuş kalem hiçbir belgeye bağlanmaz; okunmamışın kimliği aynı başlıklı herhangi birine verilebilir
      const aday = new Set([...eski, ...ayrilmis].filter((b) => b.durum !== "okundu" || !metniOkunur(b.tur)));
      const baglanan = new Set<KalemSatiri>();
      // tam fihristte küme yalnız büyüdüyse ya da kümenin adresleri aynıysa kalkan yoktur; yoksa bekleyenin belgesi kalkmış, yerine başkası bağlanıyor olabilir
      const buyudu = (ikisiDeTam || onceki.okundu === null) && yeni.length > eski.length;
      const kalkmisOlabilir = !buyudu && !(yeni.length === eski.length && eski.every(duruyor));
      const kuskuluMu = (k: GazeteKalemi): number => (eskiAdresler.has(k.sira) || !eski.every(duruyor) ? 1 : 0); // öbürü, yerinde duran kümeye eklenmiş yeni adrestir
      const esle = (kalemler: GazeteKalemi[], bul: (k: GazeteKalemi) => KalemSatiri | undefined): GazeteKalemi[] =>
        kalemler.filter((k) => {
          const b = bul(k);
          if (b === undefined) return true;
          aday.delete(b);
          baglanan.add(b);
          if (kalkmisOlabilir && b.durum === "bekliyor") this.#metinsizYaz(o, b, true); // haberi, kimliği başka belgeye geçmeden çıkar
          this.#yerlestir(b, k, true, kuskuluMu(k));
          return false;
        });
      const kalan = esle(esle(yeni, (k) => [...aday].find((b) => b.fihrist_sirasi === k.sira)), () => [...aday][0]);
      yeniler.push(...kalan.map((k) => ({ k, kuskulu: kuskuluMu(k) })));
      for (const b of eski) {
        if (baglanan.has(b)) continue;
        if (b.durum === "bekliyor") this.#metinsizBitir(o, b, "okunamadi");
        this.#sql.exec("UPDATE okuma_kalem SET fihrist_sirasi = NULL WHERE id = ?", b.id);
      }
    }
    for (const { k, kuskulu } of yeniler) this.#yeniKalem(o, gun, mukerrer, k, kullanilan, kuskulu);
  }

  /** Bilinen kalemi fihristteki yeni yerine bağlar; bekleyenin adresi de kaymış olabilir. `yeniden`: okunamamış kalemin belgesi değişmiş olabilir, yeniden okunur. */
  #yerlestir(b: KalemSatiri, k: GazeteKalemi, yeniden: boolean, kuskulu: number): void {
    const ac = yeniden && b.durum === "okunamadi";
    const kalem = ac || b.durum === "bekliyor" ? JSON.stringify(k) : null;
    if (!ac && b.fihrist_sirasi === k.sira && b.kalem === kalem && b.kuskulu === kuskulu) return;
    this.#sql.exec("UPDATE okuma_kalem SET fihrist_sirasi = ?, kalem = ?, kuskulu = ? WHERE id = ?", k.sira, kalem, kuskulu, b.id);
    if (ac) this.#sql.exec("UPDATE okuma_kalem SET durum = 'bekliyor', deneme_gun = 0, son_deneme = NULL WHERE id = ?", b.id);
  }

  /** @param kullanilan sayının kimliklerinde geçen sıralar; yenisi eklenir */
  #yeniKalem(o: Kosu, gun: string, m: number, gelen: GazeteKalemi, kullanilan: Set<number>, kuskulu: number): void {
    let sira = gelen.sira;
    while (kullanilan.has(sira)) sira += SIRA_ADIMI;
    kullanilan.add(sira);
    const k: GazeteKalemi = { ...gelen, gun, mukerrer: m === 0 ? null : m };
    const id = kimlikYaz(gun, m, sira);
    let tur: KalemTuru = "diger";
    let durum: KalemSatiri["durum"] = "bekliyor";
    try {
      tur = kalemTuru(k.baslik);
    } catch {
      durum = "okunamadi"; // öbür kalemleri durdurmaz, sayılır
      gunluk("gazete_ayristirma_hatasi", { id });
    }
    const satir: KalemSatiri = { id, gun, mukerrer: m, sira, fihrist_sirasi: k.sira, baslik: k.baslik, tur, durum, olay: 0, kuskulu, kalem: JSON.stringify(k) };
    this.#sql.exec(
      "INSERT INTO okuma_kalem (id, gun, mukerrer, sira, fihrist_sirasi, baslik, tur, durum, goruldu, kuskulu, kalem) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id, gun, m, sira, k.sira, k.baslik, tur, durum, o.bugun, kuskulu, satir.kalem,
    );
    if (durum === "okunamadi" || !metniOkunur(tur)) this.#metinsizBitir(o, satir, durum === "okunamadi" ? durum : "okundu");
  }

  // --- kalem ------------------------------------------------------------------------------

  async #kalemOku(o: Kosu, k: KalemSatiri): Promise<void> {
    const y = await this.#cagir(o, () => this.#kapi.kalem(JSON.parse(k.kalem!) as GazeteKalemi));
    if (y.tamam) {
      const ozet = y.veri.metin === null ? null : await ozetle(y.veri.metin); // yazımlardan önce: sonrasında `await` yok
      return this.#metniYaz(o, k, y.veri, ozet);
    }
    if (o.durduran === "tavan") return;
    gunluk("gazete_kalem_hatasi", { id: k.id });
    this.#sql.exec("UPDATE okuma_kalem SET deneme = deneme + 1, deneme_gun = deneme_gun + (son_deneme IS NOT ?1), son_deneme = ?1 WHERE id = ?2", o.bugun, k.id);
    this.#metinsizYaz(o, k, false);
  }

  #metniYaz(o: Kosu, k: KalemSatiri, v: KalemMetni, ozet: string | null): void {
    if (v.metin === null || v.metin.trim() === "") return this.#metinsizBitir(o, k, "okunamadi");
    if (this.#okunmusMu(k, ozet)) return;
    const sayi = k.mukerrer === 0 ? kunyeSayisi(v.metin, k.gun) : null;
    if (sayi !== null) this.#sql.exec("UPDATE okuma_gun SET sayi = ? WHERE gun = ? AND sayi IS NULL", sayi, k.gun);
    try {
      const olay = olayKur(this.#kalemi(k), v.metin, k.tur, { tam: v.tam });
      if (olay !== null) this.#olayYaz(o, olay, 1);
    } catch {
      gunluk("gazete_ayristirma_hatasi", { id: k.id }); // aynı metin yine aynı hatayı verir: yeniden denenmez
      return this.#metinsizBitir(o, k, "okunamadi");
    }
    this.#sql.exec("UPDATE okuma_kalem SET durum = 'okundu', ozet = ?, kalem = NULL WHERE id = ?", ozet, k.id);
  }

  /** Metin, fihristte karşılığı kalmamış okunmuş bir kaleminki mi: öyleyse bu belge odur, yerini ve yeni başlığını alır; `k` çekilir. */
  #okunmusMu(k: KalemSatiri, ozet: string | null): boolean {
    const asil = this.#sql.exec<{ id: string }>("SELECT id FROM okuma_kalem WHERE gun = ? AND mukerrer = ? AND fihrist_sirasi IS NULL AND ozet = ? LIMIT 1", k.gun, k.mukerrer, ozet).toArray()[0];
    if (asil === undefined) return false;
    this.#sql.exec("UPDATE okuma_kalem SET fihrist_sirasi = ?, baslik = ? WHERE id = ?", k.fihrist_sirasi, k.baslik, asil.id);
    if (k.olay === 0) this.#sql.exec("DELETE FROM okuma_kalem WHERE id = ?", k.id);
    else this.#sql.exec("UPDATE okuma_kalem SET durum = 'okunamadi', fihrist_sirasi = NULL, kalem = NULL WHERE id = ?", k.id); // metinsiz haberi, sonradan kalkmış başka bir belgenin olabilir: okundu sayılmaz
    return true;
  }

  /** Olayın taşıyacağı kalem: sırası kimliktekidir. */
  #kalemi(k: KalemSatiri): GazeteKalemi {
    return { ...(JSON.parse(k.kalem!) as GazeteKalemi), sira: k.sira };
  }

  /** Metinsiz olayı yazar; kalemin metinsiz satırı varsa ya da kalem olay değilse bir şey yapmaz. `kesin` değilse, haber olmuş bir kalemin yeniden okunması olabilecek belge bekletilir. */
  #metinsizYaz(o: Kosu, k: KalemSatiri, kesin: boolean): void {
    if (k.olay !== 0) return;
    if (!kesin && k.kuskulu !== 0 && this.#sql.exec("SELECT id FROM okuma_kalem WHERE gun = ? AND mukerrer = ? AND fihrist_sirasi IS NULL AND ozet IS NOT NULL LIMIT 1", k.gun, k.mukerrer).toArray().length > 0) return;
    const olay = metinsizOlay(this.#kalemi(k), k.tur);
    if (olay === null) return;
    this.#olayYaz(o, olay, 0);
    this.#sql.exec("UPDATE okuma_kalem SET olay = 1 WHERE id = ?", k.id);
  }

  #metinsizBitir(o: Kosu, k: KalemSatiri, durum: "okundu" | "okunamadi"): void {
    this.#metinsizYaz(o, k, true);
    this.#sql.exec("UPDATE okuma_kalem SET durum = ?, kalem = NULL WHERE id = ?", durum, k.id);
  }

  /** Haberi daha çıkmamış bekleyenler: ertesi güne sarkan, engel yüzünden okunamayan ve bekletilmesi artık gerekmeyen. */
  #sarkanlariYaz(o: Kosu): void {
    const satirlar = this.#sql.exec<KalemSatiri>(
      "SELECT * FROM okuma_kalem WHERE durum = 'bekliyor' AND olay = 0 AND (?1 OR deneme > 0 OR goruldu < ?2) ORDER BY gun, mukerrer, fihrist_sirasi",
      o.durduran === "engel" ? 1 : 0,
      o.bugun,
    );
    for (const k of satirlar.toArray()) this.#metinsizYaz(o, k, false);
  }

  #olayYaz(o: Kosu, olay: Olay, metinli: 0 | 1): void {
    const yazilan = this.#sql
      .exec<{ sira: number }>("INSERT INTO okuma_olay (id, gun, metinli, json) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING sira", olay.id, olay.rg.gun, metinli, JSON.stringify(olay))
      .toArray()[0];
    if (yazilan === undefined) return;
    o.yeniOlay.push(yazilan.sira);
    this.#takibeAl(olay);
  }

  // --- günler -----------------------------------------------------------------------------

  /** Sonraki bir günde bütün fihristleri eksiksiz gelen günü ve yayımı olmadığı sayı numarasından anlaşılan günü kapatır. */
  #gunleriKapat(bugun: string): void {
    this.#sql.exec(
      `UPDATE okuma_gun SET durum = 'tamam' WHERE durum = 'acik' AND gun < ?
        AND NOT EXISTS (SELECT 1 FROM okuma_fihrist f WHERE f.gun = okuma_gun.gun AND (f.okundu IS NULL OR f.okundu <= f.gun OR f.eksik > 0))`,
      bugun,
    );
    const yoklar = this.#sql
      .exec<{ gun: string }>("SELECT g.gun FROM okuma_gun g JOIN okuma_fihrist f ON f.gun = g.gun AND f.mukerrer = 0 WHERE g.durum = 'acik' AND g.gun < ? AND f.okundu IS NULL AND f.yok > g.gun", bugun)
      .toArray();
    const komsu = (gun: string, yon: "<" | ">"): number | null =>
      sayiNo(
        this.#sql
          .exec<{ sayi: string | null }>(
            `SELECT g.sayi FROM okuma_gun g JOIN okuma_fihrist f ON f.gun = g.gun AND f.mukerrer = 0 WHERE g.gun ${yon} ? AND f.okundu IS NOT NULL ORDER BY g.gun ${yon === "<" ? "DESC" : "ASC"} LIMIT 1`,
            gun,
          )
          .toArray()[0]?.sayi ?? null,
      );
    for (const { gun } of yoklar) {
      const once = komsu(gun, "<");
      const sonra = komsu(gun, ">");
      if (once !== null && sonra === once + 1) this.#sql.exec("UPDATE okuma_gun SET durum = 'yayim_yok' WHERE gun = ?", gun);
    }
  }

  /** Kapanmamış geçmiş günler; bugün (defterin son günü) yalnız bir fihristinin son isteği yanıtsız kaldıysa. */
  #acikGunler(): string[] {
    return this.#sql
      .exec<{ gun: string }>("SELECT gun FROM okuma_gun WHERE durum = 'acik' AND (gun < (SELECT MAX(gun) FROM okuma_gun) OR EXISTS (SELECT 1 FROM okuma_fihrist f WHERE f.gun = okuma_gun.gun AND f.yanitsiz IS NOT NULL)) ORDER BY gun")
      .toArray()
      .map((g) => g.gun);
  }

  #eskileriSil(bugun: string): void {
    for (const tablo of ["okuma_gun", "okuma_fihrist", "okuma_kalem", "okuma_olay", "okuma_islenme_takip", "okuma_islenme"]) this.#sql.exec(`DELETE FROM ${tablo} WHERE gun < ?`, gunEkle(bugun, -SAKLAMA_GUNU));
  }

  // --- defter -----------------------------------------------------------------------------

  /** `sira > sonra` ve gazetesi `gunden` ya da sonraki günün olan olaylar, sıra artan. */
  olaylar(g: { sonra?: number; gunden?: string; azami?: number }): SiraliOlay[] {
    return this.#sql
      .exec<{ sira: number; json: string }>("SELECT sira, json FROM okuma_olay WHERE sira > ? AND gun >= ? ORDER BY sira LIMIT ?", g.sonra ?? 0, g.gunden ?? "", g.azami ?? SAYFA)
      .toArray()
      .map(({ sira, json }) => ({ sira, olay: JSON.parse(json) as Olay }));
  }

  durum(): OkumaDurumu {
    const { son_okuma, ...d } = this.#sql
      .exec<{ son_okuma: number | null; son_tam_gun: string | null; bekleyen_kalem: number; okunamayan: number; baslangic: string | null }>(
        `SELECT (SELECT son_okuma FROM okuma_durum) AS son_okuma, (SELECT MAX(gun) FROM okuma_gun WHERE durum != 'acik') AS son_tam_gun, (SELECT MIN(gun) FROM okuma_gun) AS baslangic,
          (SELECT COUNT(*) FROM okuma_kalem WHERE durum = 'bekliyor') AS bekleyen_kalem, (SELECT COUNT(*) FROM okuma_kalem WHERE durum = 'okunamadi') AS okunamayan`,
      )
      .one();
    return {
      son_okuma: son_okuma === null ? null : new Date(son_okuma).toISOString(),
      son_tam_gun: d.son_tam_gun,
      acik_gunler: this.#acikGunler(),
      bekleyen_kalem: d.bekleyen_kalem,
      okunamayan: d.okunamayan,
      defter_baslangici: son_okuma === null ? null : d.baslangic,
    };
  }

  // --- metne işlenme ----------------------------------------------------------------------

  /** Olayın değiştirdiği kanunları yoklama listesine yazar. Metni sonradan okunan olay, başlığından yazılmış kayıtların yerine geçer. */
  #takibeAl(olay: Olay): void {
    this.#sql.exec("DELETE FROM okuma_islenme_takip WHERE olay_id = ?", olay.id);
    const d = olay.degistiren;
    if (d === null || d.tur === "aym") return;
    // geçmişten geçerli sayılan değişikliğin süresi yayımından başlar
    const baslangic = olay.yururluk.gun !== null && olay.yururluk.gun > olay.rg.gun ? olay.yururluk.gun : olay.rg.gun;
    for (const e of olay.etkilenenler)
      if (e.iliski === "degisen" && e.adres !== null && KANUN_ADRESI.test(e.adres))
        this.#sql.exec("INSERT INTO okuma_islenme_takip (olay_id, gun, adres, degistiren, baslangic) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", olay.id, olay.rg.gun, e.adres, d.no, baslangic);
  }

  /**
   * Kanunu değiştiren, daha işlenmemiş kayıtları günde en çok bir kez yoklar; hâli değişenleri yazar. Kapı yanıt vermezse hâl yazılmaz, kayıt sonraki çağrıda yeniden sorulur. İşlenmemiş görünüp `metin_gunu`
   * null olan kanunun arşivde metni yoktur: «kaynak eski metni veriyor» denemez, `eski` yazılmaz. Fırlatmaz. Yoklama sürerken gelen ikinci çağrı aynı yoklamayı bekler.
   */
  islenmeYokla(an: Date): Promise<void> {
    this.#yoklama ??= this.#yokla(an).finally(() => {
      this.#yoklama = undefined;
    });
    return this.#yoklama;
  }

  async #yokla(an: Date): Promise<void> {
    const bugun = istanbulGunu(an);
    // 30. günden beri hiç yanıt alınamamış kayıt süresi bitse de son bir kez sorulur
    this.#sql.exec("DELETE FROM okuma_islenme_takip WHERE gecikti = 1 AND baslangic <= ?", gunEkle(bugun, -ISLENME_SON));
    const sirada = this.#sql
      .exec<TakipSatiri>(
        "SELECT olay_id, gun, adres, degistiren, baslangic FROM okuma_islenme_takip WHERE son_yoklama IS NULL OR son_yoklama <= CASE WHEN gecikti = 1 THEN ? ELSE ? END ORDER BY son_deneme, baslangic, olay_id, adres LIMIT ?",
        gunEkle(bugun, -HAFTA),
        gunEkle(bugun, -1),
        YOKLAMA_AZAMI,
      )
      .toArray();
    let yanitsiz = 0;
    for (const t of sirada) {
      const y = await sureyle(() => this.#kapi.islendiMi({ kanun: KANUN_ADRESI.exec(t.adres)![1]!, degistiren: t.degistiren }), YOKLAMA_AZAMI_MS);
      this.#sql.exec("UPDATE okuma_islenme_takip SET son_deneme = ? WHERE olay_id = ? AND adres = ?", an.getTime(), t.olay_id, t.adres);
      if (!y.tamam) {
        yanitsiz++;
        continue;
      }
      const suresiDoldu = gunFarki(t.baslangic, bugun) >= ISLENME_GUNU;
      if (y.veri.islendi || (suresiDoldu && y.veri.metin_gunu !== null)) this.#halYaz(t, y.veri.islendi ? "islendi" : "eski", y.veri.metin_gunu);
      if (y.veri.islendi) this.#sql.exec("DELETE FROM okuma_islenme_takip WHERE olay_id = ? AND adres = ?", t.olay_id, t.adres);
      else this.#sql.exec("UPDATE okuma_islenme_takip SET son_yoklama = ?, gecikti = ? WHERE olay_id = ? AND adres = ?", bugun, suresiDoldu ? 1 : 0, t.olay_id, t.adres);
    }
    if (yanitsiz > 0) gunluk("islenme_yoklanamadi", { sayi: yanitsiz });
  }

  /** Aynı hâl bir kez yazılır. */
  #halYaz(t: TakipSatiri, hal: IslenmeHali["hal"], metinGunu: string | null): void {
    this.#sql.exec("INSERT INTO okuma_islenme (olay_id, gun, adres, hal, metin_gunu) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", t.olay_id, t.gun, t.adres, hal, metinGunu);
  }

  islenmeler(g: { sonra: number; azami?: number }): IslenmeHali[] {
    return this.#sql.exec<IslenmeHali>("SELECT sira, olay_id, adres, hal, metin_gunu FROM okuma_islenme WHERE sira > ? ORDER BY sira LIMIT ?", g.sonra, g.azami ?? SAYFA).toArray();
  }
}
