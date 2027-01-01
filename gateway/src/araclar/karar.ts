// `karar_ara` ve `karar_getir` (Task 15): Task 14'ün `federasyonAra` ve `kararGetir` zincirinin MCP yüzü.
//
// - `karar_ara`: girdi `KararAraGirdisi`; çıktı federasyon zarfıdır (parçalar, durumlar, uyarılar `federasyon.ts`/`zarf.ts`'te).
// - `karar_getir`: `kimlik` ya da `tr_uri` ile metin; `depth` yazılmadıysa `sorgu` varsa `extract`, yoksa `skeleton` (`derinlikSec`). `kararGetir` TAM metni döner (`zarf.belgeler[0]`, `belge` ayrı);
//   burada `derinlikUygula` ile istenen derinliğe/bütçeye indirilir: `metin`, `token_tahmini` ve `devam_imleci` o çıktıdan gelir; derinliğin
//   uyarıları (`extract_eslesme_yok` …) zarf uyarılarına eklenir ve `agent_action_hint` yeniden hesaplanır. `kanun`/`rg` adresleri bir karar değildir:
//   `GirdiHatasi` (araç hatası) olur ve ileti mevzuat/Resmî Gazete araçlarına yönlendirir. Bağlı olmayan kurumun `tr://kurul/` adresi zarf (`kaynak_aktif_degil`) olur.
//   `sorgu` alanı aracın girdisidir (kullanılan `depth` dahil).
// - `dayanak_durumu` (tasarım 2026-12-23 §5.2): ilk sayfada (`devam_imleci` yokken) kararın andığı maddelerin karardan sonraki değişikliği; işi `dayanak/durum.ts` yapar.
// - Ortak sınıra takılan canlı karar isteği (`retliNot`): yanıtın ne bilinmediğini ve beklerken ne yapılabileceğini söyleyen tek not eklenir; `ictihat_ara` ve `toplu_sorgu` aynı işlevden geçer.
// - Skeleton atıfları (birleştirme B): `skeleton` (ve skeleton'a düşen `extract`) özetinin "Atıflar" satırı belge metninden `atiflariAyiklaDetay` ile ayıklanır;
//   belgenin KENDİ künyesi süzülür (daire biliniyorsa `atifAnahtari` eşit; bilinmiyorsa mahkeme + esas + karar numarası eşit), kalanlar `atifMetni` ile yazılır.
//   Ayıklama belge metninin saf ve belirli bir işlevidir: aynı belge aynı atıf listesini verir, böylece `devam_imleci` (istek bağı atıfları da içerir)
//   çağrılar arasında kararlı kalır.
//   Düzeltme turu 1: (a) ayıklama TEMBELDİR: yalnız atıflar çıktıya girecekse çalışır (`full` ve eşleşen `extract` maliyeti ödemez); (b) ayıklayıcının
//   istisnası `karar_getir`i düşürmez: atıflar boş kalır ve `sorgu_yorumu.notlar`a sabit "atıflar çıkarılamadı" notu düşer (uyarı değil; istisnanın
//   ayrıntısı ve metin ne yanıta ne günlüğe girer); (c) listenin eksik olabileceği durumlar (200 000 karakter tarama sınırı, 100 farklı atıf ayıklama tavanı,
//   özette en çok 5 atıf) yine sabit notlarla bildirilir. Bunlar için yeni uyarı kodu YOKTUR: not, ajan ipucunu değiştirmez.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { ATIF_METIN_AZAMI, atifAnahtari, atifMetni, atiflariAyiklaDetay, AYIKLANAN_ATIF_AZAMI, daireyiNormallestir, kararAtfiNotu, numaraAyir, type Atif } from "../atif-ayikla";
import { SOGUK_SUZGEC_UYARISI } from "../arsiv/karar-kolu";
import { kararReddiNotu, kararSiniriDoluMu } from "../bekci-reddi";
import { daireCoz, GENEL_KURUL_ESAS_KALIBI, genelKurulMu } from "../daire-normal";
import { dayanakEkleri } from "../dayanak/durum";
import { ATIF_AZAMI, DerinlikHatasi, imlecShasi } from "../derinlik";
import { arsivAl, federasyonAra, girdiDogrula, GirdiHatasi, kararGetir, KararAraGirdisi, KararKimligi, yalnizArsivden, type FederasyonBaglami } from "../federasyon";
import { kurumIpucu } from "../kurum-ipucu";
import { AIHM_SOZU, duzeyMetni, VARSAYILAN_ALANLAR, VARSAYILAN_DUZEYLER } from "../karar-sabitleri";
import { Nereden } from "../nereden";
import type { Belge } from "../tipler";
import { ayristir, slug } from "../tr-uri";
import { ajanIpucu, ARSIV_KAYNAGI, Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { bultenGetirZarfi, bultenHedefi } from "./bulten-getir";
import { neredenli } from "./nereden-zarfi";
import { aramayiSigdir, metniSigdir } from "../yanit-boyu";
import { aracKaydet, belgeGorunumu, benzersiz, derinlikSec, DerinlikAlanlari, guvenli, TAM_METIN_IPUCU, zarfSonucu, type AracTanimi } from "./ortak";

// --- girdi şemaları ---------------------------------------------------------------------------------------------------

/** `karar_getir` girdisi: `kimlik` ya da `tr_uri` (en az biri) + kademeli okuma alanları. */
export const KararGetirGirdisi = z
  .strictObject({
    kimlik: KararKimligi.shape.kimlik,
    tr_uri: KararKimligi.shape.tr_uri,
    ...DerinlikAlanlari,
    nereden: Nereden,
  })
  .superRefine((g, ctx) => {
    if (g.kimlik === undefined && g.tr_uri === undefined) {
      ctx.addIssue({ code: "custom", message: "kimlik ya da tr_uri verilmeli", path: ["kimlik"] });
    }
  });
export type KararGetirGirdisi = z.infer<typeof KararGetirGirdisi>;

export const KARAR_ARA_ACIKLAMALARI: Readonly<Record<string, string>> = {
  metin:
    'Aranacak sözcükler; hepsi zorunludur. Ayırt edici tek söz öbeğiyle başlayın, çok karar gelirse sözcük ekleyin. Konu sözünü 2–4 sözcükle, tırnak içinde yazın ("kira tespit davası"; "kıdem tazminatı" zamanaşımı): "…" tam ifade arar; ayrı aranan sözcükler kararın ayrı yerlerinde geçebilir, sıra da tarihtir. ' +
    'Tırnaklı arama boş gelirse tırnaksız yeniden arayın: 2–5 sözcükte önce tam ifade aranır, sayfa dolmazsa sözcükler de. - dışlar (örn. "işe iade" fesih -sendika); AYM dışlamayı uygulamaz. OR, NOT, parantez ve * işleç değildir; tek harf aranmaz (4/B → 4). ' +
    "«emsal karar» gibi sözler ve bir daire adı yazılabilir, daire süzgece geçer. En çok 250 karakter. metin ya da esas_no zorunludur.",
  bedesten_turler: "Yalnız Bedesten ve yalnız bu itemType değerleriyle ara (örn. YARGITAYKARARI, KYB, DANISTAYKARAR, ISTINAFHUKUK, YERELHUKUK). Verilirse mahkeme_duzeyi/alan/mahkeme_turu yok sayılır (filtre_yok_sayildi).",
  mahkeme_duzeyi:
    `Mahkeme düzeyleri. Varsayılan: ${VARSAYILAN_DUZEYLER.join(", ")} (Yargıtay, Danıştay); istinaf, ilk_derece ve anayasa istenirse aranır, uyusmazlik (Uyuşmazlık Mahkemesi) de.${AIHM_SOZU.duzey} ` +
    "mahkeme_turu ya da yerel/istinaf mahkemesinin adı (daire) verilirse istinaf ve ilk_derece de aranır.",
  alan:
    `Hukuk alanları; Danıştay için idare. Varsayılan: hepsi (${VARSAYILAN_ALANLAR.join(", ")}); daire verilirse onun alanı. ` +
    "Konu belliyse verin: sonuçlar tarihe göre sıralıdır, öbür alanların kararları araya girer.",
  mahkeme_turu: "İlk derece mahkeme türü adları (örn. Asliye Ticaret); yalnız ilk derece için.",
  daire: "Daire ya da kurul (örn. 9. Hukuk Dairesi, 12. CD, HGK, Danıştay 6. Daire); yerel ve istinafta mahkemenin tam adı.",
  esas_no: 'Esas numarası, "YYYY/N" biçiminde (örn. 2026/6327).',
  karar_no: 'Karar numarası, "YYYY/N" biçiminde.',
  tarih_bas: "Karar tarihi alt sınırı (YYYY-AA-GG). tarih_bit ile birlikte verilmelidir.",
  tarih_bit: "Karar tarihi üst sınırı (YYYY-AA-GG). tarih_bas ile birlikte verilmelidir.",
  sayfa: "Sayfa numarası (1 tabanlı, en çok 100).",
  boyut: "Sayfa başına sonuç (1–100; varsayılan 10). 1. sayfa daha uzun olabilir: tam ifadeyi taşıyanlar ve arşiv kararları eklenir.",
};

export const KARAR_GETIR_ACIKLAMALARI: Readonly<Record<string, string>> = {
  kimlik: "Karar kimliği: yargitay:<uuid>, bedesten:<id>, danistay:<no>, aym:<NormDenetimi|BireyselBasvuru>:<uuid>, uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>] ya da korpus:<kaynak>:<belge_kimligi> (arşivdeki karar; kaynak: yargitay, danistay, emsal, aym_norm, aym_bb) (karar_ara sonucundan). kimlik ya da tr_uri zorunludur." + AIHM_SOZU.kimlik,
  tr_uri: "Karar adresi, örn. tr://yargitay/9-hukuk-dairesi/2024-512/2025-880. kanun ve rg adresleri için mevzuat_getir / resmi_gazete_ara kullanılır.",
};

// --- skeleton atıfları -------------------------------------------------------------------------------------------------

/** `"2024/0512"` → `"2024/512"`: `atifAnahtari`yla aynı numara kimliği (biçim tutmazsa ham değer). */
function numaraKimligi(no: string): string {
  const n = numaraAyir(no);
  return n === null ? no : `${n.yil}/${n.sira}`;
}

/**
 * Belgenin kendi künyesine ait atfı tanıyan işlev; Yargıtay/Danıştay karar künyesi değilse ya da karar numarası yoksa `null` (süzülecek bir şey yok).
 *   - Daire biliniyorsa kimlik daireyi de içerir (`atifAnahtari`): daire adı ayıklayıcıdakiyle aynı kanonik biçime çevrilir ("Yargıtay 9. Hukuk Dairesi",
 *     "9. HD" → "9. Hukuk Dairesi"); aynı numaralı başka dairenin kararı süzülmez.
 *   - Daire yoksa (KYB, `bilinmeyen_tur` …) kimlik mahkeme + esas + karar numarasıdır; daire adı bilinmediğinden bu üçü aynıysa karar kendisidir.
 * Şema doğrulaması YOKTUR: yalnız kimlik karşılaştırılır; biçimi bozuk bir künye numarası süzmeyi bozmaz (ham değer kullanılır).
 */
function kendiAtifMi(belge: Belge): ((a: Atif) => boolean) | null {
  const k = belge.kunye;
  if (k === null || k.tip !== "karar" || k.karar_no === null) return null;
  const kurum = slug(k.mahkeme);
  const mahkeme = kurum === "yargitay" ? "Yargıtay" : kurum === "danistay" ? "Danıştay" : null;
  if (mahkeme === null) return null;
  if (k.daire !== null) {
    const kendi = atifAnahtari({ tur: "karar", mahkeme, daire: daireyiNormallestir(mahkeme, k.daire), esas_no: k.esas_no, karar_no: k.karar_no });
    return (a) => atifAnahtari(a) === kendi;
  }
  const esas = numaraKimligi(k.esas_no);
  const karar = numaraKimligi(k.karar_no);
  return (a) => a.tur === "karar" && a.mahkeme === mahkeme && numaraKimligi(a.esas_no) === esas && numaraKimligi(a.karar_no) === karar;
}

/** Atıf listesi çıkarılamadıysa `sorgu_yorumu.notlar`a düşen sabit not (içerik ve istisna ayrıntısı içermez). */
export const ATIF_CIKARILAMADI_NOTU = "atıflar çıkarılamadı";
const ATIF_TARAMA_NOTU = `atıflar: belge metninin yalnız ilk ${ATIF_METIN_AZAMI} karakteri tarandı; sonrasındaki atıflar özette yoktur`;
const ATIF_TAVAN_NOTU = `atıflar: ilk ${AYIKLANAN_ATIF_AZAMI} farklı atıftan sonrası ayıklanmadı`;
const ATIF_GOSTERIM_NOTU = `atıflar: özette en çok ${ATIF_AZAMI} atıf (yer elverdiği kadarı) gösterilir; belgede daha fazlası var`;

/**
 * Belge metnindeki atıflar, belgenin kendi künyesi süzülmüş ve `atifMetni` ile yazılmış olarak (metin sırasıyla; boş olabilir) ve listenin eksik olabileceği
 * durumların sabit notları. İstisna fırlatabilir (çağıran `atifSaglayici` yakalar).
 */
export function iskeletAtiflari(belge: Belge): { atiflar: string[]; notlar: string[] } {
  const kendi = kendiAtifMi(belge);
  const ayiklanan = atiflariAyiklaDetay(belge.metin);
  const atiflar = ayiklanan.atiflar.filter((a) => kendi === null || !kendi(a)).map(atifMetni);
  const notlar: string[] = [];
  if (ayiklanan.metinKesildi) notlar.push(ATIF_TARAMA_NOTU);
  if (ayiklanan.atifTavaniAsildi) notlar.push(ATIF_TAVAN_NOTU);
  if (atiflar.length > ATIF_AZAMI) notlar.push(ATIF_GOSTERIM_NOTU);
  return { atiflar, notlar };
}

/**
 * `derinlikUygula`ya verilecek TEMBEL atıf sağlayıcısı ve onun notları. `notlar` sağlayıcı çalıştıktan sonra dolar (çalışmadıysa boş kalır). Ayıklayıcı
 * istisna fırlatırsa atıflar boş döner ve yalnız sabit `ATIF_CIKARILAMADI_NOTU` düşer: istisna iletisi, yığın ve belge metni hiçbir yere yazılmaz.
 */
export function atifSaglayici(belge: Belge): { saglayici: () => string[]; notlar: string[] } {
  const notlar: string[] = [];
  const saglayici = (): string[] => {
    try {
      const ozet = iskeletAtiflari(belge);
      notlar.push(...ozet.notlar);
      return ozet.atiflar;
    } catch {
      notlar.push(ATIF_CIKARILAMADI_NOTU);
      return [];
    }
  };
  return { saglayici, notlar };
}

// --- işlevler ---------------------------------------------------------------------------------------------------------

/** Notu, reddi anlatan satırların ardına koyar: başta kalan notlar yerinde durur. */
function retliNot(zarf: Zarf, not: string | null): Zarf {
  if (not === null) return zarf;
  const { notlar } = zarf.sorgu_yorumu;
  const son = notlar.findLastIndex((n) => n.startsWith("ayrinti.bedesten: ") || n.startsWith("bedesten: "));
  return { ...zarf, sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: notlar.toSpliced(son + 1, 0, not) } };
}

/** Numarayla karar arayan ajanın yolu: `karar_getir`e numara, `karar_ara`ya yalnız `karar_no` yazılınca hata iletisine eklenir. Girdiden yalnız biçimi tutan değer yansır. */
function numaraYolu(ham: unknown): string | null {
  if (typeof ham !== "object" || ham === null) return null;
  const { daire, esas_no, karar_no } = ham as Record<string, unknown>;
  if (daire === undefined && esas_no === undefined && karar_no === undefined) return null;
  // Daire yalnız tanınan adıyla yansır. Ortasında daire yazan esas yalnız Genel Kurulda (ya da dairesiz) `karar_ara`dan geçer.
  const coz = typeof daire === "string" && daire.length <= 100 ? daireCoz(daire) : null;
  const gecerli = typeof esas_no === "string" && (/^\d{4}\/\d{1,9}$/.test(esas_no) || (GENEL_KURUL_ESAS_KALIBI.test(esas_no) && (daire === undefined || (coz !== null && genelKurulMu(coz.ad)))));
  const ara = `karar_ara(${coz === null ? "" : `daire:${JSON.stringify(coz.ad)},`}esas_no:"${gecerli ? (esas_no as string) : "YYYY/N"}")`;
  const tekBasina = esas_no === undefined && karar_no !== undefined ? "karar numarası tek başına aranamaz; " : "";
  return `numarayla: ${tekBasina}önce ${ara} ile arayıp dönen kimlik ile karar_getir çağırın; atfı doğrulamak için kunye_dogrula(metin:"mahkeme, daire, esas ve karar numarası")`;
}

/** `is` girdi hatası verirse ve girdi numara taşıyorsa iletiye `numaraYolu` eklenir. */
async function numaraYoluyla<T>(ham: unknown, is: () => T | Promise<T>): Promise<T> {
  try {
    return await is();
  } catch (hata) {
    const yol = hata instanceof GirdiHatasi ? numaraYolu(ham) : null;
    throw yol === null ? hata : new GirdiHatasi([...(hata as GirdiHatasi).sorunlar, yol]);
  }
}

export const kararAraZarfi = neredenli(async (ctx, girdi) => {
  const g = girdi as KararAraGirdisi;
  const esassiz = (g as { esas_no?: unknown; metin?: unknown } | null)?.esas_no === undefined && (g as { metin?: unknown } | null)?.metin === undefined;
  const zarf = await (esassiz ? numaraYoluyla(g, () => federasyonAra(ctx, g)) : federasyonAra(ctx, g)); // girdiyi kendisi doğrular (GirdiHatasi)
  const arsivVar = (ctx.ekArsiv ?? arsivAl(ctx)) !== null;
  // Arşiv numarayı yalnız yüksek yargıda, 1. sayfada ve tür süzgeci yokken arar; bu yanıtta zaten aradıysa yeniden sorulması bir şey getirmez.
  const arsivAranabilir = arsivVar && (g.sayfa ?? 1) === 1 && g.bedesten_turler === undefined && g.mahkeme_turu === undefined && (g.mahkeme_duzeyi?.includes("yuksek_yargi") ?? true);
  const sonuc = retliNot(
    zarf,
    kararReddiNotu(zarf.sorgu_yorumu.notlar, {
      numarayla: g.esas_no !== undefined || g.karar_no !== undefined,
      sonucVar: zarf.sonuclar.length > 0,
      canlidan: zarf.sonuclar.some((o) => !yalnizArsivden(o)),
      arsivden: zarf.kaynaklar_durumu.some((k) => k.kaynak === ARSIV_KAYNAGI && k.durum === "tamam"),
      arsivOner: arsivAranabilir && (g.nereden === "canli" || zarf.uyari.includes(SOGUK_SUZGEC_UYARISI)),
    }),
  );
  // Kurul konusu: yalnız konu aramasının ilk sayfasında, notların başında.
  const ipucu = g.metin === undefined || g.esas_no !== undefined || g.karar_no !== undefined || (g.sayfa ?? 1) > 1 ? null : kurumIpucu(g.metin, ctx.manifestler);
  // Metne karar atfı yazılmışsa hazır çağrı İLK nottur: boş ya da ilgisiz listeyi okuyan ajan «karar yok» demesin.
  const atif = g.metin === undefined || g.esas_no !== undefined || g.karar_no !== undefined ? null : kararAtfiNotu(g.metin);
  const basNotlari = [atif, ipucu].filter((n) => n !== null);
  return basNotlari.length === 0 ? sonuc : { ...sonuc, sorgu_yorumu: { ...sonuc.sorgu_yorumu, notlar: [...basNotlari, ...sonuc.sorgu_yorumu.notlar] } };
}, true);

/** `nereden: "canli"` ile istenen metin ortak sınıra takıldı: arşivdeki kopya bu sınıra bağlı değildir. Öbür çağrılarda arşive zaten bakılmıştır. */
export const ARSIVDEN_OKUYUN_NOTU = 'arşivdeki kopya bu sınıra bağlı değildir: nereden: "arsiv" ile beklemeden isteyebilirsiniz, orada yoksa söylenir';

/** Null `dayanak_durumu`nun notu: sessiz kalsaydı «madde aynı» diye okunurdu. */
const dayanakYokNotu = (neden: string): string => `dayanak maddeleri denetlenemedi: ${neden}; değişiklik yok demek değildir`;

/**
 * `kararGetir` zincirini yürütür ve metni istenen derinliğe indirir. Kaynak sorunları (`kaynak_erisilemedi`) olduğu gibi döner; geçersiz girdi ve
 * `devam_imleci` hataları `GirdiHatasi`/`DerinlikHatasi` olarak fırlar.
 */
export const kararGetirZarfi = neredenli(async (ctx, girdi) => {
  const g = await numaraYoluyla(girdi, () => girdiDogrula(KararGetirGirdisi, girdi));
  const hedef = g.tr_uri === undefined ? null : ayristir(g.tr_uri.trim());
  if (hedef?.tur === "kanun") throw new GirdiHatasi(["tr_uri: kanun adresi bir karar değildir; mevzuat_getir aracını kullanın"]);
  if (hedef?.tur === "rg") throw new GirdiHatasi(["tr_uri: rg adresi bir karar değildir; fihrist için resmi_gazete_ara aracını, kalem metni için mevzuat_getir(tr_uri) kullanın"]);
  // Reklam Kurulu ve SPK bülteni onlarca karar taşır, tek kararın iskeleti ona uymaz. Bozuk `tr_uri`yi aşağıdaki yol geri çevirir.
  const bulten = g.tr_uri !== undefined && hedef === null ? null : bultenHedefi(g.kimlik ?? g.tr_uri ?? "");
  if (bulten !== null) return bultenGetirZarfi(ctx, bulten, g);
  // İmleç belgenin özetini taşır: arşiv-önce okuma yalnız o özetli kopyayı sunar (aynı belge arşivden ya da canlıdan gelse imleç başka metne uygulanmaz).
  const { zarf, belge, imlecUyusmadi } = await kararGetir(ctx, { ...(g.kimlik === undefined ? {} : { kimlik: g.kimlik }), ...(g.tr_uri === undefined ? {} : { tr_uri: g.tr_uri }) }, { imlecSha: imlecShasi(g.devam_imleci) });
  const depth = derinlikSec(g);
  const sorgu: Record<string, unknown> = { ...g, depth };
  // Arşivdeki kopya imlece uymadı ve başka kopya da gelmedi (canlı kapalı/erişilemez, `korpus:` kimliği): "kaynak erişilemedi/bulunamadı" demek yanıltıcıdır; imleç bu kopyaya ait değildir.
  if (imlecUyusmadi === true && zarf.durum !== "sonuc_var") throw new DerinlikHatasi("devam_imleci_baska_belge", "imleç bu kopyaya ait değil (başka bir kaynak kopyasından üretilmiş): devam_imleci olmadan yeniden okuyun");
  if (zarf.durum !== "sonuc_var" || belge === undefined) {
    const arsivden = g.nereden === "canli" && (ctx.ekArsiv ?? null) !== null && kararSiniriDoluMu(zarf.sorgu_yorumu.notlar);
    return Zarf.parse({ ...retliNot(zarf, arsivden ? ARSIVDEN_OKUYUN_NOTU : null), sorgu });
  }

  // Atıflar yalnız skeleton'da (ve skeleton'a düşen extract'ta) görünür; full ve eşleşen extract metni olduğu gibi döner. Sağlayıcı tembeldir: derinlik katmanı
  // yalnız atıflar çıktıya girecekse çağırır (ayıklama maliyeti ve olası hatası da yalnız o zaman); notlar ancak çağrıldıysa dolar.
  const atif = depth === "full" ? undefined : atifSaglayici(belge);
  // Devam sayfası aynı kararındır: dayanak yalnız ilk sayfada hesaplanır. Alan `null` kalırsa (arşiv kapalı ya da bakılamadı) not bunu söyler; ipucunu düşürmez (her karar kuşkulu görünürdü).
  const ilkSayfa = g.devam_imleci === undefined;
  const ab = ilkSayfa ? (ctx.ekArsiv ?? arsivAl(ctx)) : null;
  const [dayanak] = ab === null ? [] : await dayanakEkleri(ab, [{ metin: belge.metin, karar_tarihi: belge.kunye?.tip === "karar" ? belge.kunye.karar_tarihi : null }]);
  const dayanakDurumu = dayanak?.dayanak_durumu ?? null;
  const dayanakAlani = ilkSayfa ? { dayanak_durumu: dayanakDurumu } : {};
  // Boyu sınırlı görünümde (toplu iş) metin bu alana yer bırakır; alan kısalmaz.
  const metinAzami = ctx.gorunumAzami === undefined ? undefined : ctx.gorunumAzami - JSON.stringify(dayanakAlani).length;
  const cikti = belgeGorunumu(belge, "ana", { depth, sorgu: g.sorgu, max_tokens: g.max_tokens, devam_imleci: g.devam_imleci, atiflar: atif?.saglayici, json_azami: metinAzami });
  const { gorunum, uyarilar, notlar: ozutNotlari, iskelet } = cikti;
  const dayanakNotu = ilkSayfa && dayanakDurumu === null ? [dayanakYokNotu(ab === null ? "arşiv kapalı" : "madde metinlerine bakılamadı")] : [];
  const uyari = benzersiz([...zarf.uyari, ...uyarilar, ...(dayanak?.uyarilar ?? [])]);
  const notlar = benzersiz([...zarf.sorgu_yorumu.notlar, ...ozutNotlari, ...(iskelet ? [TAM_METIN_IPUCU] : []), ...(atif?.notlar ?? []), ...(dayanak?.notlar ?? []), ...dayanakNotu]);
  const sonuc = Zarf.parse({
    ...zarf,
    sorgu,
    uyari,
    sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar },
    belgeler: [{ ...gorunum, ...dayanakAlani }],
    agent_action_hint: ajanIpucu({ durum: zarf.durum, uyari, kaynaklar_durumu: zarf.kaynaklar_durumu, kapsam_notu: zarf.kapsam_notu }),
  });
  return metniSigdir(sonuc, [cikti], ctx.gorunumAzami, { sorgu: depth !== "extract" });
}, true);

export const kararAra = guvenli("karar_ara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> =>
  zarfSonucu(aramayiSigdir(await kararAraZarfi(ctx, girdi), "daire, tarih_bas ve tarih_bit")),
);
export const kararGetirAraci = guvenli("karar_getir", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await kararGetirZarfi(ctx, girdi)));

export const KARAR_ARA_TANIMI = {
  title: "Karar ara",
  description:
    "Türk mahkeme kararlarını (Yargıtay, Danıştay, istinaf, ilk derece, Anayasa Mahkemesi) Bedesten, Yargıtay ve AYM kaynaklarında birlikte arar. " +
    "Düzey verilmezse yalnız Yargıtay ve Danıştay aranır; istinaf, ilk derece, AYM ve Uyuşmazlık Mahkemesi mahkeme_duzeyi ile istenir. " +
    "Boş sonuç, uyari boş olsa da 'karar yok' demek değildir: kaynak bütün kararları taşımaz; Yargıtay ya da Danıştay kararını tek tek kunye_dogrula ile sorun. " +
    "metin ya da esas_no zorunludur. " +
    "Kurul kararları (KVKK, Rekabet, Reklam, RTÜK, SPK, TİHEK, avukat disiplini…) burada değildir, kurum_karari_ara'dadır. " +
    AIHM_SOZU.ara +
    "Yanıt zarfı durum, kaynaklar_durumu, uyari ve agent_action_hint taşır: erişilemeyen kaynak, uygulanamayan süzgeç ve değiştirilen sorgu burada ve sorgu_yorumu.notlar'da görünür. " +
    "Bedesten sonuçları karar tarihine göre sıralıdır (yeni önce), ilgi sırası yoktur; tırnaksız konuda tam ifadeyi taşıyan az sayıda karar 1. sayfanın başına alınır. AYM sonuçları tarihe göre sıralı değildir. toplam kaynağın sayısıdır, alan süzgecinden öncedir. " +
    "Konu sözünü tırnak içinde yazın. Sözcüklerin hepsi zorunludur: az sonuç çıkarsa sözcük azaltın, istinaf ve ilk dereceyi de isteyin. " +
    "Alan verilmezse hukuk, ceza ve idare kararları tarih sırasında karışık gelir; konu belliyse alan verin. " +
    "1. sayfada arşive de bakar, yalnız orada bulunanları sona ekler (kunye.kaynak_kolu: arsiv_sicak | arsiv_soguk; alinma_zamani): bunlar ilgiye göre gelir ve sözcüklerin hepsini taşımayabilir. " +
    "Arşivin büyük bölümünde metin aranmaz: karar orada esas_no ile bulunur (karar_no tek başına yetmez); daire yazılmazsa bütün dairelere bakılır. " +
    "Arşivde bulunmamak kararın olmadığı anlamına gelmez. Metin için sonuçtaki kimlik/tr_uri ile karar_getir çağrılır.",
  sema: KararAraGirdisi,
  alanAciklamalari: KARAR_ARA_ACIKLAMALARI,
} as const;

export const KARAR_GETIR_TANIMI = {
  title: "Karar metnini getir",
  description:
    "Bir mahkeme kararının metnini kademeli getirir. " +
    AIHM_SOZU.getir +
    "depth yazılmazsa sorgu varsa extract (sorgu terimlerini içeren paragraflar), " +
    'yoksa skeleton (künye + hüküm özeti + içindekiler, ~150 token) döner; tam metin için full. Hüküm özeti metinden otomatik çıkarılır (sonundaki "; …" eksik olduğunu gösterir); atıf yapmadan ya da ' +
    "sonuca dayanmadan önce extract ya da full ile doğrulanır. max_tokens ile yanıt bütçelenir; metin kesilirse yanıttaki devam_imleci aynı kimlik, depth ve sorgu ile " +
    "verilerek kalan okunur. nereden yazılmazsa önce arşive (sıcak, soğuk), bulunamazsa canlı kaynağa gider; arşivden gelen metinde kunye.kaynak_kolu arsiv_sicak ya da arsiv_soguk olur. " +
    "Kararın andığı maddelerin karardan sonraki değişikliği belgenin dayanak_durumu alanındadır (underlying_norm_amended uyarısı); null ise bakılamamıştır, değişiklik yok demek değildir.",
  sema: KararGetirGirdisi,
  alanAciklamalari: { ...KARAR_GETIR_ACIKLAMALARI },
} as const;

/** Tanımın manifeste uyan hâli: kapalı Uyuşmazlık Mahkemesi açıklamada ve alanlarda anılmaz (`duzeyMetni`). */
export function manifesteGore({ manifestler }: AracBaglami, t: AracTanimi): AracTanimi {
  const yaz = (metin: string): string => duzeyMetni(manifestler, metin);
  return { ...t, description: yaz(t.description), alanAciklamalari: Object.fromEntries(Object.entries(t.alanAciklamalari ?? {}).map(([alan, a]) => [alan, yaz(a)])) };
}

export function kararAraclariniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "karar_ara", manifesteGore(ctx, KARAR_ARA_TANIMI), (girdi) => kararAra(girdi, ctx));
  aracKaydet(server, "karar_getir", manifesteGore(ctx, KARAR_GETIR_TANIMI), (girdi) => kararGetirAraci(girdi, ctx));
}

