// Sıcak depo (Görev 5): belge ve parçaları `arsiv_sicak` D1'ine yazar/okur. Maskeleme, parçalama, normalleştirme, dedupe, tamlık ve harcama tavanları BURADA uygulanır.
//
// Yazma hattı (`belgeYaz`), sırayla:
//   1. Metin satırlara hazırlanır (`satirlaraHazirla`), kişisel veri maskelenir (`maskele`), `parcala` ile bölünür; her parça için `normal` ve `kok` üretilir. Metni olmayan belge `atlandi`.
//      Gövdesi resim olan PDF (`belge.uyarilar`da `govde_resim_olabilir`) da `tamlik: "kismi"` yazılır, girdi `tam` dese bile.
//      Parça tavanını aşan belge ya da `MAKS_METIN_KARAKTER`'den uzun metin KESİLİR, `tamlik: "kismi"` yazılır (kesik metin asla tam diye dönmez) ve sonuca `kesildi: true` konur.
//   2. `sicak_tavan` bayrağı (D1 depolama tavanı: sıcak + soğuk boyut, bkz. `sicakTavanDurumu`) kuruluysa `kota` döner, hiçbir şey yazılmaz.
//   3. Var olan kayıt okunur: aynı kimlik ya da (yalnız karar) aynı dedupe anahtarı (`tekillestirmeAnahtari`).
//   4. Karar (tablo aşağıda), sonra `d1_yazilan_satir` KOTASI YAZMADAN ÖNCE ayrılır (ayrılamazsa `kota`, hiçbir şey yazılmaz), sonra TEK `db.batch` (belge + parçalar atomik).
//   5. Yazımdan sonra: gerçek `meta.rows_written` tahmini aşmışsa fark sayaca ZORLA eklenir (yazılmış satır geri alınamaz: sayaç tavanı aşsa da eklenir, sonraki ayırmalar reddedilir);
//      `meta.size_after` + soğuk boyut ≥ `D1_DEPOLAMA_TAVANI_BAYT` ise `sicak_tavan` bayrağı kurulur. Bu iki adımdan biri başarısız olursa yazım korunur ve sonuca
//      `uyari: "tavan_denetimi_yapilamadi"` konur (çağıran bilir: sayaç ya da bayrak güncel olmayabilir).
//
// KİMLİK. Birincil anahtar `belgeKimligi(künye)`dir: künyeden üretilebiliyorsa `tr://` adresi (`kunyedenUri`), değilse künyenin kendi kimliği (`kaynak:id`). Künyenin kendi kimliği
// (`kunye.kimlik`) farklı olabilir: kayıt bir KAYNAK KAYDIDIR; aynı karar başka kaynaktan geldiğinde ikisi tek kayıtta toplanır.
//
// Karar tablosu (`durum`; `kimlik` = kayıtlı belgenin birincil anahtarı). "Aynı kayıt": kayıtlı künyenin kimliği = gelenin künye kimliği. Rekabet yalnız KARAR'da ve YALNIZ farklı kaynak
// kaydı arasında olur (mevzuat ve RG'de aynı birincil anahtarlı yeni okuma "aynı kayıt" gibi işlenir: en yeni yazılır).
//   aynı kayıt, kayıtlı `tam` + gelen `kismi`           → atlandi (tam asla kısmiyle ezilmez; istisna: aynı ham yeniden okundu ve gövdesinin resim olduğu görüldü → içerik aynıysa yalnız `tamlik` düzelir)
//   aynı kayıt, kayıtlı `alinma_zamani` gelenden YENİ      → atlandi (sırasız gelen eski okuma yeni kaydı ezmez; zamanlar UTC'ye çevrilip karşılaştırılır; istisna: kayıtlı kismi + gelen tam → yazılır)
//   aynı kayıt, kayıtlı `kismi` + gelen `kismi` ama daha az parça → atlandi (kısmi kayıt başka bir kısmiyle KÜÇÜLTÜLMEZ)
//   aynı kayıt, içerik aynı (ham_sha256, tamlik, parça sayısı, kökleyici, türün `ISLEME_SURUMU`) → atlandi; yalnız `alinma_zamani` ileri alınır (tekrar gelen kuyruk iletisi D1 yazma kotasını yakmaz)
//   aynı kayıt, diğer                                    → guncellendi (belge güncellenir, parçalar silinip yeniden yazılır; kismi → tam dahil)
//   karar, başka kaynak kaydı (aynı kimlik ya da anahtar) → kazanan: tam > kismi; eşitse maskelemeden SONRAKİ uzun metin; yine eşitse hazır açık veri (arsiv_soguk/arsiv_tohum) kaynaklı;
//                                                          yine eşitse kayıtlı olan. Gelen kazanırsa kayıt YERİNDE güncellenir (guncellendi), kaybederse yalnız es_kimlikler genişler (atlandi).
//                                                          İki durumda da BİRİNCİL ANAHTAR değişmez (vektör kimlikleri `kimlik#sira` olduğundan yetim vektör doğmaz).
//                                                          Kazanan ya da kaybeden, iki kaynağın `kaynak_veri`si BİRLEŞİR (bkz. `kaynakVeriBirlestir`): hiçbir kaynağın atfı/lisansı kaybolmaz.
//   hiçbiri                                              → yeni
//
// `es_kimlikler_json`: aynı kararın bilinen KAYNAK kimlikleri (künye kimlikleri; ilk sırada kayıtlı künyeninki). Tek kimlik varsa `[]`. `sicakBelgeGetir` künyenin `es_kimlikler`ini (künye kimliği hariç) buradan tamamlar.
// İstisna: `tr://aym/…` adresi karar numarası taşımaz; aynı numaralı iki AYRI AYM kararı da tek kayda düşer ve kimlikleri bu listede toplanır. Liste orada «aynı karar» demek değildir (`karar_getir` künyeleri
// karşılaştırır: `karar-kolu.ts` `aymKopyaEngeli`; künyede sunulurken süzülür: `sunulanEsKimlikler`) ama SÜTUN daraltılmaz: silinecek ham kopyaların klasörleri buradan bulunur (docs/kurulum.md §D.7); kimlik düşerse o
// kararın maskesiz kopyası gözden kaçar.
//
// Vektör hattı (`vektor.ts`) AYRIDIR: `belgeYaz` Workers AI'a ve Vectorize'a dokunmaz. `vektorle: true` belgeyi `vektor_bekliyor` (çağıran ya da gece Cron'u `vektorle` çağırır), `false` belgeyi
// `yalniz_fts` olarak yazar. Yeniden yazılan belgenin eski vektörleri (`belge.vektor_sayisi`) yerinde kalır; `vektorle` onları aynı kimliklerle değiştirir ve fazlasını siler.
// UYARI: `vektorle: false` ile yeniden yazılan, daha önce vektörlenmiş belgenin eski vektörleri kayıtlı kalır (sayaçta sayılır, `anlamAra` yalnız `tamam` belgeleri döndürür).
//
// Eşzamanlılık: bir belgenin yazımı tek atomik batch'tir; aynı dedupe anahtarına eşzamanlı iki yazım benzersizlik hatasıyla karşılaşırsa kaybeden baştan karar verir (kazananın kaydını görür).
// Aynı kimliğe eşzamanlı iki yazımda son yazan kazanır (kuyruk tüketicisi aynı belgeyi aynı anda işlemez; her iki batch'in kendi içi tutarlıdır).
//
// KÜNYE. `belge.kunye_json` künyenin serbest metin alanlarını (başlık, ad, mahkeme/daire adı) MASKELİ saklar (`kunyeMaskele`; R1 M-6); yapısal alanlar (kimlik, adres, numara, tarih) aynen kalır.
//
// Günlük: yalnız kimlik ve sayılar; metin, alıntı ve sorgu ASLA yazılmaz.

import { BUYUK_MADDE_ONEKI, MADDE_HARFI, MADDE_ONEKI, MADDE_TIRESI } from "../araclar/madde-ayikla";
import { gorunmezsiz } from "../gorunmez";
import { govdeEksikMi } from "../govde-resim";
import { Sonuc, istanbulZamani, type Belge, type Kunye } from "../tipler";
import { kunyedenUri } from "../tr-uri";
import { eskiSeriKanunuMu } from "./kanun-seri";
import { tekillestirmeAnahtari } from "../zarf";
import type { ArsivBaglami } from "./baglam";
import { kotaAyir, kotaEkle, type TavanGecersiz } from "./kota";
import { KOKLEYICI_SURUMU, kokMetin, maskele, normalMetin } from "./normal";
import { parcala, type ParcaTuru } from "./parcala";
import { D1_DEPOLAMA_TAVANI_BAYT, type IndeksDurumu, type KaynakKolu, type Tamlik } from "./tipler";

// --- genel tipler ---------------------------------------------------------------------------------------

export type BelgeYazGirdisi = {
  belge: Belge;
  /** Belgenin geldiği kaynak adı (`belge.kaynak`; örn. `yargitay`, `mevzuat_gov`, `korpus`). Boş olamaz. */
  kaynak: string;
  kaynak_kolu: KaynakKolu;
  tamlik: Tamlik;
  /**
   * KAYNAK GETİRME ZAMANI: belgenin kaynaktan alındığı an (kuyruğa girdiği ya da sıcağa yazıldığı an DEĞİL). Sırasız gelen yeniden yazımlarda hangi okumanın daha yeni olduğunu bu belirler
   * (daha eski bir getirme daha yeni bir kaydı ezmez). ISO 8601, ofsetli (`Z` ya da `±hh:mm`); farklı ofsetler UTC'ye çevrilerek karşılaştırılır ve UTC (`...Z`, ms) saklanır.
   * Geçersiz biçim `RangeError`.
   */
  alinma_zamani: string;
  /**
   * Kaynağa özgü ek bilgi (atıf, lisans, ...): METİN İÇERMEMELİDİR (maskelenmez) ve KARARLI olmalıdır (zaman damgası/sayaç taşımamalı: her farklı değer birleşime girer).
   * Aynı belge birden çok kaynaktan gelirse `belge.kaynak_veri` bunların birleşimidir: tek değer ise olduğu gibi, birden çoksa JSON DİZİSİ (bkz. `kaynakVeriBirlestir`).
   */
  kaynak_veri?: string;
  /** `true`: belge `vektor_bekliyor` yazılır (vektör sonradan). `false`: `yalniz_fts`. */
  vektorle: boolean;
};

export type BelgeYazDurumu = "yeni" | "guncellendi" | "atlandi" | "kota";
/** `kota` durumunun nedeni: `sicak_tavan` (D1 depolama tavanı bayrağı; kullanıcıya bildirilen uyarı adı) ya da `d1_yazma_kotasi` (aylık yazılan satır sayacı). */
export type BelgeYazUyarisi = "sicak_tavan" | "d1_yazma_kotasi" | "tavan_denetimi_yapilamadi";

export type BelgeYazSonucu = {
  /** Kayıtlı belgenin kimliği (birincil anahtar). Başka kaynak kaydıyla birleşen belgede gelen künye kimliğinden farklı olabilir (gelen kimlik `es_kimlikler`dedir). */
  kimlik: string;
  durum: BelgeYazDurumu;
  /** Bu çağrının D1'e yazdığı parça sayısı (hiçbir şey yazılmadıysa 0). */
  parca: number;
  /**
   * `durum: "kota"` iken nedeni (`sicak_tavan` | `d1_yazma_kotasi`). `tavan_denetimi_yapilamadi`: YAZIM YAPILDI (durum yeni/guncellendi/atlandi) ama yazım sonrası denetim
   * (D1 yazma sayacı mutabakatı ya da depolama bayrağı) başarısız oldu; sayaç gerçek kullanımın altında kalmış olabilir. Çağıran bunu uyarı olarak iletir.
   */
  uyari?: BelgeYazUyarisi;
  /** Metin kesildi (`MAKS_METIN_KARAKTER` ya da parça tavanı): belge `tamlik: "kismi"` yazıldı, girdi `tam` demiş olsa bile. Her durumda (atlandi/kota dahil) taşınır. */
  kesildi?: true;
};

/** Kullanıcıya bildirilen sıcak katman tavanı uyarısının adı (`tipler.ts` `BILINEN_UYARILAR`'a Görev 11'de girer). Vektör tavanı dolduğunda da aynı ad kullanılır. */
export const SICAK_TAVAN_UYARISI = "sicak_tavan" as const;

/** `sicak_tavan` bayrağının `is_durumu.ad`ı. */
export const SICAK_TAVAN_BAYRAGI = "sicak_tavan";

/**
 * Bir belgenin işlenecek en çok metni (UTF-16 kod birimi). `parcala` zaten en çok `BELGE_PARCA_AZAMI` parça verir; bu sınır Worker'ın tek çağrıdaki maskeleme/tarama/parçalama işini (CPU) sınırlar.
 * Aşan metin kesilir, belge `kismi` olur ve sonuç `kesildi: true` taşır.
 */
export const MAKS_METIN_KARAKTER = 4_000_000;

/**
 * Metin işleme hattının (maskeleme, satır hazırlığı, parçalama, normalleştirme) sürümü. Kökleyici sürümü (`KOKLEYICI_SURUMU`) gibi, "özdeş belge" kararına girer: sürüm değişince aynı `ham_sha256`li belge
 * yeniden işlenir (parçalar yeniden yazılır). `maskele`, `satirlaraHazirla`, `parcala` ya da `normalMetin` (`parca.normal` ve ondan türeyen `parca.kok` bu çıktıdır) çıktısını değiştiren HER değişiklikte bu sayı artırılır;
 * `KOKLEYICI_SURUMU` yalnız KÖKLEYİCİ (algoritma, ek tabloları ya da seçilen kökleyici) değişince artar, `normalMetin` değişikliği onu artırmaz. Kayıtlı sürümü olmayan (0) satırlar bir kez yeniden yazılır.
 * Geçmiş: 2 = `normalMetin` `N/M sayılı` düzeltmesi (`2023/567 sayılı` artık `kanun_567` üretmez). 3 = mevzuat parçaları (B5): parça tek madde isteğiyle aynı başlıkları tanır (`53_ç`, `mukerrer_28`),
 * cetvel, alıntı ve yabancı madde kanunun maddesi diye etiketlenmez. 4 (yalnız mevzuat) = maddenin kenar başlığı kendi maddesinin parçasında (`parcala`).
 * Sürüm TÜRE GÖRE ayrıdır: yalnız bir türün parçalarını değiştiren kural öbürlerini yeniden yazdırmaz (tek sayı olsaydı kanun parçalarındaki değişiklik, yeniden gelen her kararı aynı parçalarla bir daha yazdırır, D1 yazma ve
 * gömme kotasını yakardı). Bütün türleri etkileyen değişiklikte (`maskele`, `normalMetin`) üçü birden artırılır.
 */
export const ISLEME_SURUMU: Readonly<Record<ParcaTuru, number>> = { mevzuat: 4, karar: 3, rg: 3 };

/**
 * Soğuk veritabanının (`arsiv_soguk`) boyutunun `is_durumu` satırı: `deger_json = {"size_after": <bayt>}` (ice-aktarma/korpus.ts `SOGUK_BOYUT_ANAHTARI` ile aynı ad; Görev 8 yazar).
 * Sayı ya da `{ "bayt": n }` da kabul edilir. Yoksa ya da okunamıyorsa `SOGUK_PLAN_BAYT` varsayılır: bu bir PLANLAMA TAHMİNİDİR (kapalı başarısız DEĞİL); gerçek soğuk boyut plandan büyükse tavan gecikmeli uygulanır.
 */
export const SOGUK_BOYUT_SATIRI = "soguk_boyut_bayt";

/** Soğuk künye veritabanının planlanan boyutu (≈ 3,85 GB; tipler.ts `D1_DEPOLAMA_TAVANI_BAYT` açıklaması, rapor §8). Gerçek boyut bilinmiyorken sıcak tavanın hesabına girer. */
export const SOGUK_PLAN_BAYT = 3_850_000_000;

/** `ArsivIsabeti.alinti`nın en uzun hâli (kod noktası). */
export const ALINTI_AZAMI_KARAKTER = 400;

/** Parça başına tahmini D1 satırı (ölçüm: `parca` + `UNIQUE` dizini + FTS = 3, rapor §8). */
export const PARCA_SATIRI = 3;

/** `vektor_bekliyor` yazılan belgenin kısmi dizin girdisi (`belge_vektor_bekliyor`, göç 0004): belge başına +1 yazılmış satır. */
export const VEKTOR_DIZINI_SATIRI = 1;

/**
 * Künyeden birincil anahtar: `tr://` adresi üretilebiliyorsa o (`kunyedenUri`), değilse künyenin kimliği. 1960 öncesi kanunun adresi yoktur (`kanun-seri.ts`): kimliğiyle durur. Çağıranlar bir belgeyi künyesinden bulmak için kullanır
 * (örn. `karar_getir`: "yargitay:123" → künye önbelleği → bu işlev → `sicakBelgeGetir`).
 */
export function belgeKimligi(kunye: Sonuc): string {
  return (eskiSeriKanunuMu(kunye) ? null : kunyedenUri(kunye)) ?? ("kimlik" in kunye ? kunye.kimlik : "");
}

/** Karar numarasını TAŞIMAYAN adreslerin öneki (`tr-uri.ts` `aymUri`): aynı esas/başvuru numaralı ayrı kararlar aynı birincil anahtara düşer. */
export const AYM_ADRES_ONEKI = "tr://aym/";

/** Kimliğin ad uzayı (`aym:NormDenetimi:…` → `aym`, `korpus:aym_bb:…` → `korpus`). Aynı uzayda iki farklı kimlik iki ayrı kayıttır; uzaylar arasında kimlik karşılaştırılmaz. */
export const adUzayi = (kimlik: string): string => kimlik.split(":", 1)[0]!;

// --- metni hazırlama ------------------------------------------------------------------------------------

// Madde başlığı çekirdeği; önek listesi, harf ve tire kümesi başlığı tanıyan `araclar/madde-ayikla.ts`tendir (kopya liste geride kalıyordu: `MÜKERRER MADDE 28` düz `28` oluyordu).
const NUMARA = String.raw`[0-9]{1,6}(?:[ \t]*\/[ \t]*[${MADDE_HARFI}]{1,3})?`;
const BASLIK_CEKIRDEGI = String.raw`(?:(?:${MADDE_ONEKI})[ \t]+){0,2}(?:MADDE|Madde)[ \t]+${NUMARA}`;
// Markdown süslü başlık: `## MADDE 1 –`, `**MADDE 1 –** ...`, `**MADDE 1** – ...`, `__Madde 5/A –__ ...`, `> MADDE 2`. Süs atılır, çekirdek ve tire kalır.
const SUSLU_BASLIK_RE = new RegExp(
  String.raw`^[ \t]*(?:#{1,6}[ \t]+|>[ \t]*)?(?:(?:\*\*|__)[ \t]*)?(${BASLIK_CEKIRDEGI})(?:[ \t]*(?:\*\*|__))?(?:[ \t]*(${MADDE_TIRESI})(?:[ \t]*(?:\*\*|__))?)?`,
  "gm",
);
// Satırın ortasındaki BÜYÜK HARFLİ başlık (`... Amaç. MADDE 2 – ...`): tek satıra yapıştırılmış metin. Yalnız büyük harfli (`MADDE`, `EK MADDE`, `GEÇİCİ MADDE`) ve tireli başlıklar bölünür;
// küçük harfli `Madde 5 -` gövde içinde de geçebileceğinden dokunulmaz (o durumda madde sınırı kaybolur, metin kaybolmaz).
// Önekin kendisinden SONRAKİ boşlukta bölünmez (`(?<!...)`): başlık `EK MADDE 1 –`, `MÜKERRER MADDE 28 –` bir bütündür.
const SATIR_ICI_BASLIK_RE = new RegExp(
  String.raw`(?<=[^\s])(?<!(?<![\p{L}])(?:${BUYUK_MADDE_ONEKI}))[ \t]+(?=(?:(?:${BUYUK_MADDE_ONEKI})[ \t]+){0,2}MADDE[ \t]+${NUMARA}[ \t]*${MADDE_TIRESI})`,
  "gu",
);
const SATIR_SONU_RE = /\r\n?|[\u0085\u2028\u2029]/g;

/**
 * `parcala` için satır başı normalleştirmesi (parcala.ts: "çağıranlar kaynak metni parçalamadan önce satırlara ayırıp işaretlemeden arındırmalıdır"):
 *   - Satır sonları `\n` olur (`\r\n`, `\r`, NEL, U+2028, U+2029); NUL atılır (SQLite `LENGTH` NUL'da keser, FTS'e anlamsız).
 *   - Yalnız `mevzuat`: markdown süsü (`#`, `>`, `**`, `__`) madde başlığının çevresinden atılır; satır ortasında kalan BÜYÜK HARFLİ `MADDE n –` başlıkları yeni satıra alınır.
 * Saftır. `karar` ve `rg` için yalnız satır sonu/NUL normalleşir.
 */
export function satirlaraHazirla(metin: string, tur: ParcaTuru): string {
  let t = metin.replace(SATIR_SONU_RE, "\n").replaceAll("\u0000", "");
  if (tur === "mevzuat") {
    t = t.replace(SUSLU_BASLIK_RE, (_m, cekirdek: string, tire: string | undefined) => (tire === undefined ? cekirdek : `${cekirdek} ${tire}`));
    t = t.replace(SATIR_ICI_BASLIK_RE, "\n");
  }
  return t;
}

/** Kod noktası sayısı (SQLite `LENGTH` ile aynı ölçü; BMP dışı karakter 1 sayılır). */
export function karakterSayisi(s: string): number {
  let n = s.length;
  for (let i = 0; i < s.length - 1; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n--;
        i++;
      }
    }
  }
  return n;
}

/** Bir parçanın görüntü alıntısı: görünmez karakterler atılır, boşluklar tek boşluğa iner, kırpılır, en çok `ALINTI_AZAMI_KARAKTER` kod birimi (vekil çifti bölünmez). */
export function alintiYap(ham: string): string {
  const t = gorunmezsiz(ham).replace(/\s+/g, " ").trim();
  if (t.length <= ALINTI_AZAMI_KARAKTER) return t;
  let son = ALINTI_AZAMI_KARAKTER;
  const c = t.charCodeAt(son - 1);
  if (c >= 0xd800 && c <= 0xdbff) son--; // yüksek vekil son karakter olamaz
  return t.slice(0, son).trimEnd();
}

type HazirParca = { sira: number; madde_no: string | null; ham: string; normal: string; kok: string };

type Hazir = {
  tur: ParcaTuru;
  /** Birincil anahtar adayı (`belgeKimligi`). */
  kimlik: string;
  kunye: Sonuc & { kimlik: string };
  /** Yalnız karar için; `tekillestirmeAnahtari`. */
  anahtar: string | null;
  parcalar: HazirParca[];
  tamlik: Tamlik;
  /** Maskelenmiş parçaların kod noktası toplamı (dedupe'ta "uzun olan"ın ölçüsü; SQL `SUM(LENGTH(ham))` ile aynı). */
  uzunluk: number;
  /** Metin kesildi (karakter ya da parça tavanı): `tamlik` zorla `kismi`dir. */
  kesildi: boolean;
  /** `alinma_zamani`nın UTC karşılığı (`YYYY-MM-DDTHH:MM:SS.sssZ`; sabit genişlik: metin sıralaması zaman sıralamasıdır). */
  alinma: string;
};

const ZAMAN_BICIMI = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

/** Ofsetli ISO 8601 zamanı UTC (`...Z`, ms) yapar; biçim ya da tarih geçersizse `RangeError`. */
export function utcZamani(zaman: string): string {
  if (typeof zaman !== "string" || !ZAMAN_BICIMI.test(zaman)) throw new RangeError("belge_alinma_zamani_gecersiz");
  const t = Date.parse(zaman);
  if (!Number.isFinite(t)) throw new RangeError("belge_alinma_zamani_gecersiz");
  return new Date(t).toISOString();
}

function belgeTuru(k: Sonuc): ParcaTuru | null {
  return k.tip === "karar" || k.tip === "mevzuat" || k.tip === "rg" ? k.tip : null;
}

/**
 * Metin hazırlığı (saf): karakter tavanı (`MAKS_METIN_KARAKTER`), satır sonu/NUL normalleştirme, MASKELEME (parçalamadan ÖNCE ve bütün metin üzerinde: parçalar, normal ve kök hep maskeli metinden türer;
 * dedupe "uzun olan"ı da maskeden sonra ölçer) ve parçalama. Harf/rakam içermeyen ya da parçasız metin için `null`. `belgeYaz` ve `arsivMetni` aynı işlevi kullanır.
 */
function metniHazirla(metin: string, tur: ParcaTuru): { parcalar: ReturnType<typeof parcala>["parcalar"]; kesildi: boolean } | null {
  let kesildi = false;
  if (metin.length > MAKS_METIN_KARAKTER) {
    kesildi = true;
    metin = metin.slice(0, MAKS_METIN_KARAKTER);
  }
  const maskeli = maskele(satirlaraHazirla(metin, tur)).metin;
  if (!/[\p{L}\p{N}]/u.test(maskeli)) return null;
  const bolunmus = parcala(maskeli, tur);
  if (bolunmus.parcalar.length === 0) return null;
  return { parcalar: bolunmus.parcalar, kesildi: kesildi || bolunmus.kesildi };
}

/**
 * Bir kaynak metninin SICAK katmanda göründüğü hâl: maskeli parçaların `"\n\n"` ile birleşimi (`sicakBelgeGetir` `metin`iyle BİREBİR aynı kurulum). Soğuk katmandan okunan kararın kapıda bu biçimde
 * sunulması, aynı kararın soğuk ve (sıcağa alındıktan sonra) sıcak okumalarının aynı `metin` ve aynı `ham_sha256`'yı vermesini sağlar (`devam_imleci` bir ofset ve özet taşır; Görev 12a düzeltme turu 1, I1).
 * Görünmez karakterler PARÇALADIKTAN sonra atılır, sıcak okumadaki gibi: önce atılsaydı parça sınırları ve özet ayrılabilirdi.
 * `kesildi: true` ise sıcakta `kismi` yazılır (çağıran bu metni tam diye sunmamalıdır); metin boşsa `null`.
 */
export function arsivMetni(metin: string, tur: ParcaTuru): { metin: string; kesildi: boolean } | null {
  const h = metniHazirla(metin, tur);
  return h === null ? null : { metin: gorunmezsiz(h.parcalar.map((p) => p.ham).join("\n\n")), kesildi: h.kesildi };
}

/** Saf hazırlık. Metin yoksa `{ bos }`. Geçersiz girdi (künye yok/desteklenmiyor, boş kimlik/kaynak/zaman) `RangeError`. */
function hazirla(g: BelgeYazGirdisi): Hazir | { bos: true; kimlik: string } {
  const kunye = g.belge.kunye;
  if (kunye === null || kunye === undefined) throw new RangeError("belge_kunyesi_yok");
  const tur = belgeTuru(kunye);
  if (tur === null || !("kimlik" in kunye)) throw new RangeError("belge_kunyesi_desteklenmiyor");
  if (typeof g.kaynak !== "string" || g.kaynak === "") throw new RangeError("belge_kaynagi_gecersiz");
  const alinma = utcZamani(g.alinma_zamani);
  const kimlik = belgeKimligi(kunye);
  if (kimlik === "" || kimlik.length > 1024 || typeof kunye.kimlik !== "string" || kunye.kimlik === "") throw new RangeError("belge_kimligi_gecersiz");

  const hazirMetin = metniHazirla(typeof g.belge.metin === "string" ? g.belge.metin : "", tur);
  if (hazirMetin === null) return { bos: true, kimlik };
  const { kesildi } = hazirMetin;

  const parcalar = hazirMetin.parcalar.map((p) => {
    const normal = normalMetin(p.ham);
    return { sira: p.sira, madde_no: p.madde_no, ham: p.ham, normal, kok: kokMetin(normal) };
  });
  return {
    tur,
    kimlik,
    kunye: kunye as Sonuc & { kimlik: string },
    anahtar: kunye.tip === "karar" ? tekillestirmeAnahtari(kunye) : null,
    parcalar,
    tamlik: kesildi || govdeEksikMi(g.belge) ? "kismi" : g.tamlik,
    uzunluk: parcalar.reduce((t, p) => t + karakterSayisi(p.ham), 0),
    kesildi,
    alinma,
  };
}

// --- künye maskeleme ------------------------------------------------------------------------------------

/**
 * Künyenin SERBEST METİN alanlarını `maskele`'den geçirir (son inceleme R1 M-6): `belge.kunye_json` metinle aynı gizlilik kuralına tabidir (RG atama kararı başlıkları kişi adı/numarası taşıyabilir).
 * Maskelenenler: karar `mahkeme`, `daire`, `alt_mahkeme.ad`; mevzuat `ad`; RG `baslik`. DOKUNULMAYANLAR: kimlik, `tr_uri`, adresler (`resmi_link`, `url`), esas/karar/mevzuat/RG numaraları, tarihler ve sabit türler
 * (11 haneli bir belge numarası TCKN sağlamasına rastlayabilir: yapısal alan bozulmaz). Saftır (girdiyi değiştirmez), idempotenttir; metin alanı olmayan künye aynen döner.
 */
export function kunyeMaskele(k: Sonuc): Sonuc {
  const m = (s: string): string => maskele(s).metin;
  if (k.tip === "karar") return { ...k, mahkeme: m(k.mahkeme), daire: k.daire === null ? null : m(k.daire), alt_mahkeme: k.alt_mahkeme === null ? null : { ...k.alt_mahkeme, ad: m(k.alt_mahkeme.ad) } };
  if (k.tip === "mevzuat") return { ...k, ad: m(k.ad) };
  if (k.tip === "rg") return { ...k, baslik: m(k.baslik) };
  return k;
}

// --- günlük ---------------------------------------------------------------------------------------------

/** Yalnız kimlik ve sayı alanları (metin/alıntı/sorgu geçmez). */
export function gunluk(ab: ArsivBaglami, olay: string, alanlar: Record<string, string | number | boolean | null>): void {
  console.log(JSON.stringify({ zaman: istanbulZamani(ab.saat()), olay, ...alanlar }));
}

// --- sicak_tavan bayrağı --------------------------------------------------------------------------------

export type SicakTavanDurumu = {
  aktif: boolean;
  /** Bayrağın kurulduğu andaki SICAK veritabanı boyutu (bayrak yoksa ya da okunamıyorsa `null`). */
  size_after: number | null;
  /** Hesaba katılan soğuk veritabanı boyutu (bayt): `is_durumu.soguk_boyut_bayt`, yoksa/okunamıyorsa `SOGUK_PLAN_BAYT`. */
  soguk_bayt: number;
  /** `soguk_bayt` gerçek bir ölçümden mi geliyor (`false`: plan boyutu varsayıldı). */
  soguk_bilinen: boolean;
};

/** `is_durumu.soguk_boyut_bayt` değerinden soğuk boyutu: `{size_after}` | `{bayt}` | düz sayı; yoksa ya da geçersizse (sayı değil, negatif, bozuk JSON) plan boyutu. */
export function sogukBoyutuAyikla(deger_json: string | null | undefined): { bayt: number; bilinen: boolean } {
  if (typeof deger_json === "string") {
    try {
      const v: unknown = JSON.parse(deger_json);
      const aday = typeof v === "number" ? v : v !== null && typeof v === "object" ? ((v as { size_after?: unknown }).size_after ?? (v as { bayt?: unknown }).bayt) : undefined;
      if (typeof aday === "number" && Number.isFinite(aday) && aday >= 0) return { bayt: aday, bilinen: true };
    } catch {
      // bozuk JSON: plan boyutu
    }
  }
  return { bayt: SOGUK_PLAN_BAYT, bilinen: false };
}

async function sogukBoyutuOku(db: D1Database): Promise<{ bayt: number; bilinen: boolean }> {
  const satir = await db.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(SOGUK_BOYUT_SATIRI).first<{ deger_json: string }>();
  return sogukBoyutuAyikla(satir?.deger_json);
}

/**
 * D1 depolama tavanı bayrağı. Tavan (`D1_DEPOLAMA_TAVANI_BAYT`) sıcak + soğuk veritabanlarının TOPLAMI içindir. Bayrak, `meta.size_after` (sıcak) + soğuk boyut tavana ulaşınca kurulur ve o andaki SICAK boyutu taşır;
 * yalnız taşıdığı sıcak boyut + GÜNCEL soğuk boyut GÜNCEL tavanı hâlâ aşıyorsa AKTİFTİR (tavan sabiti yükselirse ya da soğuk boyut küçülürse bayrak kendiliğinden düşer; yoksa
 * `DELETE FROM is_durumu WHERE ad = 'sicak_tavan'` ile elle kaldırılır, örn. veri silindikten sonra). Okunamayan bayrak AKTİF sayılır (harcama sınırı: kapalı başarısız).
 * Soğuk boyut `is_durumu.soguk_boyut_bayt`tan okunur (Görev 8 yazar); yoksa/okunamıyorsa `SOGUK_PLAN_BAYT` varsayılır.
 */
export async function sicakTavanDurumu(db: D1Database): Promise<SicakTavanDurumu> {
  const satirlar = (await db.prepare("SELECT ad, deger_json FROM is_durumu WHERE ad IN (?1, ?2)").bind(SICAK_TAVAN_BAYRAGI, SOGUK_BOYUT_SATIRI).all<{ ad: string; deger_json: string }>()).results;
  const soguk = sogukBoyutuAyikla(satirlar.find((r) => r.ad === SOGUK_BOYUT_SATIRI)?.deger_json);
  const ortak = { soguk_bayt: soguk.bayt, soguk_bilinen: soguk.bilinen };
  const bayrak = satirlar.find((r) => r.ad === SICAK_TAVAN_BAYRAGI);
  if (bayrak === undefined) return { aktif: false, size_after: null, ...ortak };
  try {
    const boyut = (JSON.parse(bayrak.deger_json) as { size_after?: unknown } | null)?.size_after;
    if (typeof boyut !== "number" || !Number.isFinite(boyut)) return { aktif: true, size_after: null, ...ortak };
    return { aktif: boyut + soguk.bayt >= D1_DEPOLAMA_TAVANI_BAYT, size_after: boyut, ...ortak };
  } catch {
    return { aktif: true, size_after: null, ...ortak };
  }
}

/** SICAK veritabanının ölçülen boyutu (bayt): D1'in her sorguda döndürdüğü `meta.size_after`. Ölçülemezse `null`. */
async function sicakBoyutuOlc(db: D1Database): Promise<number | null> {
  const boyut = (await db.prepare("SELECT 1").run()).meta?.size_after;
  return typeof boyut === "number" && Number.isFinite(boyut) && boyut > 0 ? boyut : null;
}

/**
 * Sıcak + soğuk D1 toplamı (`D1_DEPOLAMA_TAVANI_BAYT`) şu an dolu mu: soğuk içe aktarma (`ice-aktarma/korpus.ts`) her satır grubundan ÖNCE sorar (son inceleme R1 M-4; eskiden yalnız sıcak
 * yazımlar tavana bakardı). Dolu sayılır: (a) `sicak_tavan` bayrağı aktifse (`sicakTavanDurumu`) ya da (b) ÖLÇÜLMÜŞ soğuk boyut (`is_durumu.soguk_boyut_bayt`) + ölçülen sıcak boyut tavana ulaştıysa.
 * Soğuk boyut hiç ölçülmemişse (`soguk_bilinen: false`; ilk grup) PLAN boyutu varsayımı içe aktarmayı DURDURMAZ; sıcak boyut ölçülemezse yalnız bayrak sayılır. Aşım payı en çok bir satır grubudur
 * (denetim gruplar arasındadır; bir grup onlarca MB yazar, tavanın altı ≥ 0,5 GB boştur).
 */
export async function depolamaTavaniDolu(db: D1Database): Promise<boolean> {
  const durum = await sicakTavanDurumu(db);
  if (durum.aktif) return true;
  if (!durum.soguk_bilinen) return false;
  const sicak = await sicakBoyutuOlc(db);
  return sicak !== null && sicak + durum.soguk_bayt >= D1_DEPOLAMA_TAVANI_BAYT;
}

async function sicakTavanKur(ab: ArsivBaglami, db: D1Database, sicakBayt: number, sogukBayt: number): Promise<void> {
  await db
    .prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme")
    .bind(SICAK_TAVAN_BAYRAGI, JSON.stringify({ size_after: sicakBayt, soguk_bayt: sogukBayt, tavan: D1_DEPOLAMA_TAVANI_BAYT }), istanbulZamani(ab.saat()))
    .run();
  gunluk(ab, "sicak_tavan_kuruldu", { size_after: sicakBayt, soguk_bayt: sogukBayt, tavan: D1_DEPOLAMA_TAVANI_BAYT });
}

// --- var olan kayıt -------------------------------------------------------------------------------------

type MevcutSatir = {
  kimlik: string;
  kunye_kimlik: string | null;
  tamlik: Tamlik;
  kaynak_kolu: KaynakKolu;
  ham_sha256: string | null;
  dedupe_anahtari: string | null;
  es_kimlikler_json: string;
  kokleyici: string;
  isleme_surumu: number;
  alinma_zamani: string;
  kaynak_veri: string | null;
  parca_sayisi: number;
};

const MEVCUT_SQL = `SELECT b.kimlik, json_extract(b.kunye_json, '$.kimlik') AS kunye_kimlik, b.tamlik, b.kaynak_kolu, b.ham_sha256, b.dedupe_anahtari, b.es_kimlikler_json, b.kokleyici, b.isleme_surumu,
  b.alinma_zamani, b.kaynak_veri, (SELECT COUNT(*) FROM parca p WHERE p.belge_kimlik = b.kimlik) AS parca_sayisi FROM belge b`;

/** Aynı kimlikli kayıt öncelikli; yoksa (karar) aynı dedupe anahtarlı başka kayıt. */
async function mevcutOku(db: D1Database, kimlik: string, anahtar: string | null): Promise<MevcutSatir | undefined> {
  const sorgu =
    anahtar === null
      ? db.prepare(`${MEVCUT_SQL} WHERE b.kimlik = ?1`).bind(kimlik)
      : db.prepare(`${MEVCUT_SQL} WHERE b.kimlik = ?1 OR b.dedupe_anahtari = ?2`).bind(kimlik, anahtar);
  const satirlar = (await sorgu.all<MevcutSatir>()).results;
  return satirlar.find((s) => s.kimlik === kimlik) ?? satirlar[0];
}

function kimlikListesi(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Sıra korunur, tekrarsız. */
const kimlikKumesi = (...listeler: ReadonlyArray<readonly string[]>): string[] => [...new Set(listeler.flat())];
/** Veritabanı sütunu: tek kimlik varsa `[]`. */
const kumeJson = (kume: readonly string[]): string => (kume.length > 1 ? JSON.stringify(kume) : "[]");

/**
 * Künyede SUNULAN eş kimlikler: aynı kararın öbür kimlikleri (künyenin kendi kimliği hariç). AYM adresinde aynı ad uzayından iki kimlik varsa kayda en az iki ayrı karar düşmüştür ve hangi kimliğin bu karara ait olduğu
 * bilinemez: liste boş sunulur (ajan öbür kararı tekrar sanıp atlamasın). Bir `aym:` ve bir `korpus:` kimliği olağan hâldir (canlı okuma + korpus kopyası), kalır.
 */
function sunulanEsKimlikler(adres: string, k: Kunye, sutun: readonly string[]): string[] {
  const kume = kimlikKumesi([k.kimlik], k.es_kimlikler, sutun);
  if (adres.startsWith(AYM_ADRES_ONEKI) && new Set(kume.map(adUzayi)).size < kume.length) return [];
  return kume.filter((x) => x !== k.kimlik);
}

/** Birleşimde tutulan en çok farklı `kaynak_veri` değeri (kararlı olmayan değerlerin sınırsız büyümesine karşı güvenlik; aşılırsa en eskiler düşer). */
const KAYNAK_VERI_AZAMI = 16;

/**
 * `kaynak_veri` sütunu aynı belgenin bilinen TÜM kaynak bilgilerinin birleşimidir (dedupe kazananı değişse ya da başka kaynaktan aynı karar gelse de hiçbir atıf/lisans kaybolmaz).
 * Her değer JSON olarak okunur (JSON değilse düz metin sayılır); dizi ise öğelerine açılır; farklı değerler (JSON eşitliğiyle) ilk görülme sırasıyla birleşir. TEK farklı değer varsa o değerin
 * ÖZGÜN metni olduğu gibi döner (tek kaynaklı belgelerin sütunu değişmez); iki ya da daha çoksa JSON DİZİSİ. Boş/`null` girdiler atlanır; hiç değer yoksa `null`. Saftır, aynı girdide aynı çıktıyı verir
 * (birleşim yeniden uygulandığında sütun değişmez).
 */
export function kaynakVeriBirlestir(...degerler: ReadonlyArray<string | null | undefined>): string | null {
  const ogeler: Array<{ anahtar: string; deger: unknown; ozgun: string }> = [];
  const gorulen = new Set<string>();
  for (const d of degerler) {
    if (d === null || d === undefined || d === "") continue;
    let v: unknown;
    try {
      v = JSON.parse(d);
    } catch {
      v = d;
    }
    for (const deger of Array.isArray(v) ? (v as unknown[]) : [v]) {
      const anahtar = JSON.stringify(deger);
      if (anahtar === undefined || gorulen.has(anahtar)) continue;
      gorulen.add(anahtar);
      ogeler.push({ anahtar, deger, ozgun: d });
    }
  }
  if (ogeler.length === 0) return null;
  if (ogeler.length === 1) return ogeler[0]!.ozgun;
  return JSON.stringify(ogeler.slice(-KAYNAK_VERI_AZAMI).map((o) => o.deger));
}

// --- yazma ----------------------------------------------------------------------------------------------

const BELGE_EKLE_SQL = `INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, ham_sha256, dedupe_anahtari, es_kimlikler_json, indeks_durumu, kokleyici, kaynak_veri, isleme_surumu)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`;
const BELGE_GUNCELLE_SQL = `UPDATE belge SET tur = ?2, kaynak = ?3, kaynak_kolu = ?4, kunye_json = ?5, tamlik = ?6, alinma_zamani = ?7, ham_sha256 = ?8, es_kimlikler_json = ?9,
  indeks_durumu = ?10, kokleyici = ?11, kaynak_veri = ?12, isleme_surumu = ?13 WHERE kimlik = ?1`;
// `dedupe_anahtari` yalnız DEĞİŞİRSE güncellenir: SET listesindeki dizinli sütun, değeri aynı olsa da dizin satırı yazdırır (D1 yazma kotası).
const BELGE_GUNCELLE_ANAHTARLI_SQL = `UPDATE belge SET tur = ?2, kaynak = ?3, kaynak_kolu = ?4, kunye_json = ?5, tamlik = ?6, alinma_zamani = ?7, ham_sha256 = ?8, es_kimlikler_json = ?9,
  indeks_durumu = ?10, kokleyici = ?11, kaynak_veri = ?12, isleme_surumu = ?13, dedupe_anahtari = ?14 WHERE kimlik = ?1`;
const PARCA_EKLE_SQL = "INSERT INTO parca (belge_kimlik, sira, madde_no, ham, normal, kok) VALUES (?1, ?2, ?3, ?4, ?5, ?6)";

function sonucToplami(sonuclar: readonly D1Result[], alan: "rows_written" | "size_after"): number {
  let t = 0;
  for (const s of sonuclar) {
    const d = s.meta?.[alan];
    if (typeof d === "number" && Number.isFinite(d)) t = alan === "size_after" ? Math.max(t, d) : t + d;
  }
  return t;
}

const benzersizlikHatasi = (e: unknown): boolean => e instanceof Error && /UNIQUE constraint failed/i.test(e.message);

/**
 * Bir belgeyi sıcak depoya yazar (bkz. dosya başı: hat, karar tablosu, kota ve tavanlar). Hiçbir koşulda metin günlüğe yazılmaz.
 * `tavanlar`: D1 yazma ayırmasının tavanı. Yalnız toplu içe aktarma verir (`korpus.ts`, kendi alt tavanı); kapı ve `mevzuat-tohum` vermez, koddaki tavana dek yazar.
 * @throws RangeError künye yok/desteklenmiyor (madde düğümü, doğrulama, sağlık), kaynak/zaman/kimlik geçersiz; D1 hataları (çağıran yeniden dener).
 */
export async function belgeYaz(ab: ArsivBaglami, g: BelgeYazGirdisi, tavanlar?: TavanGecersiz): Promise<BelgeYazSonucu> {
  const h = hazirla(g);
  if ("bos" in h) return { kimlik: h.kimlik, durum: "atlandi", parca: 0 };
  const db = ab.env.ARSIV_SICAK;
  /** Kesilen girdi her sonuçta bildirilir (belge `kismi` yazılır ya da yazılmazsa da çağıran bilir). */
  const bildir = (s: BelgeYazSonucu): BelgeYazSonucu => (h.kesildi ? { ...s, kesildi: true } : s);
  if ((await sicakTavanDurumu(db)).aktif) {
    gunluk(ab, "belge_yaz_kota", { kimlik: h.kimlik, uyari: SICAK_TAVAN_UYARISI });
    return bildir({ kimlik: h.kimlik, durum: "kota", parca: 0, uyari: SICAK_TAVAN_UYARISI });
  }
  for (let deneme = 0; ; deneme++) {
    try {
      // Son deneme anahtarsızdır (aşağıda).
      return bildir(await yaz(ab, db, g, deneme < 2 ? h : { ...h, anahtar: null }, tavanlar));
    } catch (e) {
      // İlk hata: aynı dedupe anahtarına eşzamanlı yazan başka bir çağrı önce kazandı; baştan karar ver (artık onun kaydını görürüz).
      // Hata sürüyorsa yarış yoktur: kaydın kendi satırı var, yeni anahtarı ise aynı kararın başka satırında (numarası ya da «-» numaralı kararın tarihi, öbür kopya yazıldıktan sonra geldi). Güncelleme düşmesin: kayıt
      // anahtarsız yazılır, iki satır kalır.
      if (deneme < 2 && benzersizlikHatasi(e)) continue;
      throw e;
    }
  }
}

async function yaz(ab: ArsivBaglami, db: D1Database, g: BelgeYazGirdisi, h: Hazir, tavanlar: TavanGecersiz | undefined): Promise<BelgeYazSonucu> {
  const simdi = ab.saat();
  const x = await mevcutOku(db, h.kimlik, h.anahtar);
  const indeksDurumu: IndeksDurumu = g.vektorle ? "vektor_bekliyor" : "yalniz_fts";
  const yeniEs = h.kunye.tip === "karar" ? h.kunye.es_kimlikler : [];
  // Aynı kararın bilinen kaynak kimlikleri: kayıtlı olanlar önce, sonra gelenin künye kimliği ve onun eş kimlikleri.
  const kume = kimlikKumesi(x === undefined ? [] : [x.kunye_kimlik ?? x.kimlik], x === undefined ? [] : kimlikListesi(x.es_kimlikler_json), [h.kunye.kimlik], yeniEs);
  // Bilinen tüm kaynakların `kaynak_veri` birleşimi (kayıtlı olan önce).
  const kaynakVeri = kaynakVeriBirlestir(x?.kaynak_veri, g.kaynak_veri);

  /** Bütün yazma yolları kotayı buradan ayırır: çağıranın tavanı hiçbirinde atlanmaz. */
  const satirAyir = (satir: number): Promise<boolean> => kotaAyir(db, "d1_yazilan_satir", satir, simdi, tavanlar);
  const kotaYok = (): BelgeYazSonucu => {
    gunluk(ab, "belge_yaz_kota", { kimlik: h.kimlik, uyari: "d1_yazma_kotasi" });
    return { kimlik: h.kimlik, durum: "kota", parca: 0, uyari: "d1_yazma_kotasi" };
  };
  /** Yazım sonrası denetim başarısızsa sonuca uyarı eklenir (yazım korunur). */
  const denetimle = (s: BelgeYazSonucu, denetimTamam: boolean): BelgeYazSonucu => (denetimTamam ? s : { ...s, uyari: "tavan_denetimi_yapilamadi" });
  const atlandi = (kimlik: string): BelgeYazSonucu => ({ kimlik, durum: "atlandi", parca: 0 });

  // Karar künyesinin `es_kimlikler` alanı künyenin KENDİ kimliği hariç tüm eş kimlikleri taşır (zarf.ts `kunyeleriTekillestir` ile aynı anlam).
  // Künye metin alanları da maskelenir (R1 M-6); kimlik/adres/numara alanları aynen. `h.kunye` (anahtar ve kimlik üretimi) maskesiz kalır.
  const kunyeJson = JSON.stringify(kunyeMaskele(h.kunye.tip === "karar" ? { ...h.kunye, es_kimlikler: kume.filter((k) => k !== h.kunye.kimlik) } : h.kunye));

  /** Tek batch: belge ekleme/güncelleme + (güncellemede) parça silme + parça ekleme. Kota yazmadan ÖNCE ayrılır. */
  const tamYaz = async (belgeDeyimi: D1PreparedStatement, eskiParca: number | null, kayitKimligi: string): Promise<BelgeYazSonucu> => {
    const durum = eskiParca === null ? "yeni" : "guncellendi";
    // Satır tahmini (ölçüm, rapor §8): parça 3, belge 2 (+ dedupe dizini 1); güncellemede silinen eski parçalar da yazılmış satırdır, belge güncellemesi 1.
    // `vektorle: true` belge `vektor_bekliyor` yazılır ve kısmi dizin `belge_vektor_bekliyor`a (migrations/arsiv_sicak/0004) bir girdi daha yazar: +1 (güncellemede de, dizinde zaten varsa 1 fazla ayrılır: temkinli yön).
    const tahmin =
      PARCA_SATIRI * (eskiParca ?? 0) + PARCA_SATIRI * h.parcalar.length + (eskiParca === null ? 2 + (h.anahtar === null ? 0 : 1) : 1) + (g.vektorle ? VEKTOR_DIZINI_SATIRI : 0);
    if (!(await satirAyir(tahmin))) return kotaYok();
    const ekle = db.prepare(PARCA_EKLE_SQL);
    const deyimler: D1PreparedStatement[] = [belgeDeyimi];
    if (eskiParca !== null) deyimler.push(db.prepare("DELETE FROM parca WHERE belge_kimlik = ?1").bind(kayitKimligi));
    for (const p of h.parcalar) deyimler.push(ekle.bind(kayitKimligi, p.sira, p.madde_no, p.ham, p.normal, p.kok));
    const sonuclar = await db.batch(deyimler);
    const denetimTamam = await yazimSonrasi(ab, db, simdi, sonuclar, tahmin, kayitKimligi);
    gunluk(ab, "belge_yazildi", { kimlik: kayitKimligi, durum, parca: h.parcalar.length, tamlik: h.tamlik, satir: sonucToplami(sonuclar, "rows_written"), denetim: denetimTamam });
    return denetimle({ kimlik: kayitKimligi, durum, parca: h.parcalar.length }, denetimTamam);
  };
  const guncelle = (kayit: MevcutSatir): D1PreparedStatement => {
    const deger = [kayit.kimlik, h.tur, g.kaynak, g.kaynak_kolu, kunyeJson, h.tamlik, h.alinma, g.belge.ham_sha256 ?? null, kumeJson(kume), indeksDurumu, KOKLEYICI_SURUMU, kaynakVeri, ISLEME_SURUMU[h.tur]];
    return kayit.dedupe_anahtari !== h.anahtar ? db.prepare(BELGE_GUNCELLE_ANAHTARLI_SQL).bind(...deger, h.anahtar) : db.prepare(BELGE_GUNCELLE_SQL).bind(...deger);
  };

  // Hiç kayıt yok: yeni belge.
  if (x === undefined) {
    const ekleBelge = db
      .prepare(BELGE_EKLE_SQL)
      .bind(h.kimlik, h.tur, g.kaynak, g.kaynak_kolu, kunyeJson, h.tamlik, h.alinma, g.belge.ham_sha256 ?? null, h.anahtar, kumeJson(kume), indeksDurumu, KOKLEYICI_SURUMU, kaynakVeri, ISLEME_SURUMU[h.tur]);
    return tamYaz(ekleBelge, null, h.kimlik);
  }

  // Karar, başka bir kaynak kaydıyla yarışıyor: kazananı seç.
  const baskaKayit = h.tur === "karar" && (x.kunye_kimlik ?? x.kimlik) !== h.kunye.kimlik;
  if (baskaKayit) {
    if (!(await gelenKazanir(db, x, h, g))) {
      // Kayıtlı belge kalır; yalnız eş kimlikler ve `kaynak_veri` birleşimi genişler (ikisi de değişmiyorsa hiçbir şey yazılmaz).
      if (kumeJson(kume) === x.es_kimlikler_json && kaynakVeri === x.kaynak_veri) return atlandi(x.kimlik);
      if (!(await satirAyir(1))) return kotaYok();
      const s = await db.prepare("UPDATE belge SET es_kimlikler_json = ?2, kaynak_veri = ?3 WHERE kimlik = ?1").bind(x.kimlik, kumeJson(kume), kaynakVeri).run();
      const denetimTamam = await yazimSonrasi(ab, db, simdi, [s], 1, x.kimlik);
      gunluk(ab, "belge_es_kimlik_eklendi", { kimlik: x.kimlik, es_sayisi: kume.length });
      return denetimle(atlandi(x.kimlik), denetimTamam);
    }
    return tamYaz(guncelle(x), x.parca_sayisi, x.kimlik);
  }

  // Aynı kayıt yeniden geldi. Aynı ham bu kez gövdesi resim diye okunduysa kayıtlı `tam` yanlıştır (saptamadan önce yazılmış): düzelir.
  const ayniHam = x.ham_sha256 !== null && x.ham_sha256 === (g.belge.ham_sha256 ?? null);
  if (x.tamlik === "tam" && h.tamlik === "kismi" && !(ayniHam && govdeEksikMi(g.belge))) return atlandi(x.kimlik);
  // Sırasız gelen eski okuma: kayıtlı belge gelenden daha YENİ bir getirmedir; ezilmez (zamanlar UTC sabit genişlikli metin: sıralama zaman sırasıdır).
  // İstisna: kayıtlı `kismi`yi gelen `tam` tamamlıyorsa (eksik metin tam metinle değişir) getirme zamanı bakılmaz; aksi hâlde eksik kayıt, daha yeni bir eksik okuma yüzünden sonsuza dek tamamlanamazdı.
  if (x.alinma_zamani > h.alinma && !(x.tamlik === "kismi" && h.tamlik === "tam")) return atlandi(x.kimlik);
  // Kısmi kayıt başka bir kısmiyle KÜÇÜLTÜLMEZ (daha az parçalı kısmi okuma, kayıtlı kısmiden daha eksiktir).
  if (x.tamlik === "kismi" && h.tamlik === "kismi" && h.parcalar.length < x.parca_sayisi) return atlandi(x.kimlik);
  // Buraya varan `tam` → `kismi` farkı yalnız gövdesi resim çıkan aynı hamdır: metin aynıdır, tek satırlık tamlık düzeltmesi yeter.
  const ozdes =
    ayniHam &&
    (x.tamlik === h.tamlik || h.tamlik === "kismi") &&
    x.kokleyici === KOKLEYICI_SURUMU &&
    x.isleme_surumu === ISLEME_SURUMU[h.tur] &&
    x.parca_sayisi === h.parcalar.length;
  if (ozdes) {
    // Aynı belge yeniden geldi (kuyruk yeniden denemesi ya da yeni okuma): yalnız taze zamanı (tamlığı ve `kaynak_veri` birleşimini) yaz, parçaları yeniden yazma.
    if (x.alinma_zamani < h.alinma || x.tamlik !== h.tamlik || kaynakVeri !== x.kaynak_veri) {
      if (!(await satirAyir(1))) return kotaYok();
      const s = await db
        .prepare("UPDATE belge SET alinma_zamani = MAX(alinma_zamani, ?2), kaynak_veri = ?3, tamlik = ?4 WHERE kimlik = ?1")
        .bind(x.kimlik, h.alinma, kaynakVeri, h.tamlik)
        .run();
      const denetimTamam = await yazimSonrasi(ab, db, simdi, [s], 1, x.kimlik);
      return denetimle(atlandi(x.kimlik), denetimTamam);
    }
    return atlandi(x.kimlik);
  }
  return tamYaz(guncelle(x), x.parca_sayisi, x.kimlik);
}

/** Dedupe: gelen belge kayıtlının yerini alır mı (bkz. dosya başı tablo). */
async function gelenKazanir(db: D1Database, mevcut: MevcutSatir, h: Hazir, g: BelgeYazGirdisi): Promise<boolean> {
  if (mevcut.tamlik !== h.tamlik) return h.tamlik === "tam"; // tam her zaman kismiyi yener
  const satir = await db.prepare("SELECT COALESCE(SUM(LENGTH(ham)), 0) AS uzunluk FROM parca WHERE belge_kimlik = ?1").bind(mevcut.kimlik).first<{ uzunluk: number }>();
  const eski = satir?.uzunluk ?? 0;
  if (h.uzunluk !== eski) return h.uzunluk > eski;
  const hazirVeri = (k: KaynakKolu): boolean => k === "arsiv_soguk" || k === "arsiv_tohum";
  return hazirVeri(g.kaynak_kolu) && !hazirVeri(mevcut.kaynak_kolu);
}

/**
 * Yazım bittikten sonra: gerçek `meta.rows_written` tahmini aşmışsa fark sayaca ZORLA eklenir (`kotaEkle`: tavana bakmaz); sıcak `meta.size_after` + soğuk boyut tavana ulaştıysa `sicak_tavan` bayrağı kurulur.
 * Yazım zaten yapıldığı için burada hata fırlatılmaz; iki adım da bağımsız denenir. Dönüş: ikisi de başarılıysa `true`; biri başarısızsa `false` (çağıran sonuca `tavan_denetimi_yapilamadi` koyar).
 */
async function yazimSonrasi(ab: ArsivBaglami, db: D1Database, simdi: Date, sonuclar: readonly D1Result[], tahmin: number, kimlik: string): Promise<boolean> {
  let tamam = true;
  const yazilan = sonucToplami(sonuclar, "rows_written");
  if (yazilan > tahmin) {
    try {
      await kotaEkle(db, "d1_yazilan_satir", yazilan - tahmin, simdi);
    } catch {
      tamam = false;
      gunluk(ab, "belge_yazim_sonrasi_hata", { kimlik, asama: "satir_sayaci", fark: yazilan - tahmin });
    }
  }
  const boyut = sonucToplami(sonuclar, "size_after");
  if (boyut > 0) {
    try {
      const soguk = await sogukBoyutuOku(db);
      if (boyut + soguk.bayt >= D1_DEPOLAMA_TAVANI_BAYT) await sicakTavanKur(ab, db, boyut, soguk.bayt);
    } catch {
      tamam = false;
      gunluk(ab, "belge_yazim_sonrasi_hata", { kimlik, asama: "tavan_bayragi" });
    }
  }
  return tamam;
}

// --- okuma ----------------------------------------------------------------------------------------------

/** `alinma_zamani`: kaynak getirme zamanı, UTC (`...Z`, ms; yazarken ofsetli girdi UTC'ye çevrilir). */
/** `kaynak`: metnin geldiği kaynak; künyeninkinden ayrılabilir (yönetmelik künyesi Bedesten'in, metni mevzuat.gov.tr'nin olabilir). */
export type SicakBelge = { kunye: Sonuc; metin: string; tamlik: Tamlik; kaynak: string; kaynak_kolu: KaynakKolu; alinma_zamani: string };

/**
 * Kimliği verilen belgeyi okur; yoksa (ya da künyesi bozuksa) `null`. `metin` parçaların (maskeli) `ham` değerlerinin `"\n\n"` ile birleşimidir: özgün metnin bire bir kopyası DEĞİL,
 * parçalama sınırlarını koruyan, görünmez karakterleri atılmış yeniden kurulumudur (`tamlik: "kismi"` ise eksiktir). Karar künyesinin `es_kimlikler` alanı sütundakilerle tamamlanır (`sunulanEsKimlikler`).
 * Kimlik yalnız BİRİNCİL ANAHTAR ile eşleşir (`belgeYaz` sonucundaki `kimlik`, ya da künyeden `belgeKimligi`); başka kaynak kaydıyla birleşen belge `es_kimlikler` kimliğiyle ARANAMAZ.
 */
export async function sicakBelgeGetir(ab: ArsivBaglami, kimlik: string): Promise<SicakBelge | null> {
  if (typeof kimlik !== "string" || kimlik === "") return null;
  const db = ab.env.ARSIV_SICAK;
  const [belge, parcalar] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT kunye_json, tamlik, kaynak, kaynak_kolu, alinma_zamani, es_kimlikler_json FROM belge WHERE kimlik = ?1").bind(kimlik),
    db.prepare("SELECT ham FROM parca WHERE belge_kimlik = ?1 ORDER BY sira").bind(kimlik),
  ]);
  const satir = belge?.results[0] as { kunye_json: string; tamlik: Tamlik; kaynak: string; kaynak_kolu: KaynakKolu; alinma_zamani: string; es_kimlikler_json: string } | undefined;
  if (satir === undefined) return null;
  let ham: unknown;
  try {
    ham = JSON.parse(gorunmezsiz(satir.kunye_json));
  } catch {
    ham = null;
  }
  const kunye = Sonuc.safeParse(ham);
  if (!kunye.success) {
    gunluk(ab, "sicak_belge_kunyesi_bozuk", { kimlik });
    return null;
  }
  const k = kunye.data;
  const sonuc: Sonuc = k.tip === "karar" ? { ...k, es_kimlikler: sunulanEsKimlikler(kimlik, k, kimlikListesi(satir.es_kimlikler_json)) } : k;
  return {
    kunye: sonuc,
    metin: gorunmezsiz((parcalar?.results ?? []).map((p) => String(p.ham)).join("\n\n")),
    kaynak: satir.kaynak,
    tamlik: satir.tamlik,
    kaynak_kolu: satir.kaynak_kolu,
    alinma_zamani: satir.alinma_zamani,
  };
}
