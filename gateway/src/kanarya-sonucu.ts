// Kanarya sonucu: tip ve değerlendirme (Task 12'de `bekci.ts`'teydi, Task 17'de ortak modüle taşındı).
//
// Bekçi (`bekci.ts`, `cloudflare:workers`'a bağlı) işçiden dönen kanarya yanıtını kaynak başına saklarken, kanarya çalıştırıcısı (`kanarya.ts`)
// aynı yanıttan aynı sonucu üretir: değerlendirme tek yerde durur ki ikisi ayrışmasın. Saf hesap; çalışma zamanından bağımsızdır (düz Node'da yüklenir).
//
// Sağlık ölçütü (çağrı TAMAM iken) dört şartın birleşimidir; biri tutmazsa durum `bozuk`:
//   1. `toplam` (kaynağın bildirdiği sayı) ≥ manifestin `beklenen_en_az` ve (yazılıysa) `beklenen_toplam`: ilk sayfası düzgün ama gerisi görünmeyen liste sağlıklı sayılmaz;
//   2. ayrıştırılıp DÖNEN öğe sayısı (`ogeler.length`) ≥ `beklenen_en_az`;
//   3. ayrıştırma kayması uyarısı yok (`KAYMA_UYARILARI` ve `KAYMA_UYARI_ONEKLERI`);
//   4. kaynağın BEKLENEN künye alanları (adaptörün bildirdiği küme: `kanarya-alanlari.ts`) dönen öğelerin yarısından fazlasında boş OLMAMALIDIR (alan kaybı: boş > n/2; n=3'te 2, KVKK n=10'da 6 kayıt; uyarı yazılmasa da kaymadır).
// Beşincisi yalnız sorusu tarih aralığı taşıyan kaynaktadır (bedesten): dönen tarihler aralığın içindedir, değilse kaynak süzgeci uygulamamıştır.
// Yalnız `toplam`a bakmak yetmez: adaptör kaynağın bütün öğelerini ayrıştıramadığında (Bedesten `itemType` olayı, 2026-12-21: `toplam` 3470, 0 öğe,
// `ayristirma_kaymasi_olasi`) kaynak sayıyı bildirdiği için kanarya canlıda "saglikli" görünürdü. Yanıt `AramaSonucu` biçiminde değilse (`AramaSonucu.safeParse` başarısız:
// `ogeler` dizi değil ya da öğesi künye değil, `uyarilar` dizi/metin değil, `toplam` yok ...) de `bozuk`: ayrıştırma ölçülemiyorsa sağlıklı denmez.
// Yeni durum/alan yoktur: sınıf adları ve çıkış biçimi (`KanaryaSonucu`) aynıdır; `bozuk` nedeni çıkışa girmez (sözleşme alanı değildir), yalnız `kanaryaSonucuNedenli`
// ile alınıp bekçi/kanarya GÜNLÜĞÜNE sabit, metinsiz bir kod olarak yazılır.
//
// Kayma sınıflandırması (inceleme B-I1): kanaryaların örneklemi küçüktür (aym/bedesten `boyut: 3`, mevzuat_gov henüz `boyut: 1`: bkz. R-M1 aşağıda), bu yüzden o kayıtlara düşen her kayma
// uyarısı örneklemin önemli bir kısmıdır. Gerçek aym ve bedesten kayıtlarında bu uyarılar yoktur (kaydedilmiş yanıtlarla ölçüldü): sınıflandırma yeni yanlış alarm üretmez.
//   - `ayristirma_kaymasi_olasi`, `eksik_esas_no`: kimliği/türü/tarihi/esas numarası okunamayan öğe atlandı;
//   - `esas_no_bicimi`: numara biçimi kaymış (`YYYY/N` değil): öğe kalır ama `tr_uri` düşer;
//   - `tertip_bilinmiyor` (12b c355279; Bedesten ve mevzuat.gov): Kanun künyesinde Düstur tertibi yok/okunamayan/1–5 dışı: öğe kalır ama `tr_uri` düşer. Kanarya sorguları GÜNCEL bir kanunu (tertip 5)
//     döndürdüğü için gerçek kayıtta çıkmaz (tertip 1–3 eski seri zaten sessizdir): çıkması kaynak biçiminin kaydığı demektir. Uyarı önce değerlendirilir: neden `kayma_uyarisi` olur (`tr_uri` düşünce
//     `alan_kaybi` da tutardı; uyarı daha açıklayıcıdır). Bedesten'in manifest kanaryası içtihat `ara`'sıdır (aşağıda B-M2): mevzuat kolu için ayrı kanarya eklenirse bu sınıflandırma hazırdır;
//   - `bilinmeyen_tur:` (önek): istekte BİLİNEN tür varken tanınmayan tür adı döndü (kod yeniden adlandırılmış olabilir); öğe kalır ama mahkeme/daire/`tr_uri` düşer.
// Kayma sayılmayanlar: `boyut_kirpildi`, `tr_uri_uretilemedi` (tek tuhaf kayıt: KVKK'da karar numarasız satır), `mukerrer_sayi_var:`, `sonuc_tavani_kesildi`, `filtre_yok_sayildi` ve
// öteki bilgi uyarıları. Uyarısız alan kayıpları (kaynak bir alanı yeniden adlandırdı) 4. şartla yakalanır.
//
// Bilinen sınırlar ve kararlar (inceleme Minor'ları):
//   - Çok öğeli kanaryada (kvkk: sayfa başına ~10 satır) alan kaybı öğelerin YARISINDAN FAZLASI boşsa sayılır (tek tuhaf satır alarm vermez; sistematik kayıp verir).
//     Ama uyarılar öğe sayısı bilmez: kvkk adaptörü tek okunamayan satırda bile `ayristirma_kaymasi_olasi` yazar ve kanarya o gün `bozuk` olur (B-M1). Bu fail-safe yöndedir
//     (`kurum_karari_ara` boş sonucu `sonuc_yok` yerine `ayristirma_kaymasi` döner; sonraki günlük kanaryaya kadar en çok 24 saat) ve kabul edilmiştir: oranlı eşik, uyarıya sayı
//     taşımayı (sabit alan kümesi: sözleşme kaydı) gerektirir. Gerçek kayıtlı KVKK sayfasında uyarı yoktur.
//   - Bedesten kanaryası tek (içtihat `ara`), kaynak iki API ailesidir (içtihat + mevzuat; B-M2). `bozuk` durumu mevzuat akışlarını da etkiler (`araclar/mevzuat.ts`: "Bedesten kanaryası
//     bozuk → yokluk kanıtı sayılmadı"); tersine mevzuat uçlarındaki kayma kanaryaya görünmez. Davranış önceden de böyleydi; kapsam burada belgelendi, ayrı kanarya ayrı karardır.
//   - `filtre_yok_sayildi` (mevzuat_gov): "kaynak ifadeyi uygulamamış olabilir" uyarısı kayma SAYILMAZ (B-M5). Etkinleştirmede (2026-12-23)
//     gerçek kayıtta bu uyarı çıkmadı; tek kayıt olduğu için karar değişmedi (yanlış alarm riski).
//   - R-M1 (inceleme): `boyut: 1` kanaryada alan kaybı kuralı (boş > n/2) tek kayıtta "o kayıttaki tek boş alan" demektir: meşru ama boş tek alan (ör. etiketi olmayan tek karar) kaynağı bir cron boyunca
//     `bozuk` gösterirdi. Karar (a): AKTİF aym ve bedesten kanaryaları `boyut: 3` (aynı tek istek; `test/kanarya-alanlari.test.ts` aktif kaynakta sayısal `boyut` ≥ 3'ü denetler); alan kayıtların yarısından fazlasında boşsa (n=3'te 2, KVKK n=10'da 6)
//     kayıp sayılır (kural `kayipAlanlar`: boş > n/2), tek seyrek kayıt tolere edilir. Fail-safe korunur: gerçek sapma (alan yeniden adlandı) her kayıtta boşluk üretir ve yine `bozuk` olur; kayma UYARILARI örneklenen herhangi bir
//     kayıtta bozuk sayılır (uyarılar öğe sayısı bilmez; yukarıdaki B-M1 ile aynı fail-safe). (b) "alan kaybı yalnız ardışık iki kanaryada bozuk" REDDEDİLDİ: durum (DO) gerektirir, oysa bu hesap
//     bekçi DO'sunda ve cron `kanarya.ts`'te durumsuz yinelenir (iki yerde farklı hüküm çıkardı); kanarya sorguları belirlenimcidir (aynı seyrek kayıt ertesi gün de örneklenir: ardışıklık onu aşmaz);
//     gerçek sapmanın tespitini bir cron geciktirirdi. Kanıt sınıfı notu: kaydedilmiş gerçek yanıtlar `size/pageSize: 1` ile alındı (`tools/olcum/hedefler.yaml`); öğe yapısı boyuta bağlı değildir
//     ama 2. ve 3. öğe ilk canlı kanaryada (Task 13/14) ilk kez görülür. mevzuat_gov: `boyut: 3`; gerçek kayıtta sorgu iki kanun döndürdü (docs/olcum/2026-12-23-kaynak-acma.md).
//   - R2-M1 (yeniden inceleme; denetleyici kararı: KATI KALIR): kayma UYARISI kaynaklı alarm örneklemde tek kayıtta bile tetiklenir. Uyarı adaptörün kendi algıladığı anomalidir (fail-safe); nedeni günlükte
//     (`neden: kayma_uyarisi`) görünür, bu yüzden tek kayıt için eşik gevşetilmez.
//   - Her kaynağın `beklenen_en_az` değeri döndürebileceği öğe sayısını (`boyut`) aşmamalıdır; `test/kanarya-alanlari.test.ts` bunu manifestlerde denetler (B-M6).

import { listeBilgisi } from "./liste-bilgisi";
import { AramaSonucu, istanbulZamani, type CagriSonucu, type Sebep } from "./tipler";

/** Ayrıştırma/numara kaymasını gösteren uyarılar (tam eşleşme). Her ad `tipler.ts` `BILINEN_UYARILAR`'da kayıtlıdır (`test/kanarya-sonucu.test.ts` denetler). */
export const KAYMA_UYARILARI = ["ayristirma_kaymasi_olasi", "eksik_esas_no", "esas_no_bicimi", "tertip_bilinmiyor"] as const;

/** Kaymayı gösteren uyarı önekleri (`<önek><değer>` biçimli uyarılar). Her önek `tipler.ts` `BILINEN_UYARI_ONEKLERI`'nde kayıtlıdır. */
export const KAYMA_UYARI_ONEKLERI = ["bilinmeyen_tur:"] as const;

/**
 * `bozuk` nedeni (günlük kodu; metinsiz, sabit küme). Değerlendirme sırası: biçim → toplam eşiği → kayma uyarısı → öğe sayısı eşiği → alan kaybı → tarih aralığı; ilk tutmayan şart nedendir
 * (0 öğe + kayma uyarısı: kök neden kaymadır).
 */
export const KANARYA_BOZUK_NEDENLERI = ["yanit_bicimi", "esik_toplam", "kayma_uyarisi", "esik_oge", "alan_kaybi", "aralik_disi"] as const;
export type KanaryaBozukNedeni = (typeof KANARYA_BOZUK_NEDENLERI)[number];

/** Manifestin `kanarya` bloğundan bakılanlar; `beklenen_toplam` yalnız `toplam`a uygulanır. */
export type KanaryaOlcutu = { readonly beklenen_en_az: number; readonly beklenen_toplam?: number | null; readonly govde?: Readonly<Record<string, unknown>> | undefined };

export type KanaryaSonucu = {
  kaynak: string;
  /** ISO 8601, `+03:00`. */
  zaman: string;
  /**
   * `saglikli`: çağrı tamam, `toplam` ve dönen öğe sayısı ≥ manifestin `beklenen_en_az`, ayrıştırma kayması uyarısı ve beklenen künye alanı kaybı yok; `bozuk`: çağrı tamam ama
   * bunlardan biri tutmuyor (eşiğin altı, `toplam` yok, öğe ayrıştırılamadı, kayma uyarısı, alan kaybı, biçimsiz yanıt); `erisilemedi`: çağrı başarısız.
   */
  durum: "saglikli" | "bozuk" | "erisilemedi";
  toplam: number | null;
  /** Yalnız `erisilemedi` iken. */
  sebep?: Sebep;
};

/**
 * Künye alanı dolu mu: `null`/`undefined`, boş ya da yalnız boşluktan oluşan metin ve boş dizi BOŞtur. `0` ve `false` doludur (değer taşırlar); nesne doludur.
 */
export function alanDoluMu(deger: unknown): boolean {
  if (deger === null || deger === undefined) return false;
  if (typeof deger === "string") return deger.trim() !== "";
  if (Array.isArray(deger)) return deger.length > 0;
  return true;
}

/**
 * Öğelerin YARISINDAN FAZLASINDA boş olan beklenen alanlar (`alanlar` sırasıyla). Öğede hiç bulunmayan alan adı boştur (yeniden adlandırma/yanlış bildirim sessiz geçmez).
 * Öğe yoksa hiçbir alan kayıp sayılmaz: öğe sayısı ayrı bir ölçüttür (`esik_oge`).
 */
export function kayipAlanlar(ogeler: readonly unknown[], alanlar: readonly string[]): string[] {
  if (ogeler.length === 0) return [];
  return alanlar.filter((alan) => {
    const bos = ogeler.filter((oge) => typeof oge !== "object" || oge === null || !alanDoluMu((oge as Record<string, unknown>)[alan])).length;
    return bos * 2 > ogeler.length;
  });
}

/**
 * Kanarya çağrısının sonucunu `KanaryaSonucu`na çevirir. `simdi` epoch ms. `beklenenAlanlar`: kaynağın adaptörünün bildirdiği beklenen künye alanları
 * (`kanaryaBeklenenAlanlar`, `kanarya-alanlari.ts`); verilmezse alan denetimi yapılmaz.
 */
export function kanaryaSonucu(kaynak: string, olcut: number | KanaryaOlcutu, sonuc: CagriSonucu, simdi: number, beklenenAlanlar: readonly string[] = []): KanaryaSonucu {
  return kanaryaSonucuNedenli(kaynak, olcut, sonuc, simdi, beklenenAlanlar).sonuc;
}

/** `kanaryaSonucu` ve `bozuk` ise nedeni (`KanaryaBozukNedeni`); `saglikli` ve `erisilemedi` için `neden` null (erişilemezliğin nedeni `sonuc.sebep`tir). */
export function kanaryaSonucuNedenli(
  kaynak: string,
  olcut: number | KanaryaOlcutu,
  sonuc: CagriSonucu,
  simdi: number,
  beklenenAlanlar: readonly string[] = [],
): { sonuc: KanaryaSonucu; neden: KanaryaBozukNedeni | null } {
  const zaman = istanbulZamani(simdi);
  if (!sonuc.tamam) return { sonuc: { kaynak, zaman, durum: "erisilemedi", toplam: null, sebep: sonuc.sebep }, neden: null };
  const veri = sonuc.veri;
  const ham = typeof veri === "object" && veri !== null ? (veri as { toplam?: unknown }).toplam : undefined;
  const toplam = typeof ham === "number" && Number.isInteger(ham) && ham >= 0 ? ham : null;
  const neden = bozukNedeni(veri, typeof olcut === "number" ? { beklenen_en_az: olcut } : olcut, beklenenAlanlar);
  return { sonuc: { kaynak, zaman, durum: neden === null ? "saglikli" : "bozuk", toplam }, neden };
}

/** Şartların (dosya başı) ilk tutmayanı; hepsi tutuyorsa `null`. `veri` `AramaSonucu` biçimli olmalı (öğeler künye, `uyarilar` yoksa uyarı yok). */
function bozukNedeni(veri: unknown, { beklenen_en_az: beklenenEnAz, beklenen_toplam, govde = {} }: KanaryaOlcutu, beklenenAlanlar: readonly string[]): KanaryaBozukNedeni | null {
  const arama = AramaSonucu.safeParse(veri);
  if (!arama.success) return "yanit_bicimi";
  const { ogeler, toplam, uyarilar } = arama.data;
  if (toplam === 0 && ogeler.length === 0 && listeBilgisi(uyarilar).dokum !== null && !uyarilar.some(kaymaUyarisiMi)) return null; // tanınan ama yılın ilk duyurusunu bekleyen sayfa (KGK, ocak–şubat)
  if (toplam < Math.max(beklenenEnAz, beklenen_toplam ?? 0)) return "esik_toplam";
  if (uyarilar.some(kaymaUyarisiMi)) return "kayma_uyarisi";
  if (ogeler.length < beklenenEnAz) return "esik_oge";
  if (kayipAlanlar(ogeler, beklenenAlanlar).length > 0) return "alan_kaybi";
  const { tarih_bas: bas, tarih_bit: bit } = govde;
  const disarida = (gun: string): boolean => (typeof bas === "string" && gun < bas) || (typeof bit === "string" && gun > bit);
  if (ogeler.some((o) => o.tip === "karar" && o.karar_tarihi !== null && disarida(o.karar_tarihi))) return "aralik_disi";
  return null;
}

function kaymaUyarisiMi(uyari: string): boolean {
  return (KAYMA_UYARILARI as readonly string[]).includes(uyari) || KAYMA_UYARI_ONEKLERI.some((onek) => uyari.startsWith(onek));
}
