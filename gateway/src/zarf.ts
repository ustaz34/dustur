// Araç yanıtı zarfı (spec §6.1) — zod. Ortak tipler `tipler.ts` içindedir.
//
// Kurallar:
// - `kaynak_erisilemedi` ⇔ `sebep` dolu.
// - `kaynak_erisilemedi` ⇒ `sonuclar` ve `belgeler` boş (hata metni asla içerik olmaz).
// - `sonuc_yok` ⇒ `sonuclar` ve `belgeler` boş.
// - `sonuc_var` ⇒ `sonuclar` ya da `belgeler` boş değil.
// - `toplu_is` ⇒ `dokum` dolu; `belge_sirasi` `belgeler`de var olan bir yeri gösterir.
// - `dokum`da yarım ya da yapılamayan iş ⇒ `uyari`da `toplu_eksik`; yarım koşan satır sayısı `dokum.yarim`ı aşmaz.
// - Yapılamayan iş ya da nedeni `kayit_gelmedi` olmayan yarım satır ⇒ `kalanlar`da en az bir iş (kayıt vermeyen kaynağa aynı girdiyi yeniden sormak bir şey değiştirmez).
// - `yakin_maddeler` isteğe bağlıdır (yalnız `mevzuat_ara` konu aramasının 1. sayfası); boş liste yazılmaz, `kaynak_erisilemedi` iken bulunmaz.
//
// Federasyon birleştirmesi de burada durur (Task 14): `zarflariBirlestir`, `ajanIpucu`, `kapsamNotu` ve künye tekilleştirme.

import { z } from "zod";

import { bekciReddiNotu } from "./bekci-reddi";
import { arsivDaireAnahtari, esasNormal } from "./daire-normal";
import { slug } from "./tr-uri";
import { Ayrilmis, DayanakDurumu, DURUMLAR, IstanbulZamani, istanbulZamani, KAPSAM_NOTLARI, KapsamNotu, KararDagilimi, Sayac, Sebep, Sonuc, TopluDokum, YakinMadde, type KaynakSonucu } from "./tipler";

export { DURUMLAR };
export const AGENT_ACTION_HINTLERI = ["auto_proceed", "proceed_with_caveat", "require_human_review"] as const;
export const KAYNAK_DURUMLARI = ["tamam", "erisilemedi"] as const;
export const BELGE_ROLLERI = ["ana", "gerekce"] as const;

export const KaynakDurumu = z.strictObject({
  kaynak: z.string(),
  durum: z.enum(KAYNAK_DURUMLARI),
  sebep: Sebep.nullable().default(null),
  toplam: Sayac.nullable().default(null),
});
export type KaynakDurumu = z.infer<typeof KaynakDurumu>;

export const SorguYorumu = z.strictObject({
  terimler: z.array(z.string()).nullable().default(null),
  maddeler: z.array(z.string()).nullable().default(null),
  notlar: z.array(z.string()),
});
export type SorguYorumu = z.infer<typeof SorguYorumu>;

/**
 * Zarfta dönen belge. İsteğe bağlı iki alan (yoksa eski yanıt gibidir): `dayanak_durumu` yalnız `karar_getir`in ilk sayfasında, `karar_dagilimi` tek maddelik `mevzuat_getir`de;
 * `null` «bakılamadı ya da sayım yok» demektir, «değişiklik yok» ya da «karar yok» değil.
 */
export const BelgeGorunumu = z.strictObject({
  kunye: Sonuc.nullable().default(null),
  mime: z.string(),
  metin: z.string(),
  token_tahmini: Sayac,
  devam_imleci: z.string().nullable().default(null),
  rol: z.enum(BELGE_ROLLERI),
  dayanak_durumu: DayanakDurumu.nullable().optional(),
  karar_dagilimi: KararDagilimi.nullable().optional(),
});
export type BelgeGorunumu = z.infer<typeof BelgeGorunumu>;

/** `dokum` ve `kalanlar` yalnız `toplu_sorgu` yanıtındadır; öbür araçlarda yazılmaz. Alan sırası yanıttaki sıradır: istemci uzun yanıtın sonunu keserse `dokum` kalır. */
export const Zarf = z
  .strictObject({
    dokum: TopluDokum.optional(),
    durum: z.enum(DURUMLAR),
    sebep: Sebep.nullable().default(null),
    uyari: z.array(z.string()),
    kaynak: z.string(), // federasyonda virgüllü liste
    kaynaklar_durumu: z.array(KaynakDurumu),
    sorgu: z.record(z.string(), z.unknown()),
    sorgu_yorumu: SorguYorumu,
    toplam: Sayac.nullable(),
    kapsam_notu: KapsamNotu.nullable(),
    sonuclar: z.array(Sonuc),
    yakin_maddeler: z.array(YakinMadde).min(1).max(13).nullable().optional(),
    belgeler: z.array(BelgeGorunumu),
    agent_action_hint: z.enum(AGENT_ACTION_HINTLERI),
    olcum_zamani: IstanbulZamani,
    ...Ayrilmis,
    /** Yapılamayan ve yarım kalan işler, `toplu_sorgu` girdisi biçiminde: aynen yeniden gönderilir. `null`: yapılacak iş kalmadı. */
    kalanlar: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .superRefine((zarf, ctx) => {
    if (zarf.durum === "kaynak_erisilemedi") {
      if (zarf.sebep === null) {
        ctx.addIssue({ code: "custom", message: "durum=kaynak_erisilemedi için sebep zorunludur", path: ["sebep"] });
      }
    } else if (zarf.sebep !== null) {
      ctx.addIssue({ code: "custom", message: "sebep yalnız durum=kaynak_erisilemedi iken bulunur", path: ["sebep"] });
    }

    const icerikVar = zarf.sonuclar.length > 0 || zarf.belgeler.length > 0;
    if (zarf.durum === "kaynak_erisilemedi" && icerikVar) {
      ctx.addIssue({
        code: "custom",
        message: "durum=kaynak_erisilemedi iken sonuclar ve belgeler boş olmalı (hata metni içerik olmaz)",
        path: ["sonuclar"],
      });
    }
    if (zarf.durum === "kaynak_erisilemedi" && (zarf.yakin_maddeler ?? null) !== null) {
      ctx.addIssue({ code: "custom", message: "durum=kaynak_erisilemedi iken yakin_maddeler bulunmaz", path: ["yakin_maddeler"] });
    }
    if (zarf.durum === "sonuc_var" && !icerikVar) {
      ctx.addIssue({
        code: "custom",
        message: "durum=sonuc_var için sonuclar ya da belgeler boş olamaz",
        path: ["sonuclar"],
      });
    }
    if (zarf.durum === "sonuc_yok" && icerikVar) {
      ctx.addIssue({
        code: "custom",
        message: "durum=sonuc_yok iken sonuclar ve belgeler boş olmalı",
        path: ["sonuclar"],
      });
    }

    const belgeVar = (sira: number | null): boolean => sira === null || sira < zarf.belgeler.length;
    for (const [i, s] of zarf.sonuclar.entries()) {
      if (s.tip !== "toplu_is") continue;
      if (s.adaylar !== null && !belgeVar(s.adaylar.belge_sirasi)) ctx.addIssue({ code: "custom", message: "belge_sirasi belgeler dizisinde olmayan bir yeri gösteriyor", path: ["sonuclar", i, "adaylar", "belge_sirasi"] });
      if (!belgeVar(s.belge_sirasi)) ctx.addIssue({ code: "custom", message: "belge_sirasi belgeler dizisinde olmayan bir yeri gösteriyor", path: ["sonuclar", i, "belge_sirasi"] });
    }
    if (zarf.dokum === undefined && zarf.sonuclar.some((s) => s.tip === "toplu_is")) {
      ctx.addIssue({ code: "custom", message: "toplu_is taşıyan zarfta dokum zorunludur", path: ["dokum"] });
    }
    if (zarf.dokum === undefined) return;
    const { yarim, yapilamayan } = zarf.dokum;
    if (yarim + yapilamayan > 0 && !zarf.uyari.includes("toplu_eksik")) ctx.addIssue({ code: "custom", message: "yarım ya da yapılamayan iş varken toplu_eksik uyarısı zorunludur", path: ["uyari"] });
    const kalanVar = ["atiflar", "aramalar", "belgeler"].some((liste) => {
      const isler = zarf.kalanlar?.[liste];
      return Array.isArray(isler) && isler.length > 0;
    });
    const yenidenSorulur = yapilamayan > 0 || zarf.sonuclar.some((s) => s.tip === "toplu_is" && s.kosu === "yarim" && s.neden !== "kayit_gelmedi");
    if (yenidenSorulur && !kalanVar) ctx.addIssue({ code: "custom", message: "yeniden sorulacak iş varken kalanlar boş olamaz", path: ["kalanlar"] });
    // Eşitlik aranmaz: içerik yoksa yarım işin satırı yazılmaz.
    if (zarf.sonuclar.filter((s) => s.tip === "toplu_is" && s.kosu === "yarim").length > yarim) ctx.addIssue({ code: "custom", message: "yarım koşan satır sayısı dokum.yarim'ı aşamaz", path: ["dokum", "yarim"] });
  });
export type Zarf = z.infer<typeof Zarf>;

// --- ajan ipucu (Global Constraints: `agent_action_hint`) ------------------------------------------------------------

export type AjanIpucu = (typeof AGENT_ACTION_HINTLERI)[number];

/**
 * Bu uyarılardan biri varsa ipucu `require_human_review` olur: kaynaklar birbirini yalanlıyor (P7); `hesapla` iki tarih verdi (`iki_tarih`: birini seçmek ajanın işi değildir) ya da tarih
 * veremedi (`hesaplanamadi`: ajan günü kendisi saymasın).
 */
export const INSAN_INCELEMESI_UYARILARI: readonly string[] = ["kaynaklar_celisiyor", "iki_tarih", "hesaplanamadi"];

/**
 * Bu uyarılardan biri varsa (ve insan incelemesi gerekmiyorsa) ipucu `proceed_with_caveat` olur: veri eksik, kısmi ya da belirsiz olabilir.
 *
 * Global Constraints'in dört uyarısı (`eslesme_belirsiz`, `filtre_yok_sayildi`, `ayristirma_kaymasi_olasi`, `ust_karar_kunyesi_secim_yanliligi`)
 * ile kaynak adaptörlerinin kısmi/belirsiz veri bildiren uyarıları (Task 14): `istemci_tarafi_suzme` (süzme yalnız getirilen sayfada;
 * 0 sonuç "yok" demek değildir), `tr_uri_uretilemedi`, `tertip_bilinmiyor` (Kanun künyesinde Düstur tertibi yok/okunamayan/1–5 dışı: künyede `tr_uri` yok; Bedesten biçimi değişmiş olabilir; eski seri 1–3 uyarısızdır), `eksik_esas_no` (öğe atlandı), `esas_no_bicimi`, `sonuc_tavani_kesildi`, `boyut_kirpildi`,
 * `kunye_metin_tarih_uyusmaz`, `bedesten_metin_servisi_yok` (metin başka kaynaktan geldi).
 * `mevzuat_getir` (F5): `mulga_mevzuat` (belge yürürlükten kaldırılmış mevzuattır).
 * `mevzuat_getir` (F7, Z1): `metin_eski_olabilir` (yönetmelik ve tebliğ: kaynak bunların metnini güncel tutmuyor, son değişiklikler eksik olabilir; her türde: madde, tam metinden eski olabilen madde listesinden ya da arşivin kısmi kaydından alındı).
 * `mevzuat_getir`, `kunye_dogrula`: `bekleyen_degisiklik` (kaynak, ileride yürürlüğe girecek değişikliği o gün gelene dek metne işlemez, yalnız dipnot düşer: bugünkü metin yürürlüktedir ama değişecektir; günü notta. Günü geçtiği hâlde dipnot «işlenecek» diyorsa `metin_eski_olabilir`).
 * `mevzuat_getir`: `fikra_yok` (fıkraları numaralı maddenin dönen metninde istenen fıkra ya da bent yok: atıf yanlış ya da metin eski olabilir).
 * `karar_getir`, `kurum_karari_getir`, `mevzuat_getir`, `tr://rg/…`: `govde_resim_olabilir` (belgenin en az bir sayfasında yazının yerinde resim olabilir: metin eksik olabilir; künye `tamlik: "kismi"` taşır, `kurum_belgesi`nde bu alan yoktur).
 * Üç kurumun belgesinde metin bu yüzden hiç verilemediyse de düşer: `belgeler` boştur, künye `sonuclar`dadır. `kurum_karari_ara` da verir: bakılan bültenlerden biri böyledir, hangisi olduğu nottadır.
 * Aynı üç yol: `kimlik_dogrulanamadi` (açılan genelgenin ya da tarifenin kendi numarası okunamadı: metin istenen belgenin olmayabilir, resmî bağlantıdan bakılmalı).
 * `kaynak_saglik` (Task 17): `kanarya_yok` (aktif kaynağın son kanaryası yok) ve `kanarya_eski` (son kanarya 36 saatten eski): sağlık kanıtsızdır.
 *
 * `kunye_dogrula` (Task 16): `ayiklanamayan_atif_olasi` (metinde tanınmayan biçimde atıf olabilir: doğrulanan liste eksik olabilir) ve `olumsuz_bulgu_var`
 * (en az bir kesin olumsuz bulgu: atıf yok / künye uyuşmuyor / alıntı yok; ajan otomatik devam etmemeli).
 * `uyum_kontrol` / `sema_tara` (uyum katmanı): `hukuki_gorus_degildir` HER uyum yanıtında bulunur (yanıt bir hukuki görüş değildir; katalog sınırlıdır: çelişki taraması
 * yapılmamış kurallar, hukukçu onaylı kural yok), yani uyum yanıtı hiçbir zaman `auto_proceed` olmaz. `require_human_review` motorun ipucudur (yurt içi zorunlu ya da lisans
 * gerektiren kural) ve araçta `ajanIpucu`nun üstüne yazılır (bu kural yalnız `INSAN_INCELEMESI_UYARILARI` ile insan incelemesi üretir).
 *
 * Arşiv katmanı: `bayat_veri` (belge arşivden döndü ve güncel olmayabilir: mevzuat canlı kaynaktan okunamadığında arşivdeki kopya; `alinma_zamani` ne zaman alındığını söyler). `sicak_tavan`
 * (arşive yeni belge alınamıyor: belge yine de tam döner), `ucuncu_kisi_adi_kalabilir` (metni açık olduğunda Reklam Kurulu, SPK ve Uyuşmazlık Mahkemesi yanıtlarında sabit gizlilik bilgisi; bulguyu zayıflatmaz) ve `arsiv_kolu_atlandi/*` (arşiv kolunun bir alt sorgusu bilerek atlandı: canlı kol eksiksiz çalıştı) caveat DEĞİLDİR;
 * `arsiv_kolu_hata/*` ve `arsiv_kolu_kesildi/*` caveattır (arşivden gelmesi gereken sonuçlar eksik olabilir: boş/kısa sonuç "yok" demek değildir).
 *
 * `karar_getir`, `karsi_tez_tara`: `underlying_norm_amended` (kararın andığı maddeye karardan sonraki tarihli bir değişiklik notu düşülmüş: karar eski metne göre verilmiş olabilir).
 *
 * `hesapla`: `metin_karsilastirilamadi` (sürenin maddeleri arşivdeki metinle karşılaştırılamadı: araç yeni bir değişikliği görmemiş olabilir), `metin_eski_olabilir` (maddeler arşivdekiyle aynı, ama birine 14 gündür kaynakta da arşivde de bakılmamış ya da kaynakta değişiklik görülüp görülmediği okunamadı). Yanıtta `hukuki_gorus_degildir` hep vardır.
 *
 * `toplu_sorgu`: `toplu_eksik` (en az bir iş yapılamadı ya da yarım kaldı: o işlerde boş sonuç "yok" demek değildir; hangileri olduğunu `dokum` yazar).
 *
 * `karar_ara`, `mevzuat_ara`: `sorgu_dar_olabilir` (kapı ifadeyi değiştirdi: terimleri zorunlu kıldı ya da yazımı düzeltti; canlı kaynak 0 döndü: "yok" kanıtı değildir, sorgu fazla dar olabilir). `mevzuat_ara`da adı
 * kaynakta şapkalı kayıtlı olabilecek belge denenemediyse de düşer (`mevzuat-adi.ts`). `karar_ara`da mahkeme düzeyi verilmeden yapılan arama sonuçsuz kaldıysa da düşer: yalnız yüksek yargı arandı; tam ifade az karar bulmuş, ikinci istek yapılamamışsa da.
 *
 * `kurum_karari_ara` (Rekabet Kurulu): `sorgu_genisletildi` (tam ifade bulunamadı ya da sorulamadı: sözcüklerin hepsi geçmeyen kararlar da gelir, ilk kararlar konuyu taşımayabilir).
 *
 * `yalniz_mukerrer_fihristi` bir UYARI değil, `ayristirma` hatasının ayrıntısıdır (`yalniz_mukerrer_fihristi:<n,…>`); hatalı parça zaten
 * `kaynaklar_durumu`nda `erisilemedi` olduğundan ipucu yine `proceed_with_caveat` olur, bu yüzden kümede yoktur.
 */
export const CAVEAT_UYARILARI: readonly string[] = [
  "eslesme_belirsiz",
  "filtre_yok_sayildi",
  "ayristirma_kaymasi_olasi",
  "ust_karar_kunyesi_secim_yanliligi",
  "istemci_tarafi_suzme",
  "tr_uri_uretilemedi",
  "tertip_bilinmiyor",
  "eksik_esas_no",
  "esas_no_bicimi",
  "sonuc_tavani_kesildi",
  "boyut_kirpildi",
  "kunye_metin_tarih_uyusmaz",
  "bedesten_metin_servisi_yok",
  "kanarya_yok",
  "kanarya_eski",
  "ayiklanamayan_atif_olasi",
  "olumsuz_bulgu_var",
  "hukuki_gorus_degildir",
  "bayat_veri",
  "mulga_mevzuat",
  "metin_eski_olabilir",
  "bekleyen_degisiklik",
  "fikra_yok",
  "govde_resim_olabilir",
  "sorgu_dar_olabilir",
  "underlying_norm_amended",
  "metin_karsilastirilamadi",
  "toplu_eksik",
  "kimlik_dogrulanamadi",
  "sorgu_genisletildi",
  "karsi_oy_paragrafi",
  "konu_aranmadi",
  "arsiv_bos",
  "arsiv_yukleme_durdu",
];

/**
 * `<önek><değer>` biçiminde gelen caveat uyarıları: `mukerrer_sayi_var:2` (mükerrer sayı fihristi ayrıca sorulmalı) ve
 * `bilinmeyen_tur:YENITUR` (Bedesten'de tanınmayan `itemType`: künye eksik kurulmuş olabilir).
 */
export const CAVEAT_UYARI_ONEKLERI: readonly string[] = [
  "mukerrer_sayi_var:",
  "bilinmeyen_tur:",
  "arsiv_kolu_hata/",
  "arsiv_kolu_kesildi/",
  "takip_geride:",
  "arsiv_is_dustu:",
  "arsiv_olu_ileti:",
  "kota_dolu:",
];

/**
 * `agent_action_hint` kuralı (Global Constraints):
 * 1. `INSAN_INCELEMESI_UYARILARI`'ndan bir uyarı varsa → `require_human_review`.
 * 2. Değilse; bir parça erişilemediyse (`kaynaklar_durumu`nda `erisilemedi`), `CAVEAT_UYARILARI`/`CAVEAT_UYARI_ONEKLERI`'nden bir
 *    uyarı varsa ya da `kapsam_notu === "kamuya_acik_kaynak_yok"` ise (spec §5.7.1(4): kapsam tam değil) → `proceed_with_caveat`.
 *    `durum === "kaynak_erisilemedi"` her zaman buraya girer (hiç parçası olmayan boş plan dahil). `sonuc_yok` da girer: boş arama yokluk kanıtı değildir, ajan «yok» deyip geçmesin (denetim, 27 Aralık 2026). İstisna `durumBilgisi`: boş liste bir aramanın değil durum sorusunun yanıtıdır (`kaynak_saglik`: sorunlu kaynak yok).
 * 3. Aksi halde → `auto_proceed`.
 */
export function ajanIpucu(z: Pick<Zarf, "durum" | "uyari" | "kaynaklar_durumu"> & Partial<Pick<Zarf, "kapsam_notu">>, { durumBilgisi = false }: { durumBilgisi?: boolean } = {}): AjanIpucu {
  if (z.uyari.some((u) => INSAN_INCELEMESI_UYARILARI.includes(u))) return "require_human_review";
  if (
    z.durum === "kaynak_erisilemedi" ||
    (z.durum === "sonuc_yok" && !durumBilgisi) ||
    z.kapsam_notu === "kamuya_acik_kaynak_yok" ||
    z.kaynaklar_durumu.some((k) => k.durum === "erisilemedi") ||
    z.uyari.some((u) => CAVEAT_UYARILARI.includes(u) || CAVEAT_UYARI_ONEKLERI.some((onek) => u.startsWith(onek)))
  ) {
    return "proceed_with_caveat";
  }
  return "auto_proceed";
}

// --- kapsam notu -------------------------------------------------------------------------------------------------------

export type KapsamNotuDegeri = (typeof KAPSAM_NOTLARI)[number];

/** Öncelik (Global Constraints): `kamuya_acik_kaynak_yok` > `kaynak_kapali` > `secki`. */
const KAPSAM_NOTU_ONCELIGI: readonly KapsamNotuDegeri[] = ["kamuya_acik_kaynak_yok", "kaynak_kapali", "secki"];

/** Birden fazla aday not arasından önceliği en yüksek olanı seçer; hiç aday yoksa `null`. */
export function kapsamNotu(adaylar: Iterable<KapsamNotuDegeri | null | undefined>): KapsamNotuDegeri | null {
  const adaySeti = new Set(adaylar);
  return KAPSAM_NOTU_ONCELIGI.find((n) => adaySeti.has(n)) ?? null;
}

/** Bedesten'in yerel ve istinaf hukuk mahkemesi kararları kaynağın SEÇKİsidir (kapsam notu `secki`); `Kunye.tur` bunu belirler. */
export const SECKI_TURLERI: readonly string[] = ["YERELHUKUK", "ISTINAFHUKUK"];

export function seckiVarMi(ogeler: readonly Sonuc[]): boolean {
  return ogeler.some((o) => o.tip === "karar" && SECKI_TURLERI.includes(o.tur));
}

// --- künye tekilleştirme ------------------------------------------------------------------------------------------------

type KararKunyesi = Extract<Sonuc, { tip: "karar" }>;
type MevzuatKunyesi = Extract<Sonuc, { tip: "mevzuat" }>;

/** `"2026/6327"`, `"2026-06327"`, `" 2026 / 6327 "` → `"2026/6327"`; biçim tutmazsa kırpılmış metin; boşsa `null`. */
function numaraAnahtari(no: string | null): string | null {
  if (no === null) return null;
  const m = /^\s*([0-9]+)\s*[/-]\s*([0-9]+)\s*$/.exec(no);
  if (m) return `${Number(m[1])}/${Number(m[2])}`;
  return no.trim() === "" ? null : no.trim();
}

/**
 * Karar numarasının anahtardaki karşılığı. Numara yerine rakamsız bir im ("-") yazılmışsa yerini tarih tutar: Danıştay bir esasın ara kararlarını böyle yazar; hepsi "-" diye tek karar sayılırsa biri
 * sonuçlardan düşer, sıcak depoda da öbürünün üstüne yazılır. Tarih de yoksa ya da numara hiç yoksa (`null`, boş) `null`: bilinmeyenler eşit sayılmaz.
 */
function kararNoAnahtari(k: KararKunyesi): string | null {
  const no = numaraAnahtari(k.karar_no);
  if (no === null || /[0-9]/.test(no)) return no;
  return k.karar_tarihi === null ? null : `numarasiz|${k.karar_tarihi}`;
}

/** Daire adı taşımayan kayıtta `mahkeme` bu genel yüksek yargı kurumlarından biriyse mahkeme alanı kararı ayırt etmez (slug). */
const GENEL_KURUM_SLUGLARI: ReadonlySet<string> = new Set(["yargitay", "danistay", "anayasa-mahkemesi"]);

/**
 * Tekilleştirme anahtarı `(mahkeme, slug(daire ?? ""), esas_no, karar_no)`; mahkeme de aynı slug kuralından geçer (büyük/küçük harf farkı
 * aynı kararı ikiye bölmesin), genel kurul esasının ortasındaki daire atılır (`esasNormal`). Anahtarı olmayan (`null`) kayıtlar birleştirilmez (bilinmeyenler eşit sayılmaz):
 * - esas ya da karar numarası yok; karar numarası yerine "-" yazılmış ve karar tarihi de yok (`kararNoAnahtari`);
 * - daire yok VE mahkeme genel (kaydın kendi `tur` değerine eşit — Bedesten `birimAdi` yokken `mahkeme = tur` olur — ya da "Yargıtay"/"Danıştay"/
 *   "Anayasa Mahkemesi" gibi kurum adı): hangi daire/mahkeme olduğu bilinmiyor, aynı numaralı farklı daire kararları birleşmesin.
 * Uyuşmazlık Mahkemesi kararında tarih ve resmî adres de anahtardadır: bu kararlar tek kaynaktan gelir, numaraları aynı olan iki satır iki kopya değil iki karardır; biri ötekini gizlemesin.
 * `daireAnahtari` (varsayılan `slug`): daire adının anahtara nasıl indirileceği; arşiv birleştirmesi (`arsivleBirlestir`) `arsivDaireAnahtari` verir (`İdari…` ↔ `İdare Dava Daireleri Kurulu`, `H.D.` kısaltmaları,
 * `15. Daire` ↔ `Danıştay 15. Daire Başkanlığı`).
 */
export function tekillestirmeAnahtari(k: KararKunyesi, daireAnahtari: (daire: string) => string = slug): string | null {
  const esas = numaraAnahtari(esasNormal(k.esas_no.trim(), k.daire ?? ""));
  const karar = kararNoAnahtari(k);
  if (esas === null || karar === null) return null;
  const mahkeme = slug(k.mahkeme);
  const daire = daireAnahtari(k.daire ?? "");
  if (daire === "" && (mahkeme === slug(k.tur) || GENEL_KURUM_SLUGLARI.has(mahkeme))) return null;
  return JSON.stringify([mahkeme, daire, esas, karar, ...(k.kaynak === "uyusmazlik" || k.kaynak === "hudoc" ? [k.karar_tarihi, k.resmi_link] : [])]);
}

function benzersiz(liste: readonly string[]): string[] {
  return [...new Set(liste)];
}

/**
 * Aynı karar birden çok kaynaktan gelmişse birleştirir: Yargıtay kaynaklı (`kaynak === "yargitay"`) kayıt tercih edilir (yoksa ilk gelen);
 * diğerlerinin kimliği (ve onların `es_kimlikler`i) kazananın `es_kimlikler` alanına eklenir (tekrarsız; kazananın kendi kimliği hariç).
 * Birleşen kayıt, grubun İLK görüldüğü yerde durur. Karar olmayan öğeler ve anahtarsız kararlar olduğu gibi geçer.
 */
export function kunyeleriTekillestir(ogeler: readonly Sonuc[]): Sonuc[] {
  const cikti: Sonuc[] = [];
  const konum = new Map<string, number>();
  for (const oge of ogeler) {
    const anahtar = oge.tip === "karar" ? tekillestirmeAnahtari(oge) : null;
    if (anahtar === null) {
      cikti.push(oge);
      continue;
    }
    const mevcutKonum = konum.get(anahtar);
    if (mevcutKonum === undefined) {
      konum.set(anahtar, cikti.length);
      cikti.push(oge);
      continue;
    }
    const mevcut = cikti[mevcutKonum] as KararKunyesi;
    const yeni = oge as KararKunyesi;
    const [kazanan, kaybeden] = yeni.kaynak === "yargitay" && mevcut.kaynak !== "yargitay" ? [yeni, mevcut] : [mevcut, yeni];
    cikti[mevcutKonum] = {
      ...kazanan,
      es_kimlikler: benzersiz([...kazanan.es_kimlikler, kaybeden.kimlik, ...kaybeden.es_kimlikler]).filter((k) => k !== kazanan.kimlik),
    };
  }
  return cikti;
}

// --- arşiv kolu birleştirmesi (arşiv temeli, Görev 12a) -------------------------------------------------------------------

/**
 * `karar_ara` arşiv kolunun zarfa girdisi (`arsiv/karar-kolu.ts` üretir). `ogeler` arşivin künyeleridir (`kaynak_kolu`, `alinma_zamani`, `arsiv_skoru`… dolu), `uyarilar` zarf uyarılarına,
 * `notlar` `sorgu_yorumu.notlar`a eklenir. `basarisiz`: arşiv kolu sonuç VEREMEDEN düştü (sebebi); `kaynaklar_durumu`nda `arsiv` `erisilemedi` görünür ama zarfın `durum`unu DEĞİŞTİRMEZ
 * (canlı kol kendi başına yeterlidir; arşiv yardımcı koldur).
 */
export type ArsivKolu = {
  readonly ogeler: readonly Sonuc[];
  readonly uyarilar: readonly string[];
  readonly notlar: readonly string[];
  readonly basarisiz: Sebep | null;
  /**
   * Yalnız buradaki `ogeler`den biri birleştirmeden sonra sonuçlarda KALIRSA yazılan uyarı ve notlar. Kol canlıyla eşzamanlı çalıştığından bunu kendisi bilemez: aynı kararın canlı ya da sıcak kopyası
   * kaldıysa bildirim o yanıt için yanlış olurdu. Nesne eşitliğiyle bakılır: yukarıdaki `ogeler`e konan nesnenin kendisi verilir, kopyası değil.
   */
  readonly kosullu?: { readonly ogeler: readonly Sonuc[]; readonly uyarilar: readonly string[]; readonly notlar: readonly string[] };
  /** Yukarıdaki `ogeler`den yalnız anlam yakınlığıyla bulunanlar (nesnenin kendisi, `kosullu` gibi); yanıtta kalanları `anlamBildirimi` bildirir. `kesildi`: kol daha uzaktakileri vermedi. */
  readonly yalnizAnlam?: { readonly ogeler: readonly (KararKunyesi | MevzuatKunyesi)[]; readonly kesildi: boolean };
  /** Yukarıdaki `ogeler`den eşleşen bölümü madde dışında (cetvel, ek) olanlar (nesnenin kendisi, `kosullu` gibi); yanıtta kalanlarını `mevzuat_ara` notta anar. */
  readonly maddeDisi?: readonly MevzuatKunyesi[];
  /** Aramaya uyan kararların hepsi `ogeler`de değildir: gösterilmeyenler toplama da girmez, bunu `arsivToplamNotu` söyler. */
  readonly kesildi?: boolean;
};

/**
 * Arşivin yalnız anlam yakınlığıyla bulduğu, birleştirmeden sonra `sonuclar`da KALAN öğelerin bildirimi: varsa not; yanıtta başka sonuç yoksa `eslesme_belirsiz` de. Vektör araması ilgisi olmayan sorguya da en yakın
 * belgeleri verir (alt eşik çoğunu eler, hepsini değil): söylenmezse ajan «sonuç var» görüp ilgisiz kararı kullanır. Not, arşivden başka karar da geldiyse hangilerinden söz ettiğini kimlikle yazar.
 * Kolun kesmesi ayrı nottur ve sayı söylemez: en yakınların canlı kopyası da geldiyse yanıtta daha azı, bazen hiçbiri kalmaz.
 */
export function anlamBildirimi(arsiv: ArsivKolu | null, sonuclar: readonly Sonuc[]): { uyarilar: string[]; notlar: string[] } {
  const kalan = arsiv?.yalnizAnlam?.ogeler.filter((o) => sonuclar.includes(o)) ?? [];
  const kesme = arsiv?.yalnizAnlam?.kesildi === true ? ["yalnız anlam yakınlığıyla bulunan daha uzak arşiv sonuçları listeye alınmadı"] : [];
  if (kalan.length === 0) return { uyarilar: [], notlar: kesme };
  const hangileri = arsiv!.ogeler.filter((o) => sonuclar.includes(o)).length === kalan.length ? "" : ` (${kalan.map((o) => o.kimlik).join(", ")})`;
  return {
    uyarilar: kalan.length === sonuclar.length ? ["eslesme_belirsiz"] : [],
    notlar: [`arşivden gelen ${kalan.length} ${kalan[0]!.tip} yalnız anlam yakınlığıyla bulundu${hangileri}: aranan terimler geçmeyebilir, konu ilgisiz olabilir`, ...kesme],
  };
}

/** `toplam` arşivden eklenen sonuçları yalnız 1. sayfada içerir (arşiv kolu sonraki sayfalarda sorgulanmaz): sayfalar arası tutarsızlık sessiz kalmasın (Görev 12a düzeltme 1, M8). */
export const arsivToplamNotu = (eklenen: number, kesildi = false): string =>
  `toplam, arşivden eklenen ${eklenen} sonucu yalnız 1. sayfada içerir; sonraki sayfalarda yalnız canlı kaynakların toplamı bildirilir${kesildi ? "; arşivin gösterilmeyen kararları toplamda yoktur" : ""}`;

/** Arşivin kaynak adı (`zarf.kaynak` listesinde ve `kaynaklar_durumu`nda). */
export const ARSIV_KAYNAGI = "arsiv";

/** Arşivde durabilen künye mi? Resmî veri ögesi arşive yazılmaz. */
const arsivlenirMi = (s: Sonuc): s is Exclude<Extract<Sonuc, { kimlik: string }>, { tip: "resmi_veri" }> => "kimlik" in s && s.tip !== "resmi_veri";

/** Bir sonucun arşiv/canlı eşleştirme anahtarları: kimlik, `tr_uri`, eş kimlikler ve (karar) `(mahkeme, arsivDaireAnahtari, esas, karar)`. */
function eslestirmeAnahtarlari(s: Sonuc): string[] {
  if (!arsivlenirMi(s)) return [];
  const anahtar = [`k:${s.kimlik}`];
  if (s.tr_uri !== null && s.tr_uri !== undefined) anahtar.push(`u:${s.tr_uri}`);
  if (s.tip === "karar") {
    for (const e of s.es_kimlikler) anahtar.push(`k:${e}`);
    const t = tekillestirmeAnahtari(s, arsivDaireAnahtari);
    if (t !== null) anahtar.push(`d:${t}`);
  }
  return anahtar;
}

/**
 * Arşiv sonuçlarını canlı sonuçlarla birleştirir (spec §5.4 madde 4): AYNI belgede (kimlik, `tr_uri`, eş kimlik ya da karar anahtarı) CANLI KOPYA KAZANIR; canlı künyeye `kaynak_kolu: "canli"`,
 * arşivdeki `alinma_zamani` ve `arsiv_skoru` yazılır ve arşivin kimliği (ve eş kimlikleri) kararın `es_kimlikler`ine eklenir. Canlıda olmayan arşiv sonuçları canlıların ARDINA arşiv sırasıyla eklenir
 * (arşiv ve canlı skorları karşılaştırılamaz). Arşivin kendi içindeki tekrarlar atılır. `canli` ve `arsiv` girdileri değişmez.
 */
export function arsivleBirlestir(canli: readonly Sonuc[], arsiv: readonly Sonuc[]): { sonuclar: Sonuc[]; ortak: number; eklenen: number } {
  const sonuclar: Sonuc[] = [...canli];
  const konum = new Map<string, number>();
  const canliKonumu = new Set<number>();
  const kaydet = (s: Sonuc, i: number): void => {
    for (const a of eslestirmeAnahtarlari(s)) if (!konum.has(a)) konum.set(a, i);
  };
  sonuclar.forEach((s, i) => {
    canliKonumu.add(i);
    kaydet(s, i);
  });
  let ortak = 0;
  let eklenen = 0;
  for (const a of arsiv) {
    const bulunan = eslestirmeAnahtarlari(a).map((k) => konum.get(k)).find((i): i is number => i !== undefined);
    if (bulunan === undefined) {
      sonuclar.push(a);
      kaydet(a, sonuclar.length - 1);
      eklenen++;
      continue;
    }
    if (!canliKonumu.has(bulunan)) continue; // arşivin kendi içinde tekrar
    const c = sonuclar[bulunan]!;
    if (!arsivlenirMi(c) || !arsivlenirMi(a)) continue;
    const ek = {
      kaynak_kolu: "canli" as const,
      ...(a.alinma_zamani === undefined || a.alinma_zamani === null ? {} : { alinma_zamani: a.alinma_zamani }),
      ...(a.arsiv_skoru === undefined || a.arsiv_skoru === null ? {} : { arsiv_skoru: a.arsiv_skoru }),
    };
    sonuclar[bulunan] =
      c.tip === "karar" && a.tip === "karar"
        ? { ...c, ...ek, es_kimlikler: benzersiz([...c.es_kimlikler, a.kimlik, ...a.es_kimlikler]).filter((k) => k !== c.kimlik) }
        : { ...c, ...ek };
    kaydet(sonuclar[bulunan]!, bulunan);
    kaydet(a, bulunan);
    ortak++;
  }
  return { sonuclar, ortak, eklenen };
}

// --- federasyon birleştirmesi --------------------------------------------------------------------------------------------

/** Devre açıldıktan sonraki bu süre içinde kovadan gelen 0 sonuç `sonuc_yok` sayılmaz (Global Constraints, devre kesici). */
export const ENGEL_PENCERESI_MS = 120_000;
export const KAYNAKLAR_ARASI_TEKRAR_NOTU = "kaynaklar arası tekrar olabilir";

export type BirlestirmeSecenekleri = {
  /** Epoch ms; engel penceresi ve `olcum_zamani` için. Varsayılan: gerçek saat. */
  simdi?: number;
  /** Aracın girdisi, olduğu gibi (`sorgu`). */
  sorgu?: Record<string, unknown>;
  /** `sorgu_yorumu.notlar`a eklenecek notlar (yönlendirmeden). */
  notlar?: readonly string[];
  /** Zarf uyarılarına eklenecek uyarılar (yönlendirmeden: `filtre_yok_sayildi` …). */
  uyarilar?: readonly string[];
  /** Yönlendirmeden gelen kapsam notu adayı (`kamuya_acik_kaynak_yok`); parçalardan çıkan `secki` ile öncelik sırasına göre birleşir. */
  kapsamNotu?: KapsamNotuDegeri | null;
  /**
   * `parcalar` ile aynı sırada, her parçanın istenen sayfası (KULLANICI tabanı: 1 tabanlı) ve gerçek `boyut`u. Öğe vermeyen ama `toplam > 0`
   * bildiren parçada `(sayfa - 1) * boyut >= toplam` ise sayfa toplamın ötesindedir (`http_400/sayfa_toplamin_otesinde`); bilgi yoksa
   * (`undefined`/`null`) bu ayrım yapılamaz ve parça `ayristirma/oge_yok_toplam_var` olur.
   */
  sayfalama?: readonly (Sayfalama | null | undefined)[];
  /** Arşiv kolu (Görev 12a): yoksa (`undefined`/`null`) zarf Aşama 1 ile aynıdır. */
  arsiv?: ArsivKolu | null;
};

/** Bir parçanın istenen sayfası: `sayfa` 1 tabanlıdır (kaynağın kendi tabanı çağıran tarafından çevrilmiştir). */
export type Sayfalama = { sayfa: number; boyut: number };

type TamamParca = Extract<KaynakSonucu, { tamam: true }>;
type Degerlendirme =
  | { tur: "sonuc" | "bos"; kaynak: string; parca: TamamParca }
  | { tur: "hata"; kaynak: string; sebep: Sebep; ayrinti?: string; not?: string; parca?: TamamParca };

/** Kaynağın kovasında devre son `ENGEL_PENCERESI_MS` içinde açıldı mı (`son_engel_zamani`)? `kunye_dogrula` da aynı kuralı kullanır. */
export function engelYakin(zaman: string | undefined, simdi: number): boolean {
  if (zaman === undefined) return false;
  const t = Date.parse(zaman);
  return Number.isFinite(t) && simdi - t <= ENGEL_PENCERESI_MS;
}

/** `istemci_tarafi_suzme` uyarılı 0 sonuç için açıklama (zarf ve `karar_getir` künye araması ortak kullanır). */
export const ISTEMCI_SUZME_NOTU = (kaynak: string): string =>
  `${kaynak}: yalnız bir sayfa istemci tarafında süzüldü; 0 sonuç kaynakta olmadığı anlamına gelmez`;

/** Bozuk kanaryası olan kaynağın `ayristirma` hatası `ayristirma_kaymasi` olur (biçim kayması şüphesi). */
function ayristirmaSebebi(sebep: Sebep, kaynak: string, bozuk: ReadonlySet<string>): Sebep {
  return sebep === "ayristirma" && bozuk.has(kaynak) ? "ayristirma_kaymasi" : sebep;
}

/**
 * Tek parçanın değerlendirmesi. Öğe vermeyen BAŞARILI parça için sıra (ilk uyan kazanır; hiçbiri yokluğun kanıtı sayılmaz, `bos` yalnız son durak):
 *   1. `istemci_tarafi_suzme` uyarısı → `indeks_yok/istemci_tarafi_suzme_bos`: kaynak yalnız TEK sayfayı istemcide süzdü; o sayfada eşleşme
 *      olmaması kaynağın tamamında olmadığını göstermez (tavan uyarısıyla birlikte de bu kazanır: sayfa zaten tam taranmadı).
 *   2. `sonuc_tavani_kesildi` uyarısı → `http_400/sonuc_tavani_kesildi`: kaynak sonuç tavanını aşan sayfayı reddetti. Bozuk kanarya etiketi
 *      uygulanmaz (parça kaymadan değil, istek sınırından boş).
 *   3. `toplam > 0`: sayfa toplamın ötesindeyse `http_400/sayfa_toplamin_otesinde` (+ `toplam.<kaynak>: N` notu); değilse kaynak "var" diyor ama öğe
 *      vermiyor: `ayristirma/oge_yok_toplam_var` (bozuk kanaryada `ayristirma_kaymasi`).
 *   4. Kaynağın kovasında devre son 120 sn içinde açıldıysa → `hiz_siniri/engel_sonrasi_bos`.
 *   5. Kaynağın kanaryası `bozuk` ise → `ayristirma_kaymasi/kanarya_bozuk` (biçim kayması varken boş sonuç kanıt değil).
 */
function degerlendir(
  parca: KaynakSonucu,
  engeller: Readonly<Record<string, string | undefined>>,
  bozuk: ReadonlySet<string>,
  simdi: number,
  sayfalama: Sayfalama | null | undefined,
): Degerlendirme {
  const kaynak = parca.kaynak;
  if (!parca.tamam) {
    const not = bekciReddiNotu(kaynak, parca);
    return { tur: "hata", kaynak, sebep: ayristirmaSebebi(parca.sebep, kaynak, bozuk), ...(parca.ayrinti === undefined ? {} : { ayrinti: parca.ayrinti }), ...(not === null ? {} : { not }) };
  }
  if (parca.ogeler.length > 0) return { tur: "sonuc", kaynak, parca };
  if (parca.uyarilar.includes("istemci_tarafi_suzme")) {
    return {
      tur: "hata",
      kaynak,
      sebep: "indeks_yok",
      ayrinti: "istemci_tarafi_suzme_bos",
      not: ISTEMCI_SUZME_NOTU(kaynak),
      parca,
    };
  }
  if (parca.uyarilar.includes("sonuc_tavani_kesildi")) return { tur: "hata", kaynak, sebep: "http_400", ayrinti: "sonuc_tavani_kesildi", parca };
  if (parca.toplam > 0) {
    if (sayfalama !== null && sayfalama !== undefined && (sayfalama.sayfa - 1) * sayfalama.boyut >= parca.toplam) {
      return { tur: "hata", kaynak, sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde", not: `toplam.${kaynak}: ${parca.toplam}`, parca };
    }
    return { tur: "hata", kaynak, sebep: ayristirmaSebebi("ayristirma", kaynak, bozuk), ayrinti: "oge_yok_toplam_var", parca };
  }
  if (engelYakin(engeller[kaynak], simdi)) return { tur: "hata", kaynak, sebep: "hiz_siniri", ayrinti: "engel_sonrasi_bos", parca };
  if (bozuk.has(kaynak)) return { tur: "hata", kaynak, sebep: "ayristirma_kaymasi", ayrinti: "kanarya_bozuk", parca };
  return { tur: "bos", kaynak, parca };
}

function benzersizSirali(liste: Iterable<string>): string[] {
  return [...new Set(liste)];
}

/**
 * Parçaları tek zarfta birleştirir (kesin sıra, Task 14):
 *   1. En az bir parçada ≥1 sonuç varsa → `sonuc_var`.
 *   2. Değilse, hatalı parça varsa → `kaynak_erisilemedi`; `sebep` PLAN SIRASINDAKİ ilk hatalı parçanın sebebidir.
 *   3. Değilse → `sonuc_yok`.
 * Hatalı sayılanlar: başarısız parça ve yokluğun kanıtı olmayan 0 sonuçlu parçalar (`degerlendir`: tavan/istemci süzmesi/sayfa ötesi/engel/bozuk
 * kanarya/`toplam > 0` ama öğe yok). Parça yoksa (boş plan) sonuç `kaynak_erisilemedi(kaynak_aktif_degil)`: asla `sonuc_yok` değil.
 *
 * - `engeller`: KAYNAK kimliği → kaynağın kovasında devrenin en son açıldığı an (ISO, `+03:00`; `BekciDurumu.son_engel_zamani`). Plan
 *   `KaynakSonucu` yalnız kaynağı taşıdığından anahtar kaynaktır (`parcalariCalistir` her kaynağın kovasını bu anahtara dağıtır).
 * - `bozukKanaryalar`: kanaryası `bozuk` olan kaynaklar; parçalarına `ayristirma_kaymasi_olasi` uyarısı eklenir ve `ayristirma` hataları
 *   `ayristirma_kaymasi` olur.
 * - `kaynaklar_durumu`: her parça için bir giriş (tekilleştirilse de); hatalı parçalarda `toplam` `null`'dır. Hata ayrıntıları
 *   (`ayrinti`) şemada alan olmadığından `sorgu_yorumu.notlar`a `ayrinti.<kaynak>: <değer>` satırı olarak yazılır; çağrıyı bekçi geri çevirdiyse ardından ne yapılacağını söyleyen
 *   cümle gelir (`bekciReddiNotu`).
 * - `toplam`: sonuç sağlayan ve boş dönen parçaların `toplam`ının toplamı (tekilleştirme öncesi; bu yüzden not "kaynaklar arası tekrar olabilir");
 *   `sonuc_yok` ise 0, `kaynak_erisilemedi` ise `null`.
 */
export function zarflariBirlestir(
  parcalar: readonly KaynakSonucu[],
  engeller: Readonly<Record<string, string | undefined>>,
  bozukKanaryalar: ReadonlySet<string>,
  secenekler: BirlestirmeSecenekleri = {},
): Zarf {
  const simdi = secenekler.simdi ?? Date.now();
  const degerlendirmeler = parcalar.map((p, i) => degerlendir(p, engeller, bozukKanaryalar, simdi, secenekler.sayfalama?.[i]));

  const arsiv = secenekler.arsiv ?? null;
  const arsivOgeleri = arsiv?.ogeler ?? [];
  const sonuclu = degerlendirmeler.filter((d) => d.tur === "sonuc");
  const ilkHata = degerlendirmeler.find((d) => d.tur === "hata");
  const durum: Zarf["durum"] =
    sonuclu.length > 0 || arsivOgeleri.length > 0 ? "sonuc_var" : ilkHata !== undefined || parcalar.length === 0 ? "kaynak_erisilemedi" : "sonuc_yok";
  const sebep: Sebep | null = durum !== "kaynak_erisilemedi" ? null : ilkHata?.tur === "hata" ? ilkHata.sebep : "kaynak_aktif_degil";

  const tumOgeler = degerlendirmeler.flatMap((d) => (d.tur === "sonuc" ? d.parca.ogeler : []));
  const birlesik = durum === "sonuc_var" ? arsivleBirlestir(kunyeleriTekillestir(tumOgeler), arsivOgeleri) : null;
  const sonuclar = birlesik?.sonuclar ?? [];
  const kosullu = arsiv?.kosullu?.ogeler.some((o) => sonuclar.includes(o)) === true ? arsiv.kosullu : undefined;
  const anlam = anlamBildirimi(arsiv, sonuclar);

  const kaynaklarDurumu = degerlendirmeler.map((d) => ({
    kaynak: d.kaynak,
    durum: d.tur === "hata" ? ("erisilemedi" as const) : ("tamam" as const),
    sebep: d.tur === "hata" ? d.sebep : null,
    toplam: d.tur === "hata" ? null : d.parca.toplam,
  }));
  // Arşiv yalnız bilgi taşıyorsa görünür: sonuç verdiyse `tamam`, sonuçsuz düştüyse `erisilemedi` (sessizce boş görünmez). `durum` hesabına girmez.
  if (arsivOgeleri.length > 0) kaynaklarDurumu.push({ kaynak: ARSIV_KAYNAGI, durum: "tamam", sebep: null, toplam: arsivOgeleri.length });
  else if (arsiv !== null && arsiv.basarisiz !== null) kaynaklarDurumu.push({ kaynak: ARSIV_KAYNAGI, durum: "erisilemedi", sebep: arsiv.basarisiz, toplam: null });

  const bozukVar = parcalar.some((p) => bozukKanaryalar.has(p.kaynak));
  const uyari = benzersizSirali([
    ...degerlendirmeler.flatMap((d) => d.parca?.uyarilar ?? []),
    ...(bozukVar ? ["ayristirma_kaymasi_olasi"] : []),
    ...(secenekler.uyarilar ?? []),
    ...(arsiv?.uyarilar ?? []),
    ...(kosullu?.uyarilar ?? []),
    ...anlam.uyarilar,
  ]);

  const notlar = benzersizSirali([
    KAYNAKLAR_ARASI_TEKRAR_NOTU,
    ...degerlendirmeler.flatMap((d) => (d.tur === "hata" ? [...(d.ayrinti === undefined ? [] : [`ayrinti.${d.kaynak}: ${d.ayrinti}`]), ...(d.not === undefined ? [] : [d.not])] : [])),
    ...(secenekler.notlar ?? []),
    ...(arsiv?.notlar ?? []),
    ...(kosullu?.notlar ?? []),
    ...anlam.notlar,
    ...((birlesik?.eklenen ?? 0) > 0 ? [arsivToplamNotu(birlesik?.eklenen ?? 0, arsiv?.kesildi)] : []),
  ]);

  // Toplam canlı kaynakların bildirdiği toplamdır (tekilleştirme öncesi); canlıda olmayıp arşivden eklenen sonuçlar üstüne yazılır (yalnız 1. sayfada: arşiv kolu sonraki sayfalarda sorgulanmaz).
  const toplam =
    durum === "kaynak_erisilemedi"
      ? null
      : degerlendirmeler.reduce((t, d) => (d.tur === "hata" ? t : t + d.parca.toplam), 0) + (birlesik?.eklenen ?? 0);

  const taslak = {
    durum,
    sebep,
    uyari,
    kaynak: benzersizSirali([...parcalar.map((p) => p.kaynak), ...kaynaklarDurumu.filter((k) => k.kaynak === ARSIV_KAYNAGI).map((k) => k.kaynak)]).join(","),
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu: secenekler.sorgu ?? {},
    sorgu_yorumu: { terimler: null, maddeler: null, notlar },
    toplam,
    kapsam_notu: kapsamNotu([secenekler.kapsamNotu, seckiVarMi([...tumOgeler, ...arsivOgeleri]) ? "secki" : null]),
    sonuclar,
    belgeler: [],
    agent_action_hint: "auto_proceed" as AjanIpucu,
    olcum_zamani: istanbulZamani(simdi),
  };
  const hint = ajanIpucu({ durum, uyari, kaynaklar_durumu: kaynaklarDurumu.map((k) => ({ ...k, sebep: k.sebep ?? null })), kapsam_notu: taslak.kapsam_notu });
  return Zarf.parse({ ...taslak, agent_action_hint: hint });
}

/**
 * Zincir adımının tek parçasının değerlendirmesi. Kural `zarflariBirlestir`le AYNIDIR (tek kural kaynağı): öğe vermeyen başarılı parça yokluğun kanıtı
 * sayılmaz; `toplam > 0`, `sonuc_tavani_kesildi`, `istemci_tarafi_suzme`, kovada yakın engel ve bozuk kanarya `hata` olur.
 *   - `dolu`: en az bir öğe var. `bos`: öğe yok VE yokluğu çürüten bir işaret yok (kanıtlı boş). `hata`: başarısız ya da kanıtsız boş.
 * `uyarilar` parçanın kendi uyarıları (+ bozuk kanaryada `ayristirma_kaymasi_olasi`); `notlar` hata ayrıntılarıdır (`ayrinti.<kaynak>: …`, `toplam.<kaynak>: …`).
 */
export type ParcaKarari =
  | { tur: "dolu" | "bos"; uyarilar: string[]; notlar: string[] }
  | { tur: "hata"; sebep: Sebep; ayrinti?: string; uyarilar: string[]; notlar: string[] };

export function parcaKarari(
  parca: KaynakSonucu,
  engeller: Readonly<Record<string, string | undefined>>,
  bozukKanaryalar: ReadonlySet<string>,
  simdi: number,
  sayfalama?: Sayfalama,
): ParcaKarari {
  const z = zarflariBirlestir([parca], engeller, bozukKanaryalar, { simdi, ...(sayfalama === undefined ? {} : { sayfalama: [sayfalama] }) });
  const uyarilar = [...z.uyari];
  const notlar = z.sorgu_yorumu.notlar.filter((n) => n !== KAYNAKLAR_ARASI_TEKRAR_NOTU);
  if (z.durum === "sonuc_var") return { tur: "dolu", uyarilar, notlar };
  if (z.durum === "sonuc_yok") return { tur: "bos", uyarilar, notlar };
  const onek = `ayrinti.${parca.kaynak}: `;
  const ayrinti = notlar.find((n) => n.startsWith(onek))?.slice(onek.length);
  return { tur: "hata", sebep: z.sebep ?? "ayristirma", ...(ayrinti === undefined ? {} : { ayrinti }), uyarilar, notlar };
}
