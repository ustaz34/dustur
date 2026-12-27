// Arşiv soğuk katmanı (Görev 7): 11M korpus kararının künyesi D1 `arsiv-soguk`ta, metni R2 gzip paketlerindedir (paket biçimi: paket.ts). Spec §5.2, §5.4, §5.7, §5.8.
//
// - Künye sorguları (`sogukKunyeAra`) YALNIZ dizin kullanan biçimlerde çalışır: 11M satırlık tabloda dizinsiz tarama hem yavaştır hem de D1 okuma kotasını yer.
//   Dizin sayısı üçle sınırlıdır (migrations/arsiv_soguk: her yeni dizin 11M ek satır yazımıdır); desteklenmeyen birleşim `SogukSorguHatasi` verir ve çağıran soğuk kolu atlar
//   (`sogukSorguDestekleniyorMu`). Soğukta bulunmamak yokluk kanıtı değildir (spec §5.7).
// - Metin (`sogukMetinGetir`): tek R2 aralık okuması + gzip üyesi açma. Paket sorunları `ArsivPaketHatasi` (zarfta `kaynak_erisilemedi(arsiv)`) olur.
// - `korpusKunyesi`: soğuk künyeyi `Kunye` zarf tipine çevirir (`resmi_link_turu` dahil: tek alan); `tr_uri` canlı künyeyle AYNI üreticiden (`kunyedenUri`) gelir.
//
// Metin asla günlüğe yazılmaz; hata ve günlük kayıtları yalnız `corpus_id` taşır.

import { Kunye, Tarih, istanbulZamani } from "../tipler";
import { sha256Hex } from "../ozet";
import { pyKirp } from "../py-bosluk";
import { arsivEtiketleri, daireNormal } from "../daire-normal";
import { gorunmezsiz } from "../gorunmez";
import { kunyedenUri } from "../tr-uri";
import type { ArsivBaglami } from "./baglam";
import { okumaKotasiyla } from "./okuma-kotasi";
import { ArsivPaketHatasi, UYE_AZAMI_BAYT, uyeCoz } from "./paket";
import { D1_OKUMA_TAHMINI_SOGUK_DAIRE, D1_OKUMA_TAHMINI_SOGUK_KUCUK, D1_OKUMA_TAHMINI_SOGUK_PENCERE, type SogukKunye } from "./tipler";

// --- daire adı normalleştirme: `../daire-normal` (yeniden dışa açılır) ------------------------------------------------

export { DAIRE_NORMAL_SURUMU, daireNormal } from "../daire-normal";

// --- künye sorguları -------------------------------------------------------------------------------------------

/** Korpusun beş kaynağı (`kunye.source`). */
export const KORPUS_KAYNAKLARI = ["yargitay", "danistay", "emsal", "aym_norm", "aym_bb"] as const;
export type KorpusKaynagi = (typeof KORPUS_KAYNAKLARI)[number];
/** Korpusun emsal kararlarının kimlik öneki (`korpusKunyesi`). Bu kararların `tr://` adresi üretilemez, ama önek düzeylerini söyler (istinaf ya da ilk derece): sıcak arama onları bununla süzer. */
export const KORPUS_EMSAL_ONEKI = "korpus:emsal:";

/** `sogukKunyeAra` filtresi. Boş (ya da yalnız boşluktan oluşan) dizge verilmemiş sayılır. */
export type SogukKunyeFiltresi = {
  daire?: string;
  esas_no?: string;
  karar_no?: string;
  /** `YYYY-AA-GG` (dahil). */
  tarih_bas?: string;
  /** `YYYY-AA-GG` (dahil). */
  tarih_bit?: string;
  source?: string;
  /**
   * DAİRESİZ sorguda taranacak korpus kaynakları (verilmezse beşi). Tek başına arama koşulu değildir. `source` ya da `daire` varken yok sayılır: daire öneki dizini zaten sınırlar, kaynak orada dizinsiz bir süzgeç olurdu ve
   * daire başka kaynağınsa bütün daireyi okuturdu.
   */
  kaynaklar?: readonly KorpusKaynagi[];
};

/** Desteklenmeyen/geçersiz künye sorgusu. `neden` sabit bir koddur (değer içermez). */
export class SogukSorguHatasi extends RangeError {
  constructor(readonly neden: "bos_filtre" | "dizin_yok" | "tarih_gecersiz" | "tarih_araligi_genis" | "sinir_gecersiz" | "alan_cok_uzun") {
    super(`soguk_sorgu: ${neden}`);
    this.name = "SogukSorguHatasi";
  }
}

/** `sogukKunyeAra`'nın bir çağrıda döneceği en çok künye (`sinir` bu değere kırpılır). */
export const SOGUK_SINIR_AZAMI = 100;
/**
 * Filtre alanlarının (daire, esas/karar numarası, kaynak, tarih) en uzun hâli (kod noktası; baştaki/sondaki boşluk sayılmaz). Aşan alan `SogukSorguHatasi("alan_cok_uzun")` olur ve D1'e HİÇ gidilmez
 * (aksi halde uzun dizge D1 parametre boyutu hatası olarak yüzeye çıkardı; Task 7 Minor 5). Gerçek değerler çok daha kısadır (en uzun daire adı ≈ 80 karakter).
 */
export const SOGUK_FILTRE_AZAMI_KARAKTER = 256;
/** Dairesiz sorguda esas/karar numarası dizinsiz süzüldüğünden tarih aralığı bu kadar günle sınırlıdır. */
export const SOGUK_DAIRESIZ_ARALIK_GUN = 366;

const KUNYE_SUTUNLARI =
  "corpus_id, source, daire, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256";

const doluMetin = (s: unknown): string | undefined => (typeof s === "string" && pyKirp(s) !== "" ? pyKirp(s) : undefined);

/** Kod noktası sayısı `SOGUK_FILTRE_AZAMI_KARAKTER`'i aşıyor mu (UTF-16 uzunluğu tavanın altındaysa sayım yapılmaz). */
const cokUzunMu = (s: string): boolean => s.length > SOGUK_FILTRE_AZAMI_KARAKTER && [...s].length > SOGUK_FILTRE_AZAMI_KARAKTER;

/** `2023-567`, `2023 / 567` ve `2023/0567` yazımlarını korpusun `2023/567` biçimine getirir; başka biçime dokunmaz. */
export function numaraNormal(s: string): string {
  const m = /^([0-9]{4})\s*[/-]\s*0*([0-9]+)$/.exec(s);
  return m === null ? s : `${m[1]}/${m[2]}`;
}

const gunSayisi = (tarih: string): number => Date.UTC(Number(tarih.slice(0, 4)), Number(tarih.slice(5, 7)) - 1, Number(tarih.slice(8, 10))) / 86_400_000;

/**
 * Künye sorgusunu kurar. Dönen SQL her zaman bir dizini ZORLAR (`INDEXED BY`): dizin yoksa (göç uygulanmamışsa) sorgu hata verir, 11M satırı sessizce taramaz.
 * - `daire` verilmişse: (daire_normal, esas_no) ya da (daire_normal, karar_no) dizini; diğer filtreler satır süzgecidir. Danıştay biriminin arşivdeki iki etiketi de (`arsivEtiketleri`) aynı sorguda, iki
 *   dizin önekiyle aranır; ikinci önek küçüktür (en çok 5.351 künye), okuma tahmini değişmez.
 * - `daire` yoksa: (source, karar_tarihi) dizini; `source` verilmemişse `kaynaklar` (o da yoksa beş korpus kaynağının hepsi) taranır. İKİ tarih ucu da şarttır; esas/karar numarası da verilmişse aralık
 *   en çok `SOGUK_DAIRESIZ_ARALIK_GUN` gündür (numara dizinsiz süzülür).
 * Sonuç hiçbir satır dönemeyecekse `null` (SQL çalıştırılmaz): `daire` anahtara indirgenemiyorsa (örn. yalnız noktalama) ya da `tarih_bas > tarih_bit`.
 * `okumaTahmini`: sorgunun D1 okunan satır kotasından ön ayrılacak satır sayısı (`okuma-kotasi.ts`). TÜM biçimler ölçülür (SEC-2: dizin önekinin taramayı sınırlamadığı hiçbir yol sayaçsız kalmaz); sayaca GERÇEK `rows_read`
 * yazılır, tahmin yalnız ayırma kapısıdır. Biçime göre (bkz. `tipler.ts`): dairesiz esas/karar penceresi PENCERE; daire + dizinsiz süzgeç (tarih/kaynak) DAIRE; geri kalanı (daire + numara nokta araması, yalnız daire,
 * tarih aralığı ± kaynak: `LIMIT` dönene dek) KUCUK.
 * @throws {SogukSorguHatasi} Filtre boş, bir alan `SOGUK_FILTRE_AZAMI_KARAKTER`'den uzun, dizin kullanamayan bir birleşim, geçersiz tarih ya da sınır.
 * @internal Testler `EXPLAIN QUERY PLAN` için aynı SQL'i kullanır.
 */
export function sogukSorguKur(f: SogukKunyeFiltresi, sinir: number): { sql: string; bag: Array<string | number>; okumaTahmini: number } | null {
  if (!Number.isInteger(sinir) || sinir < 1) throw new SogukSorguHatasi("sinir_gecersiz");
  const limit = Math.min(sinir, SOGUK_SINIR_AZAMI);
  const ham = doluMetin(f.daire);
  const esas = doluMetin(f.esas_no);
  const karar = doluMetin(f.karar_no);
  const kaynak = doluMetin(f.source);
  const bas = doluMetin(f.tarih_bas);
  const bit = doluMetin(f.tarih_bit);
  if (ham === undefined && esas === undefined && karar === undefined && kaynak === undefined && bas === undefined && bit === undefined) throw new SogukSorguHatasi("bos_filtre");
  for (const alan of [ham, esas, karar, kaynak, bas, bit]) if (alan !== undefined && cokUzunMu(alan)) throw new SogukSorguHatasi("alan_cok_uzun");
  for (const t of [bas, bit]) if (t !== undefined && !Tarih.safeParse(t).success) throw new SogukSorguHatasi("tarih_gecersiz");

  const daireler = ham === undefined ? undefined : arsivEtiketleri(ham).map(daireNormal);
  if (daireler?.[0] === "") return null; // anahtara indirgenemeyen ad hiçbir şeyle eşleşemez (`daire_normal = ''` boş adlı kayıtları getirirdi)

  const kosul: string[] = [];
  const bag: Array<string | number> = [];
  const ekle = (sql: (n: string) => string, deger: string): void => {
    bag.push(deger);
    kosul.push(sql(`?${bag.length}`));
  };

  let dizin: "kunye_daire_esas" | "kunye_daire_karar" | "kunye_tarih";
  if (daireler !== undefined) {
    dizin = esas === undefined && karar !== undefined ? "kunye_daire_karar" : "kunye_daire_esas";
    bag.push(...daireler);
    kosul.push(daireler.length === 1 ? "daire_normal = ?1" : "daire_normal IN (?1, ?2)");
  } else {
    if (bas === undefined || bit === undefined) throw new SogukSorguHatasi("dizin_yok");
    if ((esas !== undefined || karar !== undefined) && gunSayisi(bit) - gunSayisi(bas) > SOGUK_DAIRESIZ_ARALIK_GUN) throw new SogukSorguHatasi("tarih_araligi_genis");
    dizin = "kunye_tarih";
  }
  if (bas !== undefined && bit !== undefined && bas > bit) return null;

  if (kaynak !== undefined) ekle((p) => `source = ${p}`, kaynak);
  else if (daireler === undefined) {
    const yer: string[] = [];
    for (const k of f.kaynaklar ?? KORPUS_KAYNAKLARI) {
      bag.push(k);
      yer.push(`?${bag.length}`);
    }
    kosul.push(`source IN (${yer.join(", ")})`);
  }
  if (esas !== undefined) ekle((p) => `esas_no = ${p}`, numaraNormal(esas));
  if (karar !== undefined) ekle((p) => `karar_no = ${p}`, numaraNormal(karar));
  if (bas !== undefined) ekle((p) => `karar_tarihi >= ${p}`, bas);
  if (bit !== undefined) ekle((p) => `karar_tarihi <= ${p}`, bit);
  bag.push(limit);
  const numara = esas !== undefined || karar !== undefined;
  const okumaTahmini =
    daireler === undefined
      ? numara
        ? D1_OKUMA_TAHMINI_SOGUK_PENCERE // numara dizinsiz süzülür: penceredeki bütün künyeler
        : D1_OKUMA_TAHMINI_SOGUK_KUCUK // (source, karar_tarihi) dizini iki uçlu aralığı tam sınırlar
      : numara
        ? D1_OKUMA_TAHMINI_SOGUK_KUCUK // (daire_normal, esas_no | karar_no) dizini nokta araması
        : kaynak !== undefined || bas !== undefined || bit !== undefined
          ? D1_OKUMA_TAHMINI_SOGUK_DAIRE // daire öneki taranır, tarih/kaynak süzgeci dizinsiz
          : D1_OKUMA_TAHMINI_SOGUK_KUCUK; // yalnız daire: ilk `LIMIT` künye
  return { sql: `SELECT ${KUNYE_SUTUNLARI} FROM kunye INDEXED BY ${dizin} WHERE ${kosul.join(" AND ")} LIMIT ?${bag.length}`, bag, okumaTahmini };
}

/** `sogukKunyeAra` bu filtreyle çalışır mı (geçersiz tarih/boş filtre dahil `false`). Çağıran, `false` ise soğuk kolu atlar. */
export function sogukSorguDestekleniyorMu(f: SogukKunyeFiltresi): boolean {
  try {
    sogukSorguKur(f, 1);
    return true;
  } catch (hata) {
    if (hata instanceof SogukSorguHatasi) return false;
    throw hata;
  }
}

/**
 * Soğuk künye dizininde arar (D1 `arsiv_soguk`). Sıra dizin sırasıdır (sıralama ek yazma/sıralama yükü getirir); `sinir` 1–`SOGUK_SINIR_AZAMI` arasına kırpılır.
 * Dizin kullanamayan filtre birleşimi `SogukSorguHatasi` verir (`sogukSorguDestekleniyorMu` ile önceden sorulur); D1 hataları olduğu gibi yayılır.
 * Her sorgu D1 okunan satır kotasına bağlıdır (`okumaTahmini`; SEC-2): sayaç doluysa `OkumaKotasiDolu` fırlar ve soğuk D1'e HİÇ gidilmez.
 * (`sogukKunyeGetir`, `corpus_id` birincil anahtarıyla TEK satır okur: ölçülmez.)
 */
export async function sogukKunyeAra(ab: ArsivBaglami, f: SogukKunyeFiltresi, sinir: number): Promise<SogukKunye[]> {
  const sorgu = sogukSorguKur(f, sinir);
  if (sorgu === null) return [];
  const calistir = (): Promise<D1Result<SogukKunye>> =>
    ab.env.ARSIV_SOGUK.prepare(sorgu.sql)
      .bind(...sorgu.bag)
      .all<SogukKunye>();
  const sonuc = await okumaKotasiyla(ab, sorgu.okumaTahmini, calistir);
  return sonuc.results;
}

/** `corpus_id`'ye göre tek künye (birincil anahtar); yoksa `null`. */
export async function sogukKunyeGetir(ab: ArsivBaglami, corpusId: string): Promise<SogukKunye | null> {
  if (typeof corpusId !== "string" || corpusId === "") return null;
  return await ab.env.ARSIV_SOGUK.prepare(`SELECT ${KUNYE_SUTUNLARI} FROM kunye WHERE corpus_id = ?1`).bind(corpusId).first<SogukKunye>();
}

// --- metin ------------------------------------------------------------------------------------------------------

/**
 * Künyenin gösterdiği gzip üyesini R2'den TEK aralık okumasıyla (`get(paket, { range: { offset, length } })`) alır ve açar. Paketin kalanı okunmaz. Metnin `raw_sha256`'sını DOĞRULAMAZ (bkz. `sogukKarariGetir`).
 * Hatalar `ArsivPaketHatasi`: künye aralığı geçersiz ya da paketin dışında, okunan bayt sayısı `uzunluk`'a uymuyor ya da üye bozuk → `ayristirma`/`arsiv_paket`;
 * paket nesnesi yok → `indeks_yok`/`arsiv_paket_yok`; R2 hatası → `baglanti_kesildi`/`arsiv_paket_r2`.
 */
export async function sogukMetinGetir(ab: ArsivBaglami, k: SogukKunye): Promise<string> {
  const { paket, ofset, uzunluk } = k;
  if (typeof paket !== "string" || paket === "" || !Number.isSafeInteger(ofset) || ofset < 0 || !Number.isSafeInteger(uzunluk) || uzunluk < 1 || uzunluk > UYE_AZAMI_BAYT) {
    throw new ArsivPaketHatasi("ayristirma", "arsiv_paket");
  }
  const kova = ab.env.ARSIV_PAKET;
  let bayt: Uint8Array;
  try {
    const nesne = await kova.get(paket, { range: { offset: ofset, length: uzunluk } });
    if (nesne === null) throw new ArsivPaketHatasi("indeks_yok", "arsiv_paket_yok");
    bayt = new Uint8Array(await nesne.arrayBuffer());
  } catch (hata) {
    if (hata instanceof ArsivPaketHatasi) throw hata;
    throw await r2HatasiniSiniflandir(kova, paket, ofset, uzunluk);
  }
  if (bayt.byteLength !== uzunluk) throw new ArsivPaketHatasi("ayristirma", "arsiv_paket");
  const metin = await uyeCoz(bayt);
  // Geçerli ama boş üye, künye uzunluğu > 0 diyorsa başka bir adrese kaymıştır (Task 7 Minor 1). Tam bütünlük denetimi (`raw_sha256`) çağıranındır: `sogukKarariGetir`, korpus içe aktarma.
  if (metin === "" && k.metin_uzunlugu > 0) throw new ArsivPaketHatasi("ayristirma", "arsiv_paket");
  return metin;
}

/** `get` fırlattı: nesne yok mu, aralık nesnenin dışında mı (künye tutarsız), yoksa R2 geçici hata mı? (Yalnız hata yolunda bir `head` ek çağrısı.) */
async function r2HatasiniSiniflandir(kova: R2Bucket, paket: string, ofset: number, uzunluk: number): Promise<ArsivPaketHatasi> {
  try {
    const bilgi = await kova.head(paket);
    if (bilgi === null) return new ArsivPaketHatasi("indeks_yok", "arsiv_paket_yok");
    if (ofset + uzunluk > bilgi.size) return new ArsivPaketHatasi("ayristirma", "arsiv_paket");
  } catch {
    // head de başarısız: R2 geçici olarak yanıt vermiyor
  }
  return new ArsivPaketHatasi("baglanti_kesildi", "arsiv_paket_r2");
}

/** `sogukKarariGetir` seçenekleri. */
export type SogukGetirSecenekleri = {
  /**
   * Okunan kararı sıcak katmana alır (`arsiv/karar-kolu.ts` `sogukSicagaAl`: `belgeYaz(... kaynak_kolu: "arsiv_soguk", tamlik: "tam", ham_sha256: raw_sha256)` ile bağlar). ARKA PLANDA çalışır: sonuç beklenmez, hata yutulur ve
   * yalnız `corpus_id` ile günlüğe yazılır (metin asla).
   */
  sicagaAl?: (k: SogukKunye, metin: string) => Promise<void>;
  /** Arka plan işini yaşatır (Workers'ta `ctx.waitUntil.bind(ctx)`; kapıda `FederasyonBaglami.arkaPlan`); verilmezse söz beklenmeden bırakılır. Verilen söz asla reddedilmez. */
  arkaPlan?: (is: Promise<void>) => void;
};

/**
 * `corpus_id`'li soğuk kararı (künye + metin) getirir; künye yoksa `null` (yokluk kanıtı DEĞİLDİR). Metin okuma hataları `ArsivPaketHatasi` olarak yayılır
 * (çağıran `kaynak_erisilemedi(arsiv)` der ve canlı kaynağa düşebilir); D1 hataları olduğu gibi yayılır.
 *
 * BÜTÜNLÜK (Görev 12a ek 4). Okunan metnin SHA-256'sı (UTF-8 baytları) künyenin `raw_sha256`'sına eşit olmalıdır; değilse üye başka bir kararındır ya da paket künyelerden sonra değişmiştir:
 * `ArsivPaketHatasi("ayristirma", "arsiv_paket")` (sabit ileti) fırlar ve `sicagaAl` ÇAĞRILMAZ (bozuk metin sıcağa girmez). Bu bir ARŞİV bozulmasıdır, kaynak (canlı site) biçim kayması DEĞİLDİR: çağıran onu
 * `kaynak_erisilemedi(arsiv)` diye sunar ve kaynak sağlığı/kanarya sayaçlarına katmaz (`ayristirma` sebebi canlı ayrıştırma kaymasıyla ortak ad olduğundan çağıran `arsiv` kaynağıyla etiketler).
 * `sicagaAl` bağlandığında `belgeYaz` `ham_sha256` olarak `kunye.raw_sha256` verir: özdeş yeniden okumalar `atlandi` olur (D1 yazma kotası harcanmaz).
 */
export async function sogukKarariGetir(ab: ArsivBaglami, corpusId: string, g?: SogukGetirSecenekleri): Promise<{ kunye: SogukKunye; metin: string } | null> {
  const kunye = await sogukKunyeGetir(ab, corpusId);
  if (kunye === null) return null;
  const metin = await sogukMetinGetir(ab, kunye);
  if ((await sha256Hex(metin)) !== kunye.raw_sha256) throw new ArsivPaketHatasi("ayristirma", "arsiv_paket");
  const sicagaAl = g?.sicagaAl;
  if (sicagaAl !== undefined) {
    const is = (async (): Promise<void> => {
      try {
        await sicagaAl(kunye, metin);
      } catch {
        // Hata yutulur; ileti metin taşıyabileceğinden yalnız kimlik yazılır.
        console.error(JSON.stringify({ zaman: istanbulZamani(), olay: "soguk_sicaga_alma_hatasi", corpus_id: kunye.corpus_id }));
      }
    })();
    try {
      g?.arkaPlan?.(is);
    } catch {
      // arka plan kaydı (waitUntil) başarısız olursa iş yine de beklenmeden sürer
    }
  }
  return { kunye, metin };
}

// --- künye → zarf -----------------------------------------------------------------------------------------------

/** Korpus `document_id`'sinin kaynakta açılıp açılmadığı ölçülemedi (`docs/olcum/arsiv-gorev0-2026-12.md` §9): her kaynak için resmî ARAMA SAYFASI. */
export type LinkKurali = "bedesten" | "arama_sayfasi";
export const KORPUS_LINK_KURALI: Readonly<Record<KorpusKaynagi, LinkKurali>> = Object.freeze({
  yargitay: "arama_sayfasi",
  danistay: "arama_sayfasi",
  emsal: "arama_sayfasi",
  aym_norm: "arama_sayfasi",
  aym_bb: "arama_sayfasi",
});

/** Bedesten içtihat sayfaları (`bedesten.ts` `RESMI_LINK_SABLONU` = `<bu adres>/{document_id}`) ve AYM Kararlar Bilgi Bankası (`aym.ts` `TABAN_URL`). */
export const BEDESTEN_ICTIHAT_ADRESI = "https://mevzuat.adalet.gov.tr/ictihat";
export const AYM_KARARLAR_ADRESI = "https://kararlarbilgibankasi.anayasa.gov.tr/";
export const KORPUS_ARAMA_SAYFASI: Readonly<Record<KorpusKaynagi, string>> = Object.freeze({
  yargitay: BEDESTEN_ICTIHAT_ADRESI,
  danistay: BEDESTEN_ICTIHAT_ADRESI,
  emsal: BEDESTEN_ICTIHAT_ADRESI,
  aym_norm: AYM_KARARLAR_ADRESI,
  aym_bb: AYM_KARARLAR_ADRESI,
});

/** `resmi_link` ne tür bir bağlantı (spec §5.7): tanım `src/tipler.ts`tedir (`Kunye.resmi_link_turu`). */
export type { ResmiLinkTuru } from "../tipler";

/** Korpus kaynağının künye `tur` değeri. */
export const KAYNAK_TURU: Readonly<Record<KorpusKaynagi, string>> = Object.freeze({
  yargitay: "YARGITAY",
  danistay: "DANISTAYKARAR",
  emsal: "EMSAL",
  aym_norm: "AYM_NORM",
  aym_bb: "AYM_BIREYSEL",
});

/**
 * Korpus belge kimliğinin (`corpus_id`nin `<kaynak>:` sonrası) kabul edilen biçimi: harf/rakam ve `. _ : ~ + -`, en çok 200 karakter (`karar_getir` `kimlik` sınırı 256 − `korpus:<kaynak>:` öneki).
 * `karar-kolu.ts` `korpusKimligiCoz` (`karar_getir` girişi) bu deseni kullanır ve `arsivKararAra` desene uymayan kimlikli korpus künyesini LİSTELEMEZ (`arsiv_kolu_hata/kunye` uyarısı): `karar_ara`nın listelediği her `korpus:`
 * kimliği `karar_getir`le açılabilir. `korpusKunyesi` kendisi her kimlik için künye üretir (URL'ye kaçışlanarak girer; eski sözleşme): eleme listeleme noktasındadır.
 */
export const KORPUS_BELGE_KIMLIGI_KALIBI = /^[\p{L}\p{N}._:~+-]{1,200}$/u;

const korpusKaynagiMi = (s: string): s is KorpusKaynagi => (KORPUS_KAYNAKLARI as readonly string[]).includes(s);

/**
 * Soğuk künyeyi `Kunye` zarf tipine çevirir.
 * - `kimlik = "korpus:" + corpus_id` (`corpus_id` = `<source>:<document_id>`), `kaynak = "korpus"` (canlı kaynaklardan ayırt edilir: P7 kaynak sırası).
 * - `resmi_link` `linkKurali`na göre (varsayılan `KORPUS_LINK_KURALI[source]`): `bedesten` ise `https://mevzuat.adalet.gov.tr/ictihat/<document_id>` (yalnız yargitay/danistay/emsal;
 *   AYM için her zaman arama sayfası), `arama_sayfasi` ise kaynağın resmî arama sayfası. Bunu `Kunye.resmi_link_turu` söyler (Görev 12a ek 3: ayrı dönüş alanı yok, tek alan).
 *   `kaynak_kolu`/`alinma_zamani`/`tamlik` YAZILMAZ: bunlar sunum bilgisidir (çağıran koyar); künye sıcağa da yazıldığından burada kalıcı olan yalnız `resmi_link_turu`dur.
 * - `tr_uri` canlı künyeyle AYNI üreticiden gelir (`kunyedenUri`); üretilemiyorsa (`emsal`, eksik numara…) `null`: adres tahmin edilmez.
 * - Geçersiz `karar_tarihi` `null` olur (korpus ham veri).
 * @throws {RangeError} `source` beş korpus kaynağından biri değilse.
 */
export function korpusKunyesi(k: SogukKunye, linkKurali?: LinkKurali): Kunye {
  if (!korpusKaynagiMi(k.source)) throw new RangeError("korpus_kaynagi_bilinmiyor");
  const kaynak = k.source;
  const kural = linkKurali ?? KORPUS_LINK_KURALI[kaynak];
  const belgeKimligi = k.corpus_id.startsWith(`${kaynak}:`) ? k.corpus_id.slice(kaynak.length + 1) : "";
  const belgeLinki = kural === "bedesten" && belgeKimligi !== "" && !kaynak.startsWith("aym_");
  const temiz = (s: string | null): string | null => (s === null ? null : gorunmezsiz(s));
  const ad = doluMetin(temiz(k.daire)) ?? null;

  // yargitay/danistay: `daire` = korpusun `court` alanı (daire/kurul). emsal: `court` mahkemenin tam adıdır (`daire` yok). aym_*: `court` AYM bölümü ya da genel kurul (norm denetiminde boş olabilir).
  const taslak = {
    tip: "karar" as const,
    kaynak: "korpus",
    kimlik: `korpus:${k.corpus_id}`,
    tur: KAYNAK_TURU[kaynak],
    mahkeme: kaynak === "yargitay" ? "Yargıtay" : kaynak === "danistay" ? "Danıştay" : kaynak === "emsal" ? (ad ?? "Emsal") : "Anayasa Mahkemesi",
    daire: kaynak === "emsal" ? null : ad,
    esas_no: temiz(k.esas_no),
    karar_no: temiz(k.karar_no),
    karar_tarihi: k.karar_tarihi !== null && Tarih.safeParse(k.karar_tarihi).success ? k.karar_tarihi : null,
    resmi_link: belgeLinki ? `${BEDESTEN_ICTIHAT_ADRESI}/${encodeURIComponent(belgeKimligi)}` : KORPUS_ARAMA_SAYFASI[kaynak],
    tr_uri: null,
  };
  const geciciKunye = Kunye.parse(taslak);
  return Kunye.parse({ ...geciciKunye, tr_uri: kunyedenUri(geciciKunye), resmi_link_turu: belgeLinki ? "belge" : "arama_sayfasi" });
}
