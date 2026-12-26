// Okunan kararların sonuç türüne göre gruplanması (tasarım 2026-12-23 §5.1, §6.1; plan Görev 6). Saf: ağ, depo ve saat yok.
//
// Sayım
//   - `okunan` = gruplardaki kararlar + `okunamayan` + `ust_kararlar`dakiler. Üst karar yalnız kendi bölümünde sayılır, sonucu okunamasa da: orada `okunamadi` türüyle görünür, sayısını iki bölümün `neden`i yazar. Bu yüzden o liste burada kesilmez; yanıt sığmazsa yürütücü kısaltır ve yazılmayanları sayar.
//   - İlk derece kararı (`sonucMahkemesi` → `diger`) `okunan`a, gruplara ve üst kararlara GİRMEZ, `ilk_derece`de sayılır: kabulünün türü yoktur, girseydi ret oranını olduğundan yüksek gösterirdi.
//   - Aynı karar iki koldan geldiyse bir kez sayılır. Kopyalar farklı okunduysa sonuç `okunamadi`dır. Künyesinde daire, esas ya da karar numarası eksik olan kopya eşleştirilemez, ayrı sayılır (`zarf.ts`:
//     bilinmeyenler eşit sayılmaz).
//   - `karar_sayisi` türün tam sayısıdır; `boyut` yalnız gösterilen kararı sınırlar.

import { arsivDaireAnahtari, daireCoz } from "../daire-normal";
import { HUKUM_OZETI_KARAKTER } from "../derinlik";
import { hukumCoz } from "../hukum-ozeti";
import { kirp } from "../metin-kesimi";
import { sonucMahkemesi, sonucTuru } from "../sonuc-turu";
import { KONU_YERLERI, SONUC_TURLERI, type KarsiTezKarari, type KarsiTezSonucu, type Kunye } from "../tipler";
import { tekillestirmeAnahtari } from "../zarf";
import type { ele as Ele, Gosterilmeyen } from "./ele";
import type { KararAdayi, OkunanKarar } from "./tipler";

/** `karar_getir` iskeletindeki sınırla aynıdır (`derinlik.ts` `INCELENEN_AZAMI`). */
const INCELENEN_AZAMI = 120;

// --- okuma -----------------------------------------------------------------------------------------------------------

const birim = (k: Kunye): string => arsivDaireAnahtari(k.daire ?? k.mahkeme);
const ictihadiBirlestirmeMi = (k: Kunye): boolean => birim(k).includes("birlestirme");

/**
 * İçtihadı birleştirme ya da genel kurul kararı mı? Danıştay'da genel kurulun yerini İdare ve Vergi Dava Daireleri Kurulları tutar. AYM'de yalnız bireysel başvuruda ayırt edicidir: norm denetimini hep Genel
 * Kurul yapar. Başkanlar kurulları üst karar sayılmaz.
 */
function ustMu(k: Kunye): boolean {
  switch (sonucMahkemesi(k)) {
    case "yargitay":
    case "danistay":
      return /genel-kurul|birlestirme|dava-daireleri-kurulu/.test(birim(k));
    case "aym_bireysel":
      return birim(k) === "genel-kurul";
    default:
      return false;
  }
}

/**
 * Konunun yeri (`konu_yeri`) bu kararda neden okunmaz? `null`: okunur. Etiketi üreten kalıplar (`bolum.ts`) mahkemenin yazımına bağlıdır; yalnız kör okumada ölçütü tutan mahkemelerde çalışır
 * (docs/olcum/2026-12-26-konu-yeri-etiketi.md). Öbürleri `belirsiz` yazar ve bu nedeni taşır. Danıştay ölçüldü, tutmadı; genel kurullar ve başka mahkemeler ölçülmedi. Anayasa Mahkemesi'nin norm denetiminde
 * mahkemenin kendi incelemesi taraf sözü okunuyordu.
 */
export function etiketlenmemeNedeni(k: Kunye): string | null {
  const mahkeme = sonucMahkemesi(k);
  if (mahkeme === "danistay") return "ölçütü tutmadı";
  if (mahkeme !== "yargitay") return "ölçülmedi";
  if (k.daire === null) return "daire bilinmiyor";
  return daireCoz(k.daire)?.ad.endsWith(" Dairesi") ? null : "ölçülmedi"; // numarası okunan hukuk ve ceza daireleri; genel kurul, başkanlar kurulu ve numarasız daire girmez
}

/** Metni okunan adayın sonucu. `dayanak_durumu`nu yürütücü yalnız gösterilen kararlar için doldurur. */
export function karariOku(a: KararAdayi & { metin: string }): OkunanKarar {
  const ozet = hukumCoz(a.metin, { tarih: a.kunye.karar_tarihi });
  const hukum_ozeti = ozet.birdenCok ? null : ozet.yaz(HUKUM_OZETI_KARAKTER); // birden çok kararda özetin künyedeki kararın olduğu belli değil
  return {
    kunye: a.kunye,
    tur: sonucTuru(ozet, sonucMahkemesi(a.kunye)),
    hukum_ozeti,
    incelenen_hukum: hukum_ozeti === null || ozet.incelenen === null ? null : kirp(ozet.incelenen, INCELENEN_AZAMI), // kararın kendi sonucu yazılmadan tek başına kalmaz: sonuç sanılırdı
    karsi_oy: ozet.birdenCok ? null : ozet.karsiOy || (ozet.bulundu ? false : null),
    dayanak_durumu: null,
    ust: ustMu(a.kunye),
  };
}

// --- tekilleştirme ---------------------------------------------------------------------------------------------------

/** Kararın eşleştirme anahtarları; `arsivleBirlestir` ile aynı kural (kimlik, eş kimlikler, adres, daire + esas + karar numarası). */
function anahtarlari(k: Kunye): string[] {
  const no = tekillestirmeAnahtari(k, arsivDaireAnahtari);
  return [k.kimlik, ...k.es_kimlikler, ...(k.tr_uri === null ? [] : [`u:${k.tr_uri}`]), ...(no === null ? [] : [`n:${no}`])];
}

/** Konunun mahkemenin kendi sözünde geçtiği yer okundu. */
const alintili = (k: OkunanKarar): boolean => k.konu_alintisi != null;
/** Konunun geçtiği yerin gösterme sırası; etiketi yazılamayan karar belirsiz sayılır, konu verilmediyse hepsi eşittir. */
const yerSirasi = ({ konu_yeri }: OkunanKarar): number => KONU_YERLERI.indexOf(konu_yeri ?? "belirsiz");
const yereGore = (a: OkunanKarar, b: OkunanKarar): number => yerSirasi(a) - yerSirasi(b);

/** Kopyalardan belge linki taşıyanın künyesi, sonucu okunanın sonucu kalır. Konu birinin metninde mahkemenin değerlendirmesinde bulunduysa oradadır: öbürünün metni eksik bölümlenmiştir. Dairesi okunan kopyanın etiketi, okunmayanınkinden önce gelir; biri kurul diyorsa karar etiketlenmez. Farklı okunan kopyaların hangisinin doğru olduğu bilinmez: sonuç okunamadı sayılır, özeti de yazılmaz. */
function birlestir(kopyalar: readonly OkunanKarar[]): OkunanKarar {
  const ilk = kopyalar[0]!;
  if (kopyalar.length === 1) return ilk;
  const { kunye } = kopyalar.find((k) => k.kunye.resmi_link_turu !== "arama_sayfasi") ?? ilk;
  const kimlikler = new Set(kopyalar.flatMap((k) => [k.kunye.kimlik, ...k.kunye.es_kimlikler]));
  kimlikler.delete(kunye.kimlik);
  const okunan = kopyalar.filter((k) => k.tur !== "okunamadi");
  const celiski = new Set(okunan.map((k) => k.tur)).size > 1;
  const { konu_yeri, konu_yeri_nedeni, konu_alintisi } = [...kopyalar].sort((a, b) => once(a.ust, b.ust) || once(a.konu_yeri_nedeni == null, b.konu_yeri_nedeni == null) || once(alintili(a), alintili(b)) || yereGore(a, b))[0]!;
  const { konu_yeri: _yer, konu_yeri_nedeni: _neden, konu_alintisi: _alinti, ...kalan } = okunan[0] ?? ilk;
  return {
    ...kalan,
    ...(celiski ? { tur: "okunamadi" as const, hukum_ozeti: null, incelenen_hukum: null, karsi_oy: null } : {}),
    kunye: { ...kunye, es_kimlikler: [...kimlikler] },
    ...(konu_yeri === undefined ? {} : { konu_yeri }),
    ...(konu_yeri_nedeni === undefined ? {} : { konu_yeri_nedeni }),
    ...(konu_alintisi === undefined ? {} : { konu_alintisi }),
    ust: kopyalar.some((k) => k.ust),
  };
}

function tekillestir(kararlar: readonly OkunanKarar[]): OkunanKarar[] {
  const gruplar: OkunanKarar[][] = [];
  const yeri = new Map<string, number>();
  for (const k of kararlar) {
    const anahtarlar = anahtarlari(k.kunye);
    const i = anahtarlar.map((a) => yeri.get(a)).find((x) => x !== undefined) ?? gruplar.length;
    (gruplar[i] ??= []).push(k);
    for (const a of anahtarlar) yeri.set(a, i);
  }
  return gruplar.map(birlestir);
}

// --- gruplama --------------------------------------------------------------------------------------------------------

const yeniOnce = (a: OkunanKarar, b: OkunanKarar): number => (b.kunye.karar_tarihi ?? "").localeCompare(a.kunye.karar_tarihi ?? "");
const ilkDereceMi = (k: OkunanKarar): boolean => sonucMahkemesi(k.kunye) === "diger";
const istinafMi = (k: OkunanKarar): boolean => ["bam", "bim"].includes(sonucMahkemesi(k.kunye));
const once = (x: boolean, y: boolean): number => Number(y) - Number(x);

const yanitKarari = ({ ust: _, ...k }: OkunanKarar): KarsiTezKarari => k;

const okunamayanSayisi = (l: readonly OkunanKarar[]): number => l.filter((k) => k.tur === "okunamadi").length;
/** `ad`: «kararın», «üst kararın». */
const okunamadiSozu = (ad: string, toplam: number, okunamayan: number): string => `okunan ${toplam} ${ad} ${okunamayan === toplam ? "hiçbirinin" : `${okunamayan} tanesinin`} sonucu okunamadı`;

function ustBolumu(sirali: readonly OkunanKarar[]): KarsiTezSonucu["ust_kararlar"] {
  if (sirali.length === 0) return { durum: "bos", neden: "bu kapsamda metni okunan genel kurul ya da içtihadı birleştirme kararı yok", veri: null };
  const okunamayan = okunamayanSayisi(sirali);
  return { durum: okunamayan > 0 ? "kismi" : "tamam", neden: okunamayan > 0 ? okunamadiSozu("üst kararın", sirali.length, okunamayan) : null, veri: { kararlar: sirali.map(yanitKarari) } };
}

/**
 * Kararları türe göre gruplar. Grup içinde istinaf sonda, sonra konunun değerlendirmede geçtiği kararlar önce (`KONU_YERLERI` sırası), eşitlikte yeni tarih önde; sıralama `boyut` kararı seçmeden önce yapılır.
 * Grupların sırası `SONUC_TURLERI` sırasıdır: sayıya ve konunun yerine bakmaz. Üst kararlar ayrı bölümdedir, içtihadı birleştirme en öndedir.
 */
export function grupla(kararlar: readonly OkunanKarar[], boyut: number): Pick<KarsiTezSonucu, "sonuc_gruplari" | "ust_kararlar"> {
  return bolumleriKur(tekillestir(kararlar), boyut);
}

function bolumleriKur(hepsi: readonly OkunanKarar[], boyut: number): Pick<KarsiTezSonucu, "sonuc_gruplari" | "ust_kararlar"> {
  const okunanlar = hepsi.filter((k) => !ilkDereceMi(k));
  const ust = okunanlar.filter((k) => k.ust).sort((a, b) => once(ictihadiBirlestirmeMi(a.kunye), ictihadiBirlestirmeMi(b.kunye)) || yereGore(a, b) || yeniOnce(a, b));
  const oburleri = okunanlar.filter((k) => !k.ust).sort((a, b) => once(!istinafMi(a), !istinafMi(b)) || yereGore(a, b) || yeniOnce(a, b));
  const gruplar = SONUC_TURLERI.filter((t) => t !== "okunamadi").flatMap((tur) => {
    const l = oburleri.filter((k) => k.tur === tur);
    return l.length === 0 ? [] : [{ tur, karar_sayisi: l.length, kararlar: l.slice(0, boyut).map(yanitKarari) }];
  });
  const okunan = okunanlar.length;
  const okunamayan = okunamayanSayisi(oburleri);
  const ustOkunamayan = okunamayanSayisi(ust);
  const tumOkunamayan = okunamayan + ustOkunamayan;
  const ilk_derece = hepsi.length - okunan;

  const nedenler = [
    ...(okunan > 0 ? [] : ilk_derece > 0 ? [`yalnız ilk derece kararları okundu (${ilk_derece} karar); ilk derece kararları gruplara girmez`] : ["metni okunan karar yok, sonuçlar gruplanamadı"]),
    ...(tumOkunamayan === 0 ? [] : [okunamadiSozu("kararın", okunan, tumOkunamayan) + (ustOkunamayan === 0 ? "" : ` (bunların ${ustOkunamayan} tanesi üst karardır, okunamayan alanına girmez)`)]),
    ...(tumOkunamayan > 0 && tumOkunamayan === okunan ? ["bu, sonuçların aynı olduğunu göstermez"] : []),
    ...(ust.length === 0 ? [] : [`okunan ${okunan} kararın ${ust.length} tanesi üst karardır, ust_kararlar bölümündedir`]),
  ];
  return {
    sonuc_gruplari: {
      durum: gruplar.length === 0 ? "bos" : okunamayan > 0 ? "kismi" : "tamam",
      neden: nedenler.length === 0 ? null : nedenler.join("; "),
      veri: { gruplar, okunan, okunamayan, ilk_derece },
    },
    ust_kararlar: ustBolumu(ust),
  };
}

// --- konunun yerine göre eleme ------------------------------------------------------------------------------------------

export type ElenenGruplar = { bolumler: Pick<KarsiTezSonucu, "sonuc_gruplari" | "ust_kararlar" | "olculmeyen_kararlar">; gosterilmeyen: Gosterilmeyen };

/** Konulu aramanın grupları. Eleme (`ele.ts`) kopyalar birleştikten sonradır: kopyalardan birinin alıntısı yeter. */
export function eleVeGrupla(kararlar: readonly OkunanKarar[], boyut: number, ele: typeof Ele): ElenenGruplar {
  const hepsi = tekillestir(kararlar);
  const { ana, ust, neden, gosterilmeyen, ...bolumler } = ele(hepsi.filter((k) => !ilkDereceMi(k)), (k) => ictihadiBirlestirmeMi(k.kunye));
  const { sonuc_gruplari } = bolumleriKur([...ana, ...ust, ...hepsi.filter(ilkDereceMi)], boyut);
  return { bolumler: { sonuc_gruplari: neden === null ? sonuc_gruplari : { ...sonuc_gruplari, neden }, ...bolumler }, gosterilmeyen };
}

// --- kapsam cümlelerinin imleri ------------------------------------------------------------------------------------------

/** `kapsamCumleleri` ve `soylenemeyenCumleleri` için gruplardan okunan imler (`metinler.ts` `KapsamDurumu`). */
export type GrupImleri = {
  /** Yanıtta en az bir karar gösterilir. Üst karar sonucu okunamasa da gösterilir, öbür okunamayanlar yalnız sayılır. */
  gosterilen: boolean;
  /** Gösterilen kararlardan en az birinde `konu_yeri` metinden okundu. */
  yerVar: boolean;
  /** Gösterilen kararlardan en az biri mahkemesi yüzünden etiketlenmedi (`etiketlenmemeNedeni`). */
  nedenliVar: boolean;
  /** Sonucu okunan en az iki karar var ve hepsi aynı türde. Tür `karma`ysa yanlıştır: o zaten birden çok farklı sonuçtur. */
  tekTur: boolean;
  /** Sonucu okunan kararlarda görülen farklı tür sayısı. */
  turSayisi: number;
  /** Sonucu okunan karar sayısı (gösterilmeyenler ve üst kararlar dahil). */
  sonucuOkunan: number;
  /** Metni okunan ama sonucu okunamayan karar sayısı. Üst kararlar DAHİLDİR; `sonuc_gruplari.okunamayan` onları saymaz. */
  okunamayan: number;
  /** Gösterilen bir kararın özeti «; …» ile bitiyor: özet yazmadığı bir hüküm kaldığını söylüyor. */
  kesikOzet: boolean;
  /** Gösterilen kararlar arasında `karma` var. */
  karmaVar: boolean;
  /** Ayrı sayılan ilk derece kararı. */
  ilkDerece: number;
};

const KESIK_OZET = /;\s*…$/u;

export function grupImleri({ sonuc_gruplari, ust_kararlar, olculmeyen_kararlar }: ElenenGruplar["bolumler"]): GrupImleri {
  const gruplar = sonuc_gruplari.veri?.gruplar ?? [];
  const ust = [...(ust_kararlar.veri?.kararlar ?? []), ...(olculmeyen_kararlar?.veri?.kararlar ?? [])];
  const gosterilen = [...gruplar.flatMap((g) => g.kararlar), ...ust];
  const turler = new Set(gosterilen.map((k) => k.tur));
  turler.delete("okunamadi");
  const ustOkunan = ust.filter((k) => k.tur !== "okunamadi").length;
  const sonucuOkunan = gruplar.reduce((t, g) => t + g.karar_sayisi, 0) + ustOkunan;
  return {
    gosterilen: gosterilen.length > 0,
    yerVar: gosterilen.some((k) => k.konu_yeri != null && k.konu_yeri_nedeni == null),
    nedenliVar: gosterilen.some((k) => k.konu_yeri_nedeni != null),
    tekTur: turler.size === 1 && !turler.has("karma") && sonucuOkunan > 1,
    turSayisi: turler.size,
    sonucuOkunan,
    okunamayan: (sonuc_gruplari.veri?.okunamayan ?? 0) + ust.length - ustOkunan,
    kesikOzet: gosterilen.some((k) => KESIK_OZET.test(k.hukum_ozeti ?? "")),
    karmaVar: turler.has("karma"),
    ilkDerece: sonuc_gruplari.veri?.ilk_derece ?? 0,
  };
}
