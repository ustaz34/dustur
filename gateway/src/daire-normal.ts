// Daire/mahkeme adı normalleştirme (saf; R2/D1/paket bağımlılığı YOK).
//
// `arsiv/soguk.ts` (künye `daire_normal` sütunu, sorgular) ve `zarf.ts` (canlı/arşiv karar eşleştirmesi) aynı işlevi kullanır; zarf modülünün R2/paket bağımlı soğuk katmana bağlanmaması
// için burada durur (Görev 12a düzeltme turu 1, M5). `arsiv/soguk.ts` işlevi ve sürümünü yeniden dışa açar: eski içe aktarmalar çalışmaya devam eder. Esas ve karar numarasının yazımı da (`esasNormal`) aynı sebeple
// buradadır.

import { pyKirp } from "./py-bosluk";
import { katla, slug } from "./tr-uri";
import { trKucuk } from "./turkce";

// Boşluk ya da nokta/tire/alt çizgi (kısaltma noktaları ve slug biçimi) → tek boşluk.
const AYIRICI = /[.\-_\s]+/g;
const SINIR_ONCE = "(?<![a-z0-9])";
const SINIR_SONRA = "(?![a-z0-9])";

/** Harfleri arasında isteğe bağlı boşluk bırakan kısaltma kalıbı (`h.d.`, `hd`, `h d` → noktalar boşluğa çevrildikten sonra `h ?d`). */
const kisaltmaKalibi = (harfler: string): RegExp => new RegExp(`${SINIR_ONCE}${harfler.split("").join(" ?")}${SINIR_SONRA}`, "g");

/**
 * Kısaltma → tam ad. Girdi `katla` ile ASCII küçük harfe indirilmiştir. UZUN OLAN ÖNCE gelir (`hdbk`, `hd`'den önce): kalıplar harfler arası boşluğa izin verir ve
 * kısa kalıp uzun kısaltmanın önünü yerdi. Tam adlar `tr-uri` slug'ının ürettiği biçimdir (ör. `hukuk dairesi` → `hukuk-dairesi`).
 */
const KISALTMALAR: ReadonlyArray<readonly [RegExp, string]> = (
  [
    ["ibbgk", "ictihadi birlestirme buyuk genel kurulu"],
    ["ibhgk", "ictihadi birlestirme hukuk genel kurulu"],
    ["ibcgk", "ictihadi birlestirme ceza genel kurulu"],
    ["hdbk", "hukuk daireleri baskanlar kurulu"],
    ["cdbk", "ceza daireleri baskanlar kurulu"],
    ["iddk", "idare dava daireleri kurulu"],
    ["vddk", "vergi dava daireleri kurulu"],
    ["hgk", "hukuk genel kurulu"],
    ["cgk", "ceza genel kurulu"],
    ["ibk", "ictihatlari birlestirme kurulu"],
    ["hd", "hukuk dairesi"],
    ["cd", "ceza dairesi"],
  ] as const
).map(([k, tam]) => [kisaltmaKalibi(k), tam] as const);

/** Danıştay daire kısaltması: `5. D.` → `5 daire` (yalnız sayıdan sonra; tek başına `d` dokunulmaz). */
const SAYILI_DAIRE = new RegExp(`${SINIR_ONCE}(\\d+) ?d${SINIR_SONRA}`, "g");
/** AYM bölümleri korpusta yazıyla geçer (`Birinci Bölüm`); `1. Bölüm` yazımı da aynı anahtara iner. */
const BOLUMLER: ReadonlyArray<readonly [RegExp, string]> = [
  [new RegExp(`${SINIR_ONCE}1 bolum${SINIR_SONRA}`, "g"), "birinci bolum"],
  [new RegExp(`${SINIR_ONCE}2 bolum${SINIR_SONRA}`, "g"), "ikinci bolum"],
];
/** Korpus `İdare Dava Daireleri Kurulu` yazar; resmî ad `İdari…`dir: iki yazım da aynı anahtara iner. */
const IDARI_KURUL = /(?<![a-z0-9])idari dava daireleri kurulu(?![a-z0-9])/g;

/**
 * `daireNormal` çıktısının sürümü. Künye `daire_normal` sütunu İÇE AKTARMA ANINDA bu işlevle yazılır (11M satır; sonradan yeniden yazmak aylık D1 yazma tavanının büyük kısmını yer)
 * ve sürüm `ice_aktarma.daire_normal_surumu`na kaydedilir (`KOKLEYICI` sabitinin tipler.ts'teki rolü gibi). Kısaltma tablosunu (`KISALTMALAR`, `BOLUMLER`, `IDARI_KURUL`) ya da
 * işlevin çıktısını değiştiren HER değişiklik bu sürümü artırır VE test/arsiv/korpus.workers.test.ts `daire_normal_altin_tablo` tablosunu günceller (test bu sürümü sabitler);
 * aksi halde yarı yarıya eski anahtarla yazılmış bir künye tablosu sessizce eşleşmez. Sürümü eşleşmeyen yarım içe aktarma devam ETMEZ (korpus.ts).
 */
export const DAIRE_NORMAL_SURUMU = "1" as const;

/**
 * Daire/mahkeme adını arama anahtarına çevirir: `trKucuk`, boşluk ve noktalama sadeleştirme, kısaltma eşleme tablosu (`H.D.` → `hukuk dairesi`, `HGK` → `hukuk genel kurulu`,
 * `İDDK` → `idare dava daireleri kurulu` …), sonra `tr-uri` `slug` kuralı. Sonuç, `kararUri`'nin adrese koyduğu birim slug'ının AYNISIDIR:
 * `3. H.D.`, `3. Hukuk Dairesi` ve `3. HUKUK DAİRESİ` → `3-hukuk-dairesi`; `Hukuk Genel Kurulu`/`HGK` → `hukuk-genel-kurulu`; `(Kapatılan) 15. Ceza Dairesi` → `15-ceza-dairesi`.
 * Bu yüzden bir `tr://yargitay/<birim>/…` adresinin `<birim>` parçası doğrudan künye anahtarıdır. İşlev KENDİNİ DE normalleştirir (slug girdisi değişmez).
 *
 * Bilinçli eşlemeler (yalnız arama anahtarı; `tr_uri` ham `daire`den üretilir): `1./2. Bölüm` → `birinci/ikinci bölüm`, `İdari Dava Daireleri Kurulu` → `idare…` (korpus yazımı).
 * Eşlenmeyenler olduğu gibi slug olur: `Danıştay 15. Daire Başkanlığı` → `danistay-15-daire-baskanligi` (`15. Daire` ile aynı sayılmaz; sorgular ikisini `arsivEtiketleri` ile birleştirir),
 * `Yargıtay 3. Hukuk Dairesi` (önek atılmaz).
 * Boş/geçersiz girdi `""` verir (çağıran bunu eşleşme olarak kullanmamalı).
 */
export function daireNormal(daire: string): string {
  if (typeof daire !== "string") return "";
  let t = katla(trKucuk(pyKirp(daire))).replace(AYIRICI, " ");
  for (const [kalip, tam] of KISALTMALAR) t = t.replace(kalip, tam);
  t = t.replace(SAYILI_DAIRE, "$1 daire").replace(IDARI_KURUL, "idare dava daireleri kurulu");
  for (const [kalip, tam] of BOLUMLER) t = t.replace(kalip, tam);
  return slug(pyKirp(t));
}

// --- numara yazımı --------------------------------------------------------------------------------------------------------

/** `2023-567`, `2023 / 567` ve `2023/0567` yazımlarını korpusun `2023/567` biçimine getirir; başka biçime dokunmaz. */
export function numaraNormal(s: string): string {
  const m = /^([0-9]{4})\s*[/-]\s*([0-9]+)$/.exec(s);
  return m === null ? s : `${m[1]}/${m[2]!.replace(/^0+(?=[0-9])/, "")}`;
}

/** Esas numarasının ortasına kararı bozulan daireyi de yazabilen kurullar (`daireNormal`). */
const GENEL_KURULLAR: readonly string[] = ["hukuk-genel-kurulu", "ceza-genel-kurulu"];
/** «2017/(7)22-2122», «2017/22-2122», «2017/16.MD-956»: yıl ve sıra (`atif-ayikla.ts` `NUMARA_KALIBI` ile aynı yazımlar). */
const GENEL_KURUL_NO = /^([0-9]{4}) ?\/ ?(?:\([0-9]{1,2}\) ?[0-9]{0,2}|[0-9]{1,2})(?:\.?(?:MD|HD|CD|H\.D|C\.D)\.?)? ?- ?0*([0-9]{1,9})$/;

/** Ortasında daire de yazan genel kurul esası mı (yazım; dairesine bakılmaz)? */
export const GENEL_KURUL_ESAS_KALIBI: RegExp = GENEL_KURUL_NO;

export const genelKurulMu = (daire: string): boolean => GENEL_KURULLAR.includes(daireNormal(daire));

/** Genel kurul esasının ortasındaki daireyi atar; başka daire ve yazımda numaraya dokunmaz (`kunyedenUri`: adres üretimi yalnız bu kadar genişler). */
export function genelKurulEsasi(no: string, daire: string): string {
  const m = GENEL_KURUL_NO.exec(no);
  return m !== null && genelKurulMu(daire) ? `${m[1]}/${m[2]}` : no;
}

/** `numaraNormal`; genel kurul esasında ortadaki daire de atılır («2017/(7)22-2122» → «2017/2122»): karar metni ve atıf daireyi yazar, arşivin künyesi yazmaz. `daire`: künyedeki ya da sorudaki ad. */
export function esasNormal(no: string, daire: string): string {
  const duz = genelKurulEsasi(no, daire);
  return duz === no ? numaraNormal(no) : duz;
}

// --- kaynağın tam daire adı ve alanı (şerit A: `karar_ara` `daire` girdisi, sonuç künyesi süzmesi) ---------------------------------

/** Yargıtay daireleri hukuk ya da ceza, Danıştay idare alanındadır. */
export type DaireAlani = "hukuk" | "ceza" | "idare";
export type CozulenDaire = {
  /** Kaynağın yazdığı tam ad (Bedesten `birimAdi` yalnız bunu tanır). */
  ad: string;
  alan: DaireAlani;
  /** Kaynakta bu adla karar döndüğü görülmedi: 0 sonuç yokluk sayılmaz. */
  olculmedi?: true;
};

/**
 * `daireNormal` anahtarı → kurulun kaynaktaki adı. Canlıda her biri tek bir sözcükle arandı (22 Aralık 2026; ilki `+alacak`, sözcük kurula göre değişti): Hukuk Genel Kurulu 13.569, Ceza Genel
 * Kurulu 14.177, İdare Dava Daireleri Kurulu 17.752, Vergi Dava Daireleri Kurulu 2.715 karar; `İdari Dava Daireleri Kurulu` 0. Bu sayılar yalnız kaynağın adı tanıdığını gösterir; kurulun toplam
 * kararı değildir, kapsam hesabında kullanılmaz. Başkanlar kurulları ölçülmedi, adları korpustaki yazımdır.
 */
const KURULLAR: ReadonlyMap<string, CozulenDaire> = new Map<string, CozulenDaire>([
  ["hukuk-genel-kurulu", { ad: "Hukuk Genel Kurulu", alan: "hukuk" }],
  ["ceza-genel-kurulu", { ad: "Ceza Genel Kurulu", alan: "ceza" }],
  ["hukuk-daireleri-baskanlar-kurulu", { ad: "Hukuk Daireleri Başkanlar Kurulu", alan: "hukuk", olculmedi: true }],
  ["ceza-daireleri-baskanlar-kurulu", { ad: "Ceza Daireleri Başkanlar Kurulu", alan: "ceza", olculmedi: true }],
  ["idare-dava-daireleri-kurulu", { ad: "İdare Dava Daireleri Kurulu", alan: "idare" }],
  ["vergi-dava-daireleri-kurulu", { ad: "Vergi Dava Daireleri Kurulu", alan: "idare" }],
]);

/** `daireNormal` anahtarının (kurumu ve «kapatılan»ı atılmış) gövdesi: numaralı daire ya da kurul. */
function govdeyiCoz(govde: string): CozulenDaire | null {
  const m = /^0?([1-9][0-9]?)-(?:(hukuk|ceza)-dairesi|daire(?:si)?)$/.exec(govde);
  if (m === null) return KURULLAR.get(govde) ?? null;
  if (m[2] === "hukuk") return { ad: `${m[1]}. Hukuk Dairesi`, alan: "hukuk" };
  return m[2] === "ceza" ? { ad: `${m[1]}. Ceza Dairesi`, alan: "ceza" } : { ad: `${m[1]}. Daire`, alan: "idare" };
}

/**
 * Kullanıcının yazdığı daire adını (`9. HD`, `12 cd`, `HGK`, `Danıştay 6. D.`, `İDDK`) kaynağın TAM adına çevirir. Yalnız Yargıtay ve Danıştay daireleri ile kurulları tanınır; yerel ve istinaf
 * mahkemeleri, eksik (`Ceza`) ve kurumuyla çelişen (`Danıştay 9. Hukuk Dairesi`) adlar `null` verir: çağıran adı olduğu gibi gönderir ve 0 sonucu yokluk saymaz.
 * «(Kapatılan)» nerede yazılırsa yazılsın atılır: Bedesten kapatılan daireyi öneksiz yazar (canlıda görülenler, 22 Aralık 2026: 13, 16–21 ve 23. Hukuk; 14–17 ve 19. Ceza; `15. Ceza Dairesi` süzgeci sonuç döndürür).
 */
export function daireCoz(daire: string): CozulenDaire | null {
  const m = /^(?:(yargitay|danistay)-)?(.+)$/.exec(daireNormal(daire.replace(/([0-9])(?=\p{L})/gu, "$1 ")).replace(/(^|-)kapatilan-|-kapatilan$/, "$1")); // `9HD` → `9 HD`
  const cozulen = m === null ? null : govdeyiCoz(m[2]!);
  return cozulen === null || (m![1] !== undefined && (m![1] === "danistay") !== (cozulen.alan === "idare")) ? null : cozulen;
}

// --- arşivdeki iki etiket (yalnız sorgu ve eşleştirme tarafı; `daire_normal` sütununa dokunmaz) --------------------------------------

/**
 * Birimin ARŞİVDE durduğu etiketler, ilki olağan ad. Korpus Danıştay'ın 13 dairesini ve iki kurulunu iki adla yazar: "15. Daire" ve "Danıştay 15. Daire Başkanlığı" (15. Dairenin kayıtlarının
 * %95,7'si), "İdare Dava Daireleri Kurulu" ve "DANIŞTAY İDARİ DAVA DAİRELERİ KURULU"; ikinci adla 7.548 kayıt durur (derlemin etiket sayımı, 22 Aralık 2026). `daireNormal` ikisini ayırır ve ayırmayı
 * sürdürür: 8,9 milyon satır o anahtarla yazıldı. Birleştirme sorgudadır. Yargıtay'da ikinci ad yoktur (9,8 milyon kayıtta 0): başka her ad tek etiket olarak, olduğu gibi döner.
 */
export function arsivEtiketleri(daire: string): string[] {
  const m = /^(?:danistay-)?(?:kapatilan-)?(.+?)(?:-baskanligi)?$/.exec(daireNormal(daire));
  const c = m === null ? null : govdeyiCoz(m[1]!);
  if (c === null || c.alan !== "idare") return [daire];
  return [c.ad, c.ad.endsWith("Kurulu") ? `Danıştay ${c.ad.replace("İdare ", "İdari ")}` : `Danıştay ${c.ad} Başkanlığı`];
}

/** Kayıtları eşleştirirken birimin anahtarı: `daireNormal`, ama Danıştay biriminin iki etiketi de olağan adın anahtarını verir. */
export const arsivDaireAnahtari = (daire: string): string => daireNormal(arsivEtiketleri(daire)[0]!);

/** Sonuç künyesindeki daire adının Yargıtay alanı: `… Hukuk Dairesi`/`Hukuk Genel Kurulu` ya da ceza karşılığı; başka her ad `null` (alanı bilinmeyen karar süzülmez). */
export function yargitayAlani(daire: string): "hukuk" | "ceza" | null {
  const m = /(?:^|-)(hukuk|ceza)-dairesi$|^(hukuk|ceza)-genel-kurulu$/.exec(daireNormal(daire));
  return m === null ? null : ((m[1] ?? m[2]) as "hukuk" | "ceza");
}
