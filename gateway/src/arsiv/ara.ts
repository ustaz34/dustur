// Arşiv kolu araması (Görev 6): sıcak FTS5 (bm25) + anlam (Vectorize) + atıf anahtar araması + soğuk künye. Spec §5.3, §5.4.
//
// Akış (`arsivAra`):
//   1. Beş alt sorgu PARALEL başlar: sıcak FTS5 (ilk `ADAY_SAYISI` parça), anlam araması (`anlamAra`, topK `ADAY_SAYISI`), atıf anahtar araması (aşağıda), soğuk künye (yalnız `kunye` alanı varsa) ve sıcakta numara
//      araması (`sicakNumarayla`; yalnız `kunye`de esas ya da karar numarası varsa): canlıdan açılıp arşive alınmış yeni karar soğuk dizinde yoktur.
//   2. Her alt sorgu, paylaşılan süre bütçesine (`ARSIV_BUTCESI_MS`'i aşamaz) `Promise.race` ile bağlanır; bütçeyi aşanın sonucu ATILIR (`*_zaman_asimi` uyarısı), kalanlar döner.
//   3. Sıcak iki liste (FTS, anlam) parça düzeyinden BELGE düzeyine indirilir ve RRF ile birleşir (`rrf`, k = `RRF_K`). Soğuk künyeler ayrı gruptur (metin araması olmadığından RRF'e girmez).
//      Vektörü henüz üretilmemiş belge (`indeks_durumu` `tamam` değil) anlam listesinde hiç bulunamaz. `tur: "mevzuat"`ta, anlam listesi doluysa, eksik payı kelime sırasından doldurulur. Karar ve türsüz aramada doldurulmaz:
//      vektörsüz karar çoktur, doldurma yalnız anlamla bulunan kararı listenin sonuna iter.
//   4. Atıf aramasının bulduğu belgeler (varsa) RRF'e GİRMEZ: sonuç listesinin BAŞINA konur (`skor = ATIF_SKORU`, her RRF skorundan büyük), RRF sonucundaki kopyaları atılır.
//
// Hata sözleşmesi: `arsivAra` kaynak/D1/Vectorize/gömme hatası nedeniyle ASLA fırlatmaz; düşen kol `uyarilar`a yazılır, kalan kollar döner (arşiv hatası canlı kolu bozmaz, spec §7).
// Yalnız çağıran hatası fırlar: geçersiz `tur`, `mahkemeler`, `butceMs` ya da RRF `k` (`RangeError`). Uyarı adlarının KAPALI kümesi `ARSIV_KOLU_UYARILARI`, önekleri `ARSIV_KOLU_UYARI_ONEKLERI`
// (üç önek: `hata/` kol düştü, `atlandi/` kol bilerek atlandı, `kesildi/` sonuç kesildi). Bu önekler `tipler.ts` `BILINEN_UYARI_ONEKLERI`'ne, `zarf.schema.json` `x-bilinen-onekler`'ine ve Python `zarf.py`'ye
// Görev 12a'da KAYDEDİLDİ (dört taraf + bedesten testlerinin tam-eşitlik denetimi birlikte değişti; test/arsiv/zarf-alanlari.test.ts eşitliği denetler); bu dosya yalnız adları üretir.
// `soguk_desteklenmiyor` `atlandi/` altındadır (Görev 12a ek 5): dizin kullanamayan künye filtresi (dairesiz tek uçlu tarih…) bir ARŞİV HATASI değil, kolun bilerek atlanmasıdır.
// `okuma_kotasi` da `atlandi/` altındadır (son inceleme R1 I-1): FTS5 sorgusu ve TÜM soğuk künye sorguları D1 OKUNAN SATIR kotasına (`d1_okunan_satir`, `okuma-kotasi.ts`) bağlıdır; sayaç dolunca o alt sorgu
// ÇALIŞTIRILMAZ (tahmin ayrılamaz), kalan kollar (atıf anahtar araması, anlam, künye) döner ve canlı kaynak etkilenmez.
//
// Salt numara sorgusu (`6098 m.49`, `2023/567`, `E. 2023/567 K. 2024/100`, `Yargıtay 3. Hukuk Dairesi 2023/567 E.`, `karar tarihi 12.05.2021`): `normalMetin` belirteçlerinden durak sözcükler ve etiket
// sözcükleri (kanun/madde/esas/karar/tarih/numara/sayı…, mahkeme-daire adları) atılınca geriye yalnız rakam / `567e` / `madde_N` / `kanun_N` kalıyorsa sorgu "salt"tır. Etiket eşleşmesi KÖKLE DEĞİL,
// normalleştirilmiş belirtecin YÜZEY ÖNEKİYLE yapılır (`numarasını`, `dairesinin`, `kararlarında`… hepsi etikettir; kökleyicinin tutarsız kırpması kapıyı delemez).
// Anlamı olmayan böyle bir sorgu için `anlamAra` HİÇ çağrılmaz (gömme yok, Vectorize yok, günlük sorgu kotası harcanmaz, uyarı yok).
//
// Atıf önceliği (spec §5.3 "madde numarası ya da kanun numarası tam eşleşirse sabit bir öne çıkarma"). Ölçülmemiş bir davranıştır (Görev 0 saf OR + bm25 ölçtü), bu yüzden SKORLAMA SORGUSUNUN DIŞINDADIR:
// FTS sıralaması bm25'tir ve atıftan etkilenmez (mevzuat aramasında konuyu başlığında taşıyan madde ayrıca öne alınır: aşağıda BAŞLIK SIRASI). Önceliği `ATIF_ONCELIGI_MODU` belirler ("kapali" | "cift" | "salt_ve_cift"; varsayılan "salt_ve_cift"; Görev 14 ölçmeden DEĞİŞTİRİLMEZ):
//   - ÇİFT (`cift`, `salt_ve_cift`): sorguda hem kanun numarası (`6098 sayılı`, `6098 m.49`'daki çıplak numara) hem madde numarası varsa doğrudan ANAHTAR araması:
//     `belge.kimlik IN (tr://kanun/N…) AND parca.madde_no IN (…)`. `UNIQUE(belge_kimlik, sira)` dizininin önekini kullanır; kanun numarası parçanın metninde bulunmadığından FTS tek başına bulamaz.
//   - SALT KANUN (yalnız `salt_ve_cift`): sorgu yalnız kanun numarasıysa (`6098`, `Kanun numarası 6098`) kanunun ilk parçası (`sira = 0`) gelir. KARAR etiketi (esas/karar/tarih, mahkeme-daire adı) olan sorguda
//     çıplak sayı yıl ya da esas/karar numarasıdır (`Yargıtay 2004 kararları`, `tarih 1923`, `no 5`): kanun sayılmaz, anahtar araması YAPILMAZ; sorgu yine salt kalır (vektör kolu çalışmaz). `atifCoz` ayrıntılar.
//   - Madde numarası YALNIZ (`madde 49`, `TBK m.49`): anahtar araması YOKTUR (`madde_no` dizinli değildir, `parca` taraması gerekirdi); FTS terimi `madde_49` saf bm25 ile eşleşir.
//   - 1960 ÖNCESİ KANUN (tertip 1–3): adresi yoktur, numarası arşivdeki kaynak kimliğine çevrilir (`atifKimlikleri`); numarayı iki seri taşıyorsa ikisi de gelir, sırayı ifadedeki ad belirler. Karar aramasında bakılmaz.
//   Çakışma korumaları: `N sayılı KHK/CBK/Cumhurbaşkanlığı Kararnamesi/Kanun Hükmünde Kararname/yönetmelik/tebliğ/tüzük` yakınındaki numara kanun sayılmaz (KHK/CBK/yönetmelik belge kimlikleri `tr://kanun/N` DEĞİLDİR ve künyeden
//   üretilmez, `kunyedenUri`); `geçici madde N` → `madde_no = gecici_N`, `ek madde N` → `ek_N`, `mükerrer madde N` → `mukerrer_N` (parcala.ts biçimi).
//
// MAHKEME SÜZGECİ (S11; yalnız `tur: "karar"`). İstenen mahkemeler (`mahkemeler`: `tr://<mahkeme>/…` adresindeki ad; korpusun emsal kararları için `emsal`) adaylar seçilmeden ÖNCE süzülür. Sonradan süzülseydi sayıca üstün
// mahkemenin kararları (sıcakta AYM) ilk `ADAY_SAYISI` yeri doldurur, istenen mahkemenin kararı hiç aday olmazdı. FTS5'te kimliğin öneki mahkemeyi ve türü birlikte söyler: eşleşen parçaların `belge` satırına bakılmaz. Öneki
// mahkemesini söylemeyen karar (`bedesten:…`, `korpus:yargitay:…`) iki kolda da süzülmez, çağıran onu künyesinden süzer. Anlam kolunda aynı adlar Vectorize süzgecine gider (`anlamAra`).
//
// BAŞLIK SIRASI (yalnız `tur: "mevzuat"`). Kelime listesi belgeye indirilmeden önce, anılan kanunun kendi listesi de (`kanun`) `basligaGore`den geçer: sorgunun bütün sözcüklerini kenar başlığında taşıyan maddeler öne gelir, kalanı bm25 sırasındadır
// (`baslik-sirasi.ts`). Birleşik sırada da öyledir (`basligiOneAl`): yoksa konuyu düzenleyen madde, iki listede orta sırada duran kanunların gerisine düşer. Kanunun birleşik sırada seçilmiş parçası (anlam kolunun bulduğu
// madde) başlıklı maddeye yer açınca yanıttan düşmez, `digerParcalar`ın başına geçer. Aday sayısı ve D1 sorguları değişmez; anlam listesi, karar,
// Resmî Gazete ve türsüz arama etkilenmez.
//
// Yeniden sıralayıcı KAPALIDIR (`RERANKER_ACIK`, rapor §3: recall@10 10 yapılandırmanın 9'unda düştü): bu kolda reranker çağrısı yoktur.
//
// Günlük: yalnız kol adları, sayılar ve süre (FTS/atıf için D1 `meta.rows_read` ve `meta.duration`); sorgu metni, alıntı ve hata iletisi ASLA yazılmaz.

import { numaraAyir } from "../atif-ayikla";
import { pyKirp } from "../py-bosluk";
import { kanunUri } from "../tr-uri";
import type { ArsivBaglami } from "./baglam";
import { basligaGore, basligiTasiyanlar } from "./baslik-sirasi";
import { numaraninKanunlari, numaraSirasi } from "./kanun-numarasi";
import { KANUN_ADRES_ONEKI } from "./kanun-seri";
import { FTS_SIRALAMA, SORGU_AZAMI_KARAKTER, SORGU_AZAMI_TERIM, SORGU_DURAK_SOZCUKLERI, ftsSorgusu, kokMetin, normalMetin } from "./normal";
import { OkumaKotasiDolu, okumaKotasiyla } from "./okuma-kotasi";
import { ALINTI_AZAMI_KARAKTER, alintiYap, gunluk } from "./sicak-depo";
import { dairesizNumaraMi, KORPUS_EMSAL_ONEKI, SOGUK_SINIR_AZAMI, SogukSorguHatasi, sogukKunyeAra, sogukSorguDestekleniyorMu, type SogukKunyeFiltresi } from "./soguk";
import { ARSIV_BUTCESI_MS, D1_OKUMA_TAHMINI_FTS, D1_OKUMA_TAHMINI_FTS_KANUN_ICI, D1_OKUMA_TAHMINI_NUMARA, D1_OKUMA_TAHMINI_SICAK_KARAR_NO, RRF_K, type ArsivIsabeti, type KaynakKolu, type SogukKunye } from "./tipler";
import { ANLAM_TOPK_AZAMI, AnlamAramaHatasi, anlamAra } from "./vektor";

// --- sabitler -------------------------------------------------------------------------------------------

/** Uyarı önekleri: `hata/` bir kol düştü, `atlandi/` bir kol bilerek atlandı (çağıran hatası olabilir), `kesildi/` sonuç kesildi. */
export const ARSIV_KOLU_UYARI_ONEKLERI = ["arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/"] as const;
const HATA = ARSIV_KOLU_UYARI_ONEKLERI[0];
const ATLANDI = ARSIV_KOLU_UYARI_ONEKLERI[1];
const KESILDI = ARSIV_KOLU_UYARI_ONEKLERI[2];
/** `arsivAra`nın üretebileceği TÜM uyarılar (kapalı küme; test her yolu tetikler ve üretilenin bu kümede olduğunu doğrular). */
export const ARSIV_KOLU_UYARILARI = [
  `${HATA}fts`, // sıcak FTS5 sorgusu başarısız
  `${HATA}fts_zaman_asimi`, // ... bütçeyi aştı
  `${HATA}kota`, // `anlamAra`: günlük Vectorize sorgu tavanı doldu
  `${HATA}embed`, // `anlamAra`: gömme başarısız
  `${HATA}vektor`, // `anlamAra`: Vectorize sorgusu başarısız (bilinmeyen anlam hatası da)
  `${HATA}d1`, // `anlamAra`: kota sayacı ya da D1 birleştirmesi başarısız
  `${HATA}vektor_zaman_asimi`, // gömme + Vectorize + D1 birleştirmesi bütçeyi aştı
  `${HATA}atif`, // atıf anahtar araması ya da sıcakta numara araması başarısız
  `${HATA}atif_zaman_asimi`,
  `${HATA}soguk`, // soğuk künye sorgusu başarısız
  `${HATA}soguk_zaman_asimi`,
  `${ATLANDI}soguk_desteklenmiyor`, // künye filtresi dizin kullanamıyor (dairesiz ve numarasız tek uçlu tarih, 256 karakteri aşan alan… `sogukSorguDestekleniyorMu` false): kol BİLEREK atlandı, tam tarama ASLA
  `${ATLANDI}soguk_tur`, // `kunye` verildi ama `tur` mevzuat/rg: soğuk katman yalnız karar içerir
  `${ATLANDI}okuma_kotasi`, // D1 okunan satır kotası (`d1_okunan_satir`) doldu: FTS5, soğuk künye ya da sıcakta numara sorgusu ÇALIŞTIRILMADI (kalan kollar döner; hata değil, canlı kaynak etkilenmez)
  `${KESILDI}soguk`, // soğuk künye sonucu `sogukAzami`ya kesildi
] as const;
export type ArsivKoluUyarisi = (typeof ARSIV_KOLU_UYARILARI)[number];

/** Her sıcak kolun getirdiği en çok parça (spec §5.4: "ilk 50"); karar aramasının kelime kolunda en çok karar (`kararBasina`). */
export const ADAY_SAYISI = Math.min(50, ANLAM_TOPK_AZAMI);
/**
 * `arsivAra`'nın döndürdüğü en çok belge, iki kümenin her biri için: sözcük ya da atıfla bulunanlar ve yalnız anlamla bulunanlar. Birlikte sayılsalardı, çoğu gösterilmeyecek olan anlam sonuçları
 * (`ANLAM_YALNIZ_AZAMI`) sözcükle bulunanları dışarıda bırakırdı. Üst katman (Görev 12a) canlı sonuçlarla birleştirirken ayrıca keser.
 */
export const ARSIV_ISABET_AZAMI = 20;
/** Anılan kanunun (`ArsivAramaGirdisi.kanun`) kelime aramasından alınan parçalarının en çoğu: birkaç parçaya bölünmüş maddeler ve cetveller elenince 5 maddeye yeter. */
export const KANUN_PARCA_AZAMI = 15;
/** `kanunIci`: kelime sırasındaki ilk kaç kanunun maddeleri verilir. Çağıran birleşik sıranın ilk 3 kanununa bakar; hangileri olduğu birleştirmeden sonra belli olduğundan fazlası alınır. */
export const KANUN_ICI_KANUN_AZAMI = 12;
/** `kanunIci`: kanun başına en çok parça. Ölçülen 1.017 listenin 1.005'inde 10 maddeye yetti (bölünmüş maddenin her parçası sayılır). */
export const KANUN_ICI_PARCA_AZAMI = 20;
/**
 * İstenen maddenin kelime puanı kanunun en iyi parçasınınkinin bu kadarını bulmuyorsa madde konuyu tutmuyordur. Ölçüldü (tur 6, konu tek başına arandı): 150 konunun doğru maddesinden 137'si tuttu; aynı kanunların öbür maddelerinin
 * %22'si konunun en az bir sözünü taşıyor, bu sınırla %13'ü kaldı.
 */
const ISTENEN_MADDE_ORANI = 0.2;
/** Yalnız anlam kolunun bulduğu belgelerden (`yalnizAnlam`) en çok bu kadarı gösterilir, en yakınları; karar ve mevzuatta aynı. Alt eşiği geçen ilgisiz belge dizinle birlikte çoğalır. Sınırı kollar uygular. */
export const ANLAM_YALNIZ_AZAMI = 5;
/** `arsivAra`'nın döndürdüğü en çok soğuk künye (fazlası kesilir ve `arsiv_kolu_kesildi/soguk` uyarısı yazılır). */
export const SOGUK_KUNYE_AZAMI = 20;
/** Dairesi yazılmamış numara birçok dairede tutar (canlıda bir esas numarası 42 kararda çıktı): alan ve düzey süzgeci hepsini görsün diye sınır yüksektir. */
export const SOGUK_DAIRESIZ_AZAMI = SOGUK_SINIR_AZAMI - 1;
export const sogukAzami = (f: SogukKunyeFiltresi): number => (dairesizNumaraMi(f) ? SOGUK_DAIRESIZ_AZAMI : SOGUK_KUNYE_AZAMI);
/** Atıf boyutu başına en çok değer (SQL parametresi ve sorgu maliyeti sınırı). */
const ATIF_AZAMI = 8;
/** Atıf anahtar aramasının döndürdüğü en çok parça (bir madde birden çok parçaya bölünmüş olabilir; belge düzeyine inince ≤ `ATIF_AZAMI`). */
const ATIF_PARCA_AZAMI = 16;
/** Atıf anahtar aramasının bulduğu belgelerin `skor`'u: her RRF skorundan (≤ 2/(k+1)) büyüktür, bu yüzden skora göre sıralayan tüketici de bunları başa koyar. Skor "tam eşleşme"dir, RRF değildir. */
export const ATIF_SKORU = 1;

/**
 * Atıf önceliği modu (bkz. dosya başı). `"kapali"`: anahtar araması yok. `"cift"`: yalnız kanun+madde çifti. `"salt_ve_cift"`: çift + salt kanun numarası sorgusu.
 * Ölçülmemiş davranış: Görev 14 ölçmeden DEĞİŞTİRİLMEZ.
 */
export type AtifOnceligiModu = "kapali" | "cift" | "salt_ve_cift";
export const ATIF_ONCELIGI_MODU: AtifOnceligiModu = "salt_ve_cift";

// --- RRF ------------------------------------------------------------------------------------------------

/**
 * Karşılıklı sıra birleştirme (RRF). Her liste önce BELGE düzeyine indirilir (aynı belgenin ilk = en iyi parçası kalır; sıra, belgeler arasındaki 1 tabanlı sıradır), sonra
 * `skor(belge) = Σ_liste 1 / (k + sıra)`. Aynı belgenin alıntısı (`parca_sira`, `madde_no`, `alinti`, `kaynak_kolu`) belgenin en iyi (en küçük) sırayı aldığı parçadan gelir; eşitlikte önce gelen liste.
 * Çıktı `skor` azalan sıradadır (eşitlikte: en iyi sıra, sonra ilk görülme); her öğenin `skor`'u RRF skorudur. Girdi dizilerini değiştirmez.
 * `vektorsuz`: anlam listesinde bulunamayacak belgeler; kelime listesindeki payları iki kez sayılır (eksik pay, kelime sırasıyla doldurulur). Yalnız mevzuat aramasında verilir: yalnız anlamla bulunan belge en çok 1/61 alır,
 * payı iki kez sayılan 50. belge bile 2/110; karar aramasında en yakın karar bütün vektörsüzlerin ardına düşerdi. Mevzuatta bedeli: anlam aramasının bulmadığı vektörlü belge, kelime listesinde önde olsa da
 * vektörsüzün gerisine düşer. Ölçüm (yerel arşiv, en büyük 64 kanun vektörlü, yapay anlam listesi; 164 konu, doğru madde ilk 5 kayıtta): bu kuraldan ve `basligiOneAl`dan önce 91-105, sonra 107-126; vektörsüz kanunların 46 konusunda 5-17, sonra 27
 * (yalnız kelime aramasıyla da 27). Payı anlam listesinin kapsamına göre küçültmek ilk kaydı biraz iyileştirdi, ama liste birkaç kanunda toplanınca vektörsüzler yeniden geriledi (27 yerine 24,7).
 * @throws RangeError `k` negatif ya da sonlu değilse.
 */
export function rrf(listeler: ArsivIsabeti[][], k: number = RRF_K, vektorsuz: ReadonlySet<string> = new Set()): ArsivIsabeti[] {
  if (typeof k !== "number" || !Number.isFinite(k) || k < 0) throw new RangeError("rrf_k_gecersiz");
  type Birikim = { isabet: ArsivIsabeti; skor: number; enIyi: number; gorulme: number };
  const birikim = new Map<string, Birikim>();
  for (const liste of listeler) {
    const gorulen = new Set<string>();
    let sira = 0;
    for (const isabet of liste) {
      if (gorulen.has(isabet.belge_kimlik)) continue; // belge düzeyine indirme: listedeki ilk (en iyi) parça
      gorulen.add(isabet.belge_kimlik);
      sira++;
      let b = birikim.get(isabet.belge_kimlik);
      if (b === undefined) {
        b = { isabet, skor: 0, enIyi: Number.POSITIVE_INFINITY, gorulme: birikim.size };
        birikim.set(isabet.belge_kimlik, b);
      }
      b.skor += (vektorsuz.has(isabet.belge_kimlik) ? 2 : 1) / (k + sira);
      if (sira < b.enIyi) {
        b.enIyi = sira;
        b.isabet = isabet;
      }
    }
  }
  const ESIT = 1e-12; // toplama sırası kayan nokta gürültüsü bırakabilir; gerçek skor farkları ≥ 1e-5 mertebesindedir
  return [...birikim.values()]
    .sort((a, b) => (Math.abs(b.skor - a.skor) > ESIT ? b.skor - a.skor : a.enIyi - b.enIyi || a.gorulme - b.gorulme))
    .map((b) => ({ ...b.isabet, skor: b.skor }));
}

/**
 * Birleşik sırada başlığı konuyu taşıyan kanunlar öne geçer (kendi aralarında puan sırasıyla) ve o maddeyle görünür. Puanı arkasındakinden düşük kalanınki onunkine eşitlenir: `skor` sıraya uyar.
 */
function basligiOneAl(sirali: readonly ArsivIsabeti[], baslikta: readonly ArsivIsabeti[]): ArsivIsabeti[] {
  const maddesi = new Map([...baslikta].reverse().map((i) => [i.belge_kimlik, i])); // kanunun bu maddelerinden ilki
  const one = sirali.flatMap((i) => (maddesi.has(i.belge_kimlik) ? [{ ...maddesi.get(i.belge_kimlik)!, skor: i.skor }] : []));
  const kalan = sirali.filter((i) => !maddesi.has(i.belge_kimlik));
  return [...one.map((i) => ({ ...i, skor: Math.max(i.skor, kalan[0]?.skor ?? 0) })), ...kalan];
}

/** Tek belgenin parçaları, listelerdeki sıralarının RRF toplamıyla (`rrf` belgeleri birleştirir). */
function parcaRrf(listeler: readonly (readonly ArsivIsabeti[])[]): ArsivIsabeti[] {
  const birikim = new Map<number | null, ArsivIsabeti>();
  for (const liste of listeler)
    for (const [i, p] of liste.entries()) {
      const onceki = birikim.get(p.parca_sira);
      birikim.set(p.parca_sira, { ...(onceki ?? p), skor: (onceki?.skor ?? 0) + 1 / (RRF_K + i + 1) });
    }
  return [...birikim.values()].sort((a, b) => b.skor - a.skor);
}

// --- atıf çözümü ----------------------------------------------------------------------------------------

/** Sorgudaki atıflar: `maddeler` (`madde_no` biçimi: `"49"`, `"5_a"`, `"gecici_5"`, `"ek_2"`), `kanunUriler` (`tr://kanun/N`), `salt` (sorgu yalnız atıf/numara etiketlerinden ve numaralardan ibaret). */
export type Atif = { maddeler: string[]; kanunUriler: string[]; salt: boolean };

const BOS_ATIF: Atif = { maddeler: [], kanunUriler: [], salt: false };

/**
 * Salt sayılan sorgularda anlam taşımayan ETİKET sözcükleri, beş sınıfa ayrılır (aşağıdaki tablo). Hepsi salt kapısında atılır; sınıflar çıplak numaranın (`6098`) KANUN numarası sayılıp sayılmayacağını belirler:
 *   - `kanun`: sorgunun bir KANUN atfı olduğunun kanıtı. YALNIZ `kanun` adının kendi çekim biçimleri (`KANUN_BICIMLERI`: kanun, kanunu, kanunun, kanuna, kanunda, kanunla, kanununun…) ve `sayılı`; türemiş sözcükler
 *     (`kanunlar`, `kanunları`, `kanuni`, `kanunsuz`, `sayılır`) kanıt DEĞİLDİR (`belirsiz`e düşer). Ayrıca sorguda KHK/CBK niteleyicisiyle çevrili olmayan bir `kanun_N` (`N sayılı`) belirteci `zayif` sözcük muafiyeti için kanıttır.
 *   - `belirsiz` (`madde…`, `fıkra…`, `bent…`, `no`, `numara…`, `sayı…`, türemiş `kanun…`): yanındaki sayı kanun, madde, fıkra ya da esas/karar numarası olabilir (`Kanun numarası 6098`, `Karar No 2024/100`, `no 5`, `kanunları 2004`):
 *     TEK BAŞINA kanıt da karşı kanıt da değildir; çıplak numara yalnız sorguda bir `kanun` kanıtı varsa kanun sayılır.
 *   - `karar` (esas/karar/tarih/e/k/t): sorgu bir KARAR sorgusudur; sayılar esas/karar numarası ya da yıldır, kanun numarası DEĞİL (`karar 2004`, `tarih 1923`).
 *   - `mahkeme` (yargıtay/danıştay/aym/mahkeme/daire/kurul/bölüm, hd/hgk/ibk… kısaltmaları): `karar` gibidir, AMA hemen ardından kanun adı gelirse (`Yargıtay Kanunu 2797`, `Danıştay Kanunu`,
 *     `Anayasa Mahkemesi Kanunu 6216`) bir kanun ADININ parçasıdır, karar etiketi sayılmaz.
 *   - `zayif` (`anayasa…`, `hukuk…`, `ceza…`, `genel`): mahkeme adlarında da (Hukuk Dairesi, Ceza Genel Kurulu) kanun adlarında da (Ceza Kanunu, Anayasa) geçer: sorguda `kanun` kanıtı (ya da `kanun_N`) VARSA etiket sayılmaz; yoksa
 *     karar etiketi sayılır, ancak YIL OLAMAYACAK kadar büyük bir sayı (> `YIL_ESIGI`) yine kanun numarasıdır (`Anayasa 2709`, `Ceza 5237`; `Anayasa 2023` değil).
 * Eşleşme KÖKLE DEĞİL, normalleştirilmiş belirtecin YÜZEY ÖNEKİYLE yapılır (`numarasını`, `dairesinin`, `kararlarında`, `maddelerindeki`); tam eşleşme gerekenler (`e`/`k`/`t`, `no`, `genel`, kanun çekimleri) `tam`dadır.
 * Yalnız harflerden oluşan belirteçlere uygulanır: `madde_49`, `kanun_6098`, `567e` etiket değildir. Önek eşleşmesi geniştir (`kanuni`, `kurulan` da etiket sayılır): bu salt kapısını yalnız DAHA SIKI yapar
 * (içerik sözcüğü kalmayan sorgunun anlam kolu zaten bir şey katmaz); "etiket + numara sorgusu anlam kolunu ASLA çalıştırmaz" şartı bu yüzden önekle sağlanır. Kanun KANITI ise tersine yalnız tam biçimlerle verilir.
 */
type EtiketSinifi = "kanun" | "belirsiz" | "karar" | "mahkeme" | "zayif";
/** `kanun` adının kendi çekim biçimleri (hâl ve iyelik ekleri); türemiş sözcükler (`kanunlar`, `kanuni`) değildir. `normalMetin` kesme işaretinden sonrasını attığından (`Kanun'un` → `kanun`) çoğu atıf yalın biçimdir. */
export const KANUN_BICIMLERI = [
  ...["kanun", "kanunu", "kanunun", "kanuna", "kanunda", "kanundan", "kanunla"],
  ...["kanununu", "kanununa", "kanununda", "kanunundan", "kanununun", "kanunuyla"],
] as const;
const KANUN_BICIM_KUMESI: ReadonlySet<string> = new Set(KANUN_BICIMLERI);
const ETIKET_TABLOSU: ReadonlyArray<readonly [EtiketSinifi, { onek: readonly string[]; tam: readonly string[] }]> = [
  // Sıra önemlidir: `kanun` yalnız TAM biçimlerle eşleşir ve `belirsiz`in `kanun`/`sayı` önekinden ÖNCE bakılır (kanunlar → belirsiz; sayılı → kanun, sayılır → belirsiz).
  ["kanun", { onek: [], tam: [...KANUN_BICIMLERI, "sayılı"] }],
  ["belirsiz", { onek: ["kanun", "madde", "fıkra", "bent", "bendi", "numara", "sayı"], tam: ["no"] }],
  ["karar", { onek: ["esas", "karar", "tarih"], tam: ["e", "k", "t"] }],
  ["mahkeme", { onek: ["yargıtay", "danıştay", "aym", "mahkeme", "daire", "kurul", "bölüm", "hd", "cd", "hgk", "cgk", "ibk", "ibbgk", "ibhgk", "ibcgk", "iddk", "vddk"], tam: [] }],
  ["zayif", { onek: ["anayasa", "hukuk", "ceza"], tam: ["genel"] }],
];
/** Yıl olabilecek en büyük sayı: `zayif` sözcükle (kanun kanıtsız) gelen bundan BÜYÜK çıplak sayı yıl/esas yılı olamaz, kanun numarası sayılır. */
export const YIL_ESIGI = 2100;
const HARF_BELIRTECI_RE = /^\p{L}+$/u;
/** Belirtecin etiket sınıfı (etiket değilse `undefined`). */
function etiketSinifi(belirtec: string): EtiketSinifi | undefined {
  if (!HARF_BELIRTECI_RE.test(belirtec)) return undefined;
  for (const [sinif, { onek, tam }] of ETIKET_TABLOSU) if (tam.includes(belirtec) || onek.some((o) => belirtec.startsWith(o))) return sinif;
  return undefined;
}
const kokleTek = (t: string): string => kokMetin(t);
const DURAK_KUMESI: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI);
/**
 * Kanun numarasının YANINDA geçince onun bir Kanun DEĞİL (KHK, CBK, yönetmelik…) olduğunu gösteren sözcükler (kök hâlleriyle): `375 sayılı KHK`, `1 sayılı Cumhurbaşkanlığı Kararnamesi`,
 * `375 sayılı Kanun Hükmünde Kararname`. Bu türlerin sıcak belge kimliği `tr://kanun/N` değildir ve künyeden üretilmez (`kunyedenUri`), bu yüzden anahtar araması yapılmaz.
 */
const NITELEYICI_KOKLERI: ReadonlySet<string> = new Set(
  ["khk", "cbk", "cumhurbaşkanlığı", "kararname", "kararnamesi", "hükmünde", "yönetmelik", "yönetmeliği", "tebliğ", "tebliği", "tüzük", "tüzüğü"].map((w) => kokleTek(normalMetin(w))),
);
const NITELEYICI_PENCERESI = { once: 3, sonra: 4 } as const;

const SAYISAL_RE = /^[0-9]+[ekt]?$/; // `567e` / `100k`: bitişik esas/karar kısaltması
const SAYI_RE = /^[0-9]+$/;
const MADDE_BELIRTECI_RE = /^madde_([0-9]+(?:_[a-zçğıöşü])?)$/u;
const KANUN_BELIRTECI_RE = /^kanun_([0-9]+)$/;

/**
 * `madde_N` belirtecinin `parca.madde_no` karşılıkları: `geçici madde 5` → `gecici_5`, `ek madde 2/A` → `ek_2_a` (parcala.ts biçimi). `mükerrer madde 28` → `mukerrer_28` ve yedeği `28`:
 * B5'ten önce içe aktarılmış kanunlarda mükerrer maddenin metni aynı numaralı maddenin parçasındadır. Yedek yalnız `mukerrer_28` parçası yoksa kullanılır (`ATIF_CIFT_SQL` sırası).
 */
function maddeNolari(onceki: string | undefined, no: string): string[] {
  if (onceki === "geçici" || onceki === "gecici") return [`gecici_${no}`];
  if (onceki === "ek") return [`ek_${no}`];
  if (onceki === "mükerrer" || onceki === "mük") return [`mukerrer_${no}`, no];
  return [no];
}

/** `kanun_N` belirteci (indeks `i`) KHK/CBK/yönetmelik gibi bir niteleyiciyle çevrili mi. */
function niteleyiciVar(belirtecler: readonly string[], i: number): boolean {
  const bas = Math.max(0, i - NITELEYICI_PENCERESI.once);
  const son = Math.min(belirtecler.length - 1, i + NITELEYICI_PENCERESI.sonra);
  for (let j = bas; j <= son; j++) if (j !== i && NITELEYICI_KOKLERI.has(kokleTek(belirtecler[j]!))) return true;
  return false;
}

/**
 * Sorgunun atıflarını çıkarır (saf; `normalMetin` tek kaynaktır, böylece `m.49`, `49. maddesi`, `md. 5/A`, `6098 sayılı` aynı biçime iner).
 * Çıplak numara (`6098`) yalnız SALT sorguda, KARAR etiketi yokken ve madde atfıyla birlikteyse ya da sorgunun TEK içerik belirteciyse kanun numarası sayılır: doğal dil sorgusundaki yıl (`2004 yılında ...`),
 * `2023/567` gibi esas numaraları ve karar sorgusundaki sayılar (`Yargıtay 2004 kararları`, `tarih 1923`, `daire kararı 49`) kanun numarasına çevrilmez. Belirsiz etiket (`no`, `numara`, `sayı`, `madde`, `fıkra`, türemiş
 * `kanunlar`/`kanuni`) tek başına kanıt değildir (`no 5`, `kanunları 2004` kanun değildir; `Kanun numarası 6098` kanundur): sorguda kanun KANITI (`kanun` çekimi, `sayılı`) gerekir. KARAR etiketi varken `N sayılı`
 * (`kanun_N`) de yalnız madde atfıyla birlikte (açık kanun + madde çifti) kanun sayılır (`Danıştay 567 sayılı kararı` kanun değildir). Mahkeme adı hemen ardından kanun adı gelirse karar etiketi değildir
 * (`Yargıtay Kanunu 2797`, `2797 sayılı Yargıtay Kanunu`, `Anayasa Mahkemesi Kanunu 6216`); kanun kanıtı olan `zayif` sözcük (`2709 sayılı Anayasa`, `Ceza Kanunu 5237`) de etiket sayılmaz.
 * `kanun_N` belirteci KHK/CBK/yönetmelik niteleyicisiyle çevriliyse kanun sayılmaz. Etiket sözcükleri yüzey önekiyle eşleşir (`ETIKET_TABLOSU`); `salt` etiketlerden bağımsız olarak yalnız "içerik sözcüğü kalmadı" demektir.
 */
export function atifCoz(metin: string): Atif {
  if (typeof metin !== "string") return BOS_ATIF;
  const belirtecler = normalMetin(metin.length > SORGU_AZAMI_KARAKTER ? metin.slice(0, SORGU_AZAMI_KARAKTER) : metin)
    .split(" ")
    .filter((t) => t !== "");
  const siniflar = belirtecler.map(etiketSinifi);
  const icerik = belirtecler.filter((t, i) => !DURAK_KUMESI.has(t) && siniflar[i] === undefined);
  const sayisal = (t: string): boolean => SAYISAL_RE.test(t) || MADDE_BELIRTECI_RE.test(t) || KANUN_BELIRTECI_RE.test(t);
  const salt = icerik.length > 0 && icerik.every(sayisal);

  const maddeler = new Set<string>();
  const kanunlar = new Set<string>();
  belirtecler.forEach((t, i) => {
    const m = MADDE_BELIRTECI_RE.exec(t);
    if (m !== null) for (const no of maddeNolari(belirtecler[i - 1], m[1]!)) maddeler.add(no);
    const k = KANUN_BELIRTECI_RE.exec(t);
    if (k !== null && !niteleyiciVar(belirtecler, i)) kanunlar.add(k[1]!);
  });
  // Kanun KANITI: `kanun` çekimi ya da `sayılı` etiketi. Türemiş `kanun…` sözcükleri (`kanunlar`, `kanuni`) kanıt değildir. Niteleyicisiz bir `kanun_N` (`N sayılı`) belirteci de kanıttır, ama yalnız `zayif`
  // sözcük muafiyetinde (`2709 sayılı Anayasa`) sayılır: `belirsiz` etiket kapısını açmaz (`6098 sayılı no 5 m.3`ün `5`i ikinci bir kanun numarası olmasın).
  const kanunEtiketi = siniflar.includes("kanun");
  const kanunNVar = kanunlar.size > 0;
  const karar = siniflar.includes("karar");
  // Mahkeme adının hemen ardından kanun adı gelirse (`Yargıtay Kanunu`, `Anayasa Mahkemesi Kanunu`) o ad bir kanun adının parçasıdır.
  const mahkeme = siniflar.some((s, i) => s === "mahkeme" && !KANUN_BICIM_KUMESI.has(belirtecler[i + 1] ?? ""));
  const kararEtiketi = karar || mahkeme;
  const zayifKanunsuz = !kararEtiketi && !kanunEtiketi && !kanunNVar && siniflar.includes("zayif"); // `Anayasa 2023`, `hukuk 2023`: yıl olabilen sayı kanun sayılmaz
  const belirsizEtiket = siniflar.includes("belirsiz");
  if (salt && !kararEtiketi && (!belirsizEtiket || kanunEtiketi) && (maddeler.size > 0 || icerik.length === 1)) {
    for (const t of icerik) if (SAYI_RE.test(t) && (!zayifKanunsuz || Number(t) > YIL_ESIGI)) kanunlar.add(t.replace(/^0+(?=[0-9])/, ""));
  }
  if (kararEtiketi && maddeler.size === 0) kanunlar.clear(); // karar sorgusunda `567 sayılı kararı` bir karar numarasıdır; yalnız açık (kanun, madde) çifti kanun atfıdır
  const kanunUriler = [...kanunlar].map((n) => kanunUri(n)).filter((u): u is string => u !== null);
  return { maddeler: [...maddeler].slice(0, ATIF_AZAMI), kanunUriler: kanunUriler.slice(0, ATIF_AZAMI), salt };
}

/** `atifPlani` çıktısı: `maddeler` boşsa yalnız kanunun ilk parçası aranır (salt kanun numarası), doluysa (kanun, madde) çifti. */
export type AtifPlani = { kanunUriler: string[]; maddeler: string[] };

/**
 * Moda göre hangi anahtar aramasının yapılacağı (saf). `kapali`: hiçbiri. `cift`: yalnız kanun+madde çifti. `salt_ve_cift`: çift ya da (sorgu salt ve yalnız kanun numarasıysa) kanunun ilk parçası.
 * Madde numarası YALNIZ ise (kanun yok) hiçbir mod anahtar araması yapmaz (dizin yok).
 */
export function atifPlani(atif: Atif, mod: AtifOnceligiModu = ATIF_ONCELIGI_MODU): AtifPlani | null {
  if (mod === "kapali" || atif.kanunUriler.length === 0) return null;
  if (atif.maddeler.length > 0) return { kanunUriler: atif.kanunUriler, maddeler: atif.maddeler };
  return mod === "salt_ve_cift" && atif.salt ? { kanunUriler: atif.kanunUriler, maddeler: [] } : null;
}

// --- sıcak FTS5 -----------------------------------------------------------------------------------------

/**
 * `tur` YOKKEN (iki aşamalı): iç sorgu yalnız FTS dizinini gezer (rowid + bm25, `LIMIT ?2`), `parca`/`belge` birleştirmesi yalnız kazanan satırlar için yapılır; büyük `ham` metnine de yalnız onlar için dokunulur.
 * Sıralama: (bm25 ASC [düşük = daha ilgili], rowid). Bağlama: (ifade, aday sayısı, alıntı uzunluğu).
 * @internal Testler `EXPLAIN QUERY PLAN` ve eşdeğerlik için aynı SQL'i kullanır.
 */
export const FTS_SQL_ILK = `SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?3) AS ham, b.kaynak_kolu AS kaynak_kolu, s.puan AS puan
  FROM (SELECT rowid AS rid, ${FTS_SIRALAMA} AS puan FROM parca_fts WHERE parca_fts MATCH ?1 ORDER BY puan, rowid LIMIT ?2) s
  JOIN parca p ON p.rowid = s.rid
  JOIN belge b ON b.kimlik = p.belge_kimlik
  ORDER BY s.puan, s.rid`;

/**
 * Süzgeçli sorguların ortak gövdesi. Süzgeç LIMIT'ten ÖNCE uygulanır, böylece "ilk 50" istenen parçaların ilk 50'sidir (başka türün ya da mahkemenin yüksek puanlı parçaları adayları doldurmaz). Eşleşen parçaların
 * satırına BAKILMAZ: `kume` (parça `rowid`leri) dizinden bir kez toplanır, eşleşmeler ona karşı süzülür. `parca` satırı parçanın tam metnini taşır; her eşleşmede ona gidilseydi sık bir sözcükte (`Kanunu`nun kökü `kan`)
 * tablonun neredeyse tamamı okunurdu (canlıda 8 saniye; D1 tek iş parçacıklı olduğundan öbür arşiv sorguları da bekledi).
 * `?3` = 1: küme tutulacak parçalardır, 0: atılacaklar; küçük olan küme toplanır.
 * `(rowid IN (…)) = ?3` karşılaştırması yönü verir ve SQLite'ın kümeyi FTS5'e `rowid` araması olarak indirmesini engeller. Yalın `rowid IN (…)` yazılsaydı eşleşme kümedeki HER parça için baştan çalışırdı (48.933 parçalık
 * denemede sorgu 10 dakikada bitmedi; plan testi kilitler).
 * Sütunlar ve sıralama `FTS_SQL_ILK` ile aynıdır. Bağlama: (ifade, kümenin girdisi, yön, aday sayısı, alıntı uzunluğu).
 */
const suzgecliEslesmeler = (kume: string): string => `SELECT rowid AS rid, ${FTS_SIRALAMA} AS puan
    FROM parca_fts
    WHERE parca_fts MATCH ?1 AND (rowid IN (
      ${kume}
    )) = ?3`;
/** Karar aramasında belge başına en iyi parça seçilirken bakılan parça sayısı, aday sayısının katı olarak. */
export const KARAR_HAVUZ_KATI = 8;
/**
 * Karar aramasında adaylar belge başına tek parçadır: uzun bir karar 50 parçasıyla listeyi tek başına doldurup öbür kararları dışarıda bırakabiliyordu. Belgelerin sırası değişmez (`rrf` da belgenin ilk parçasına bakar).
 * En iyi parça ilk `KARAR_HAVUZ_KATI` × aday sayısı eşleşmeden seçilir; bütün eşleşmelerden seçilseydi her birinin `parca` satırı okunurdu. Ölçüldü (yerel, 12.000–14.000 parça, 6 konu): 50 parça 24–41 karar veriyordu,
 * havuz 50 karar veriyor; ek süre çoğunlukla 5–30 ms, ek okuma yaklaşık 2.100 satır. `havuz`: havuzdaki parça sayısı; doluysa dışarıda uyan karar kalmış olabilir (`ArsivAramaSonucu.havuzDolu`).
 */
const kararBasina = (eslesmeler: string): string => `SELECT rid, puan, havuz FROM (
      SELECT e.rid AS rid, e.puan AS puan, count(*) OVER () AS havuz, row_number() OVER (PARTITION BY q.belge_kimlik ORDER BY e.puan, e.rid) AS n
      FROM (${eslesmeler} ORDER BY puan, rowid LIMIT ?4 * ${KARAR_HAVUZ_KATI}) e CROSS JOIN parca q ON q.rowid = e.rid
    ) WHERE n = 1 ORDER BY puan, rid`;
const suzgecliFtsSql = (kume: string, karar = false): string => `SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?5) AS ham, b.kaynak_kolu AS kaynak_kolu, b.indeks_durumu = 'tamam' AS vektorlu, s.puan AS puan${karar ? ", s.havuz AS havuz" : ""}
  FROM (
    ${karar ? kararBasina(suzgecliEslesmeler(kume)) : `${suzgecliEslesmeler(kume)}
    ORDER BY puan, rowid`}
    LIMIT ?4
  ) s
  JOIN parca p ON p.rowid = s.rid
  JOIN belge b ON b.kimlik = p.belge_kimlik
  ORDER BY s.puan, s.rid`;

/** `tr://<mahkeme>/` önekinin bütün uzantıları: [`tr://aym/`, `tr://aym0`); `/`den hemen sonraki karakter `0`dır. */
const adresAraligi = (mahkeme: string): [string, string] => [`tr://${mahkeme}/`, `tr://${mahkeme}0`];
/** Kararların adresindeki mahkemeler. */
const ADRES_MAHKEMELERI = ["aym", "danistay", "istinaf", "yargitay", "yerel"] as const;
/** Mahkeme adreslerinin (hepsi karardır) dışında kalan kimlik aralıkları. Son sınır her kimlikten büyüktür (kimlikler ASCII'dir). Eksik bir mahkeme sonucu değil yalnız süreyi etkiler. */
const MAHKEME_DISI_ARALIKLAR = ((sinirlar: string[]) => JSON.stringify(sinirlar.flatMap((alt, i) => (i % 2 === 0 ? [[alt, sinirlar[i + 1]]] : []))))(["", ...ADRES_MAHKEMELERI.flatMap(adresAraligi), "\uFFFD"]);

/**
 * `tur` verilip `mahkemeler` verilmeyince. Küme girdisi: tür. Karar aranırken küme karar OLMAYAN parçalardır (yön 0: sıcak parçaların çoğu karardır), öbür türlerde istenen türün parçaları (yön 1). İki kümede de karar
 * yoktur; bu yüzden küme yalnız mahkeme adreslerinin dışında aranır ve `belge`nin çoğu olan karar satırları okunmaz. Ters yön bu aralıklarla yanlış sonuç verir.
 * @internal
 */
const TUR_KUMESI = `SELECT pp.rowid FROM json_each('${MAHKEME_DISI_ARALIKLAR}') a CROSS JOIN belge bb ON bb.kimlik >= json_extract(a.value, '$[0]') AND bb.kimlik < json_extract(a.value, '$[1]')
      CROSS JOIN parca pp ON pp.belge_kimlik = bb.kimlik WHERE (bb.tur = ?2) = ?3`;
export const FTS_SQL_TUR = suzgecliFtsSql(TUR_KUMESI);
/** `FTS_SQL_TUR`un karar aramasındaki hâli: belge başına tek parça (`kararBasina`). @internal */
export const FTS_SQL_KARAR = suzgecliFtsSql(TUR_KUMESI, true);

/**
 * `FTS_SQL_TUR`un listesi (`kanunun` = 0) ve bir kanunun kendi parçalarının ilk `?7`si (`kanunun` = 1), aynı puanla. Kanunun parçaları genel sıranın ilk `ADAY_SAYISI`nda olmayabilir; ikinci bir FTS sorgusu ise aramanın
 * maliyetini ikiye katlardı. Eşleşme bir kez çalışır: eşleşenlerin yeri ve puanı (metni değil) geçici tabloda toplanır, iki liste ondan seçilir. Ölçüldü (tur 6, 164 konu, 1.140 mevzuat): ortanca 38 ms yerine 41 ms.
 * `kanunun` = 2: konunun yanında yazılan maddenin eşleşen parçaları; kanunun ilk parçaları arasında olmayabilir. `kanunun` = 3: aynı maddenin bütün parçaları, eşleşmese de (puansız), ve kanunun ilk parçası: madde kanunda mı,
 * kanun arşivde mi buradan bilinir. `CROSS JOIN` sırayı sabitler: planlayıcı kendi seçince `parca`yı baştan sona tarıyordu.
 * Bağlama: `FTS_SQL_TUR`unkiler, kanunun belge kimliği, kanundan alınacak parça sayısı, istenen maddenin aranacağı kanunlar (JSON), madde numarası.
 * @internal
 */
export const FTS_SQL_KANUN = `WITH e AS MATERIALIZED (
    ${suzgecliEslesmeler(TUR_KUMESI)}
  ), m AS MATERIALIZED (
    SELECT mp.rowid AS rid, mp.sira AS sira FROM json_each(?8) k CROSS JOIN parca mp ON mp.belge_kimlik = k.value WHERE mp.madde_no = ?9 OR mp.sira = 0
  )
  SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?5) AS ham, b.kaynak_kolu AS kaynak_kolu, b.indeks_durumu = 'tamam' AS vektorlu, s.puan AS puan, s.kanunun AS kanunun
  FROM (
    SELECT * FROM (SELECT rid, puan, 1 AS kanunun FROM e WHERE rid IN (SELECT kp.rowid FROM parca kp WHERE kp.belge_kimlik = ?6) ORDER BY puan, rid LIMIT ?7)
    UNION ALL
    SELECT * FROM (SELECT rid, puan, 0 AS kanunun FROM e ORDER BY puan, rid LIMIT ?4)
    UNION ALL
    SELECT * FROM (SELECT rid, puan, 2 AS kanunun FROM e WHERE rid IN (SELECT rid FROM m) ORDER BY puan, rid LIMIT ?7)
    UNION ALL
    SELECT * FROM (SELECT rid, NULL AS puan, 3 AS kanunun FROM m ORDER BY sira > 0, sira, rid LIMIT ?7)
  ) s
  CROSS JOIN parca p ON p.rowid = s.rid
  CROSS JOIN belge b ON b.kimlik = p.belge_kimlik
  ORDER BY s.kanunun DESC, s.puan, s.rid`;

/**
 * `FTS_SQL_TUR`un listesi (`kanunun` = 0) ve o listedeki ilk `?6` kanunun konuyla en iyi eşleşen `?7`şer parçası (`kanunun` = 4; metni taşınmaz), aynı eşleşmeden. Kanunun parçaları ilk `ADAY_SAYISI`nda olmayabilir.
 * Kanunlar listedeki yerlerine (`yer`) göre seçilir: puana bakılsaydı eşit puanlı kanunlarda listenin ilk kaydı dışarıda kalabilirdi. `k`daki kanunların parçalarına dizinden gidilir, eşleşmeler onlara karşı aranır; `CROSS JOIN` bu sırayı sabitler (`FTS_SQL_KANUN`daki gibi). Bağlama: `FTS_SQL_TUR`unkiler, kanun sayısı, kanun başına parça sayısı.
 * @internal
 */
export const FTS_SQL_KANUN_ICI = `WITH e AS MATERIALIZED (${suzgecliEslesmeler(TUR_KUMESI)}),
  ilk AS MATERIALIZED (SELECT rid, puan, row_number() OVER (ORDER BY puan, rid) AS yer FROM e ORDER BY puan, rid LIMIT ?4),
  k AS MATERIALIZED (SELECT p.belge_kimlik AS bk, min(i.yer) AS en FROM ilk i CROSS JOIN parca p ON p.rowid = i.rid GROUP BY 1 ORDER BY en LIMIT ?6),
  w AS (SELECT e.rid AS rid, e.puan AS puan, k.bk AS bk, row_number() OVER (PARTITION BY k.bk ORDER BY e.puan, e.rid) AS n
        FROM k CROSS JOIN parca kp ON kp.belge_kimlik = k.bk CROSS JOIN e ON e.rid = kp.rowid)
  SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?5) AS ham, b.kaynak_kolu AS kaynak_kolu,
         b.indeks_durumu = 'tamam' AS vektorlu, i.puan AS puan, 0 AS kanunun, i.rid AS rid
    FROM ilk i CROSS JOIN parca p ON p.rowid = i.rid CROSS JOIN belge b ON b.kimlik = p.belge_kimlik
  UNION ALL
  SELECT w.bk, p.sira, p.madde_no, '', NULL, NULL, w.puan, 4, w.rid FROM w CROSS JOIN parca p ON p.rowid = w.rid WHERE w.n <= ?7
  ORDER BY kanunun, puan, rid`;

/**
 * Mahkeme süzgecinin `belge_kimlik` aralıkları ([alt, üst) çiftleri). `yon` 1: tutulacak kararların aralıkları. `yon` 0: atılacakların; `tr://` içinde istenen mahkemelerin DIŞINDA kalan yerler. AYM istenince ikincisi
 * kullanılır: sıcak parçaların çoğu onundur, küçük olan küme toplanır. İki yön aynı sonucu verir, fark yalnız süredir. Emsal kararlarının aralığı tutulacaksa birinciye, atılacaksa ikinciye girer (`:`den sonraki
 * karakter `;`dir).
 * @internal
 */
export function kimlikAraliklari(mahkemeler: readonly string[]): { yon: 0 | 1; araliklar: Array<[string, string]> } {
  const yon = mahkemeler.includes("aym") ? 0 : 1;
  const istenen = mahkemeler.filter((m) => m !== "emsal").sort().map(adresAraligi);
  const sinirlar = ["tr://", ...istenen.flat(), "tr:/0"];
  const araliklar = yon === 1 ? istenen : Array.from({ length: istenen.length + 1 }, (_, i): [string, string] => [sinirlar[2 * i]!, sinirlar[2 * i + 1]!]);
  if (mahkemeler.includes("emsal") === (yon === 1)) araliklar.push([KORPUS_EMSAL_ONEKI, KORPUS_EMSAL_ONEKI.replace(/:$/, ";")]);
  return { yon, araliklar };
}

/**
 * `mahkemeler` VARKEN (yalnız karar). Küme girdisi: aralık JSON'u, yönüyle birlikte `kimlikAraliklari`ndan. Küme `UNIQUE(belge_kimlik, sira)` dizininden kimlik aralıklarıyla toplanır (`belge` okunmaz); öneki bir şey
 * söylemeyen belgelerin türü `belge`den gelir. Sonuç, `FTS_SQL_KARAR` sonucunun istenen mahkemelere süzülmüş hâlidir.
 * @internal
 */
export const FTS_SQL_MAHKEME = suzgecliFtsSql(`SELECT pp.rowid FROM json_each(?2) a CROSS JOIN parca pp ON pp.belge_kimlik >= json_extract(a.value, '$[0]') AND pp.belge_kimlik < json_extract(a.value, '$[1]')
      UNION ALL
      SELECT pp.rowid FROM belge bb CROSS JOIN parca pp ON pp.belge_kimlik = bb.kimlik WHERE bb.kimlik < 'tr://' AND bb.kimlik NOT GLOB '${KORPUS_EMSAL_ONEKI}*' AND (bb.tur = 'karar') = ?3
      UNION ALL
      SELECT pp.rowid FROM belge bb CROSS JOIN parca pp ON pp.belge_kimlik = bb.kimlik WHERE bb.kimlik >= 'tr:/0' AND (bb.tur = 'karar') = ?3`, true);

type FtsSatiri = { belge_kimlik: string; sira: number; madde_no: string | null; ham: string; kaynak_kolu: KaynakKolu; vektorlu?: 0 | 1; puan: number; havuz?: number }; // `vektorlu` türsüz aramada (`FTS_SQL_ILK`) okunmaz, `havuz` yalnız kararda okunur
type D1Maliyeti = { rows_read: number | null; ms: number | null };
/** `kanunun`: `FTS_SQL_KANUN`un seçtiği, anılan kanunun parçaları; `istenen`: istenen maddeninkiler (eşleşenler önce, eşleşmeyenin puanı 0) ve kanunların ilk parçaları. `kanunIci`: `ArsivAramaSonucu.kanunIci`. `vektorsuz`: vektörleri tamamlanmamış belgeler. */
type KolCiktisi = { liste: ArsivIsabeti[]; kanunun?: ArsivIsabeti[]; istenen?: ArsivIsabeti[]; kanunIci?: ReadonlyMap<string, readonly string[]>; vektorsuz?: ReadonlySet<string>; havuzDolu?: boolean; maliyet: D1Maliyeti };

const sayiOlarak = (d: unknown): number | null => (typeof d === "number" && Number.isFinite(d) ? d : null);
const maliyetOku = (meta: { rows_read?: unknown; duration?: unknown } | undefined): D1Maliyeti => ({ rows_read: sayiOlarak(meta?.rows_read), ms: sayiOlarak(meta?.duration) });

function ftsDeyimi(db: D1Database, ifade: string, { tur, mahkemeler, kanun, istenenMadde, kanunIci }: AramaSuzgeci): D1PreparedStatement {
  const alinti = 2 * ALINTI_AZAMI_KARAKTER;
  if (kanun !== undefined) return db.prepare(FTS_SQL_KANUN).bind(ifade, tur, 1, ADAY_SAYISI, alinti, kanun, KANUN_PARCA_AZAMI, JSON.stringify(istenenMadde?.kanunlar ?? []), istenenMadde?.no ?? null);
  if (kanunIci) return db.prepare(FTS_SQL_KANUN_ICI).bind(ifade, tur, 1, ADAY_SAYISI, alinti, KANUN_ICI_KANUN_AZAMI, KANUN_ICI_PARCA_AZAMI);
  if (tur === undefined) return db.prepare(FTS_SQL_ILK).bind(ifade, ADAY_SAYISI, alinti);
  if (mahkemeler === undefined) return db.prepare(tur === "karar" ? FTS_SQL_KARAR : FTS_SQL_TUR).bind(ifade, tur, tur === "karar" ? 0 : 1, ADAY_SAYISI, alinti);
  const { yon, araliklar } = kimlikAraliklari(mahkemeler);
  return db.prepare(FTS_SQL_MAHKEME).bind(ifade, JSON.stringify(araliklar), yon, ADAY_SAYISI, alinti);
}

type AramaSuzgeci = { tur: ArsivAramaGirdisi["tur"] | undefined; mahkemeler: readonly string[] | undefined; kanun: string | undefined; istenenMadde: ArsivAramaGirdisi["istenenMadde"]; kanunIci: boolean };
/** Kelime kolunun `arsivAra` ile paylaştığı durum. `sureDoldu`: bütçe bitti, kolun sonucunu bekleyen yok. `kanunIciHatasi`: `FTS_SQL_KANUN_ICI` düştü. */
type FtsDurumu = { sureDoldu: boolean; kanunIciHatasi: boolean };

/**
 * Kelime kolu. `kanunIci` sorgusu düşerse bugünkü sorgu bir kez koşar (kendi okuma ayırmasıyla, aynı süre bütçesinde) ve `kanunIci` dönmez: yan liste asıl aramayı düşürmez. Okuma kotası doluysa ya da süre dolduysa
 * yeniden denenmez.
 */
async function ftsAra(ab: ArsivBaglami, ifade: string, suzgec: AramaSuzgeci, durum: FtsDurumu): Promise<KolCiktisi> {
  if (!suzgec.kanunIci) return ftsSorgula(ab, ifade, suzgec);
  try {
    return await ftsSorgula(ab, ifade, suzgec);
  } catch (hata) {
    if (hata instanceof OkumaKotasiDolu) throw hata;
    durum.kanunIciHatasi = true;
    if (durum.sureDoldu) throw hata;
    return ftsSorgula(ab, ifade, { ...suzgec, kanunIci: false });
  }
}

async function ftsSorgula(ab: ArsivBaglami, ifade: string, suzgec: AramaSuzgeci): Promise<KolCiktisi> {
  // FTS5 eşleşen BÜTÜN parçaları okur (`LIMIT` bm25 sıralamasını kısmaz), süzgeç kümesi de okumadır: sorgu D1 okunan satır kotasına bağlıdır (dolu ise `OkumaKotasiDolu`, sorgu hiç gönderilmez).
  const tahmin = suzgec.kanunIci ? D1_OKUMA_TAHMINI_FTS_KANUN_ICI : D1_OKUMA_TAHMINI_FTS;
  const sonuc = await okumaKotasiyla(ab, tahmin, () => ftsDeyimi(ab.env.ARSIV_SICAK, ifade, suzgec).all<FtsSatiri & { kanunun?: 0 | 1 | 2 | 3 | 4 }>());
  // bm25 negatiftir (düşük = ilgili): görüntü skoru işaret değiştirir (yalnız tek listede anlamlıdır; birleşik sonuçta RRF skoru yazılır).
  const isabeti = (s: FtsSatiri): ArsivIsabeti => ({
    belge_kimlik: s.belge_kimlik,
    skor: Number.isFinite(s.puan) ? -s.puan : 0, // istenen maddenin eşleşmeyen parçasında `null`
    kaynak_kolu: s.kaynak_kolu,
    parca_sira: s.sira,
    madde_no: s.madde_no,
    alinti: alintiYap(s.ham),
  });
  const dali = (n: 0 | 1 | 2 | 3): ArsivIsabeti[] => sonuc.results.filter((s) => (s.kanunun ?? 0) === n).map(isabeti);
  const vektorsuz = new Set(sonuc.results.filter((s) => s.vektorlu === 0).map((s) => s.belge_kimlik));
  const kanunIci = new Map<string, string[]>();
  for (const s of sonuc.results) {
    if (s.kanunun !== 4 || !s.madde_no) continue; // numarasız parça: künye, cetvel, ek
    const maddeler = kanunIci.get(s.belge_kimlik) ?? [];
    if (!maddeler.includes(s.madde_no)) kanunIci.set(s.belge_kimlik, [...maddeler, s.madde_no]); // bölünmüş maddenin yeri en iyi parçasınınkidir
  }
  return { liste: dali(0), kanunun: dali(1), istenen: [...dali(2), ...dali(3)], kanunIci, vektorsuz, havuzDolu: (sonuc.results[0]?.havuz ?? 0) >= ADAY_SAYISI * KARAR_HAVUZ_KATI, maliyet: maliyetOku(sonuc.meta) };
}

// --- atıf anahtar araması -------------------------------------------------------------------------------

/**
 * (kanun, madde) çifti: `UNIQUE(belge_kimlik, sira)` dizini önekiyle kanunun parçalarına gidilir, `madde_no` o kanunun parçalarında süzülür. Bağlama: (kanun JSON, madde JSON, tur | null, alıntı, azami).
 * Sıra: adresi olan kanunlar önce (azami parça sayısını 1960 öncesi adaşın uzun maddesi doldurmasın), mükerrer parça önce, sonra metin sırası. Mükerrer anahtarı yalnız sorgu mükerrer maddeyi istiyorsa vardır; aynı numaralı düz madde kanunda ondan önce gelir ve belgenin ilk satırı o olurdu.
 * @internal
 */
export const ATIF_CIFT_SQL = `SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?4) AS ham, b.kaynak_kolu AS kaynak_kolu
  FROM json_each(?1) k
  JOIN parca p ON p.belge_kimlik = k.value
  JOIN belge b ON b.kimlik = p.belge_kimlik
  WHERE p.madde_no IN (SELECT value FROM json_each(?2)) AND (?3 IS NULL OR b.tur = ?3)
  ORDER BY p.belge_kimlik NOT LIKE 'tr://%', p.belge_kimlik, p.madde_no NOT LIKE 'mukerrer%', p.sira
  LIMIT ?5`;

/** Salt kanun numarası: kanunun ilk parçası (`sira = 0`), `UNIQUE(belge_kimlik, sira)` ile tek anahtar araması. Bağlama: (kanun JSON, tur | null, alıntı). @internal */
export const ATIF_KANUN_SQL = `SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?3) AS ham, b.kaynak_kolu AS kaynak_kolu
  FROM json_each(?1) k
  JOIN parca p ON p.belge_kimlik = k.value AND p.sira = 0
  JOIN belge b ON b.kimlik = p.belge_kimlik
  WHERE (?2 IS NULL OR b.tur = ?2)
  ORDER BY p.belge_kimlik`;

type AtifSatiri = Omit<FtsSatiri, "puan">;

/**
 * Atıftaki numaraların belge kimlikleri, öncelik sırasıyla. 1960 öncesi kanunun adresi yoktur, arşivde kaynak kimliğiyle durur (`kanun-numarasi.ts`). Numarayı iki seri de taşıyorsa ikisi de gelir, güncel olan önce;
 * yalnız ifade 1960 öncesindekinin adını söylüyorsa (`3201 sayılı Emniyet Teşkilat Kanunu`) o öne geçer. Güncel kanun hiçbir ifadede elenmez.
 */
async function atifKimlikleri(ab: ArsivBaglami, plan: AtifPlani, metin: string): Promise<string[]> {
  const kayitlar = await numaraninKanunlari(ab, plan.kanunUriler.map((u) => u.slice(KANUN_ADRES_ONEKI.length)));
  return [...kayitlar].flatMap(([no, k]) => numaraSirasi(no, metin, k));
}

async function atifAra(ab: ArsivBaglami, plan: AtifPlani, metin: string, tur: "mevzuat" | "karar" | "rg" | undefined): Promise<KolCiktisi> {
  const db = ab.env.ARSIV_SICAK;
  const alinti = 2 * ALINTI_AZAMI_KARAKTER;
  const kimlikler = tur === undefined || tur === "mevzuat" ? await atifKimlikleri(ab, plan, metin) : plan.kanunUriler;
  const kanunlar = JSON.stringify(kimlikler);
  const sonuc =
    plan.maddeler.length > 0
      ? await db.prepare(ATIF_CIFT_SQL).bind(kanunlar, JSON.stringify(plan.maddeler), tur ?? null, alinti, ATIF_PARCA_AZAMI).all<AtifSatiri>()
      : await db.prepare(ATIF_KANUN_SQL).bind(kanunlar, tur ?? null, alinti).all<AtifSatiri>();
  // Belge düzeyi: her belgenin ilk (en küçük `sira`) parçası; belgeler sorgudaki kanun sırasıyla.
  const ilkler = new Map<string, AtifSatiri>();
  for (const s of sonuc.results) if (!ilkler.has(s.belge_kimlik)) ilkler.set(s.belge_kimlik, s);
  const liste = [...ilkler.values()]
    .sort((a, b) => kimlikler.indexOf(a.belge_kimlik) - kimlikler.indexOf(b.belge_kimlik))
    .map((s) => ({ belge_kimlik: s.belge_kimlik, skor: ATIF_SKORU, kaynak_kolu: s.kaynak_kolu, parca_sira: s.sira, madde_no: s.madde_no, alinti: alintiYap(s.ham) }));
  return { liste, maliyet: maliyetOku(sonuc.meta) };
}

// --- sıcakta numara araması ---------------------------------------------------------------------------------

/**
 * Sıcakta esas numarası: anahtar `tr://<mahkeme>/<birim>/<esas>/<karar>` adresidir (AYM'de `tr://aym/<tip>/<no>`). Birimler anahtar dizininden birer birer atlanarak okunur, her birinde numaranın aralığı aranır
 * (`…/2024-5` ile `…/2024-50` arası): `belge` taranmaz. Bağlama: mahkeme aralıkları (JSON), `YYYY-N`.
 */
const SICAK_ESAS_SQL = `WITH RECURSIVE a(alt, ust) AS (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?1)),
  o(alt, ust, ilk) AS (
    SELECT alt, ust, (SELECT min(kimlik) FROM belge WHERE kimlik >= a.alt AND kimlik < a.ust) FROM a
    UNION ALL
    SELECT alt, ust, (SELECT min(kimlik) FROM belge WHERE kimlik >= substr(o.ilk, 1, length(o.alt) + instr(substr(o.ilk, length(o.alt) + 1), '/') - 1) || '0' AND kimlik < o.ust) FROM o WHERE o.ilk IS NOT NULL
  ),
  n(alt) AS (SELECT substr(ilk, 1, length(alt) + instr(substr(ilk, length(alt) + 1), '/')) || ?2 FROM o WHERE ilk IS NOT NULL)
  SELECT b.kimlik AS kimlik FROM n CROSS JOIN belge b ON b.kimlik >= n.alt AND b.kimlik < n.alt || '0'`;
/** Yalnız karar numarası: adresin sonundadır, istenen mahkemelerin sıcaktaki adresleri okunur (künyeleri değil). AYM adresi karar numarası taşımaz. */
const SICAK_KARAR_SQL = `SELECT b.kimlik AS kimlik FROM json_each(?1) a CROSS JOIN belge b ON b.kimlik >= json_extract(a.value, '$[0]') AND b.kimlik < json_extract(a.value, '$[1]') WHERE b.kimlik GLOB '*/' || ?2`;

/**
 * Esas (yoksa karar) numarasını adresinde taşıyan sıcak kararların kimlikleri; öbür süzgeçler çağıranındır. Adresi üretilemeyen karar (dairesi ya da karar numarası yazılmamış, eskiden kimliğiyle yazılmış daireli genel kurul kaydı) bulunamaz.
 * @throws OkumaKotasiDolu okuma hakkı dolu; D1 hataları olduğu gibi yayılır.
 * @internal
 */
export async function sicakNumarayla(ab: ArsivBaglami, k: Pick<SogukKunyeFiltresi, "esas_no" | "karar_no">, mahkemeler: readonly string[] | undefined): Promise<{ kimlikler: string[]; maliyet: D1Maliyeti }> {
  const [esas, karar] = [numaraAyir(k.esas_no), numaraAyir(k.karar_no)];
  const no = esas ?? karar;
  const araliklar = ADRES_MAHKEMELERI.filter((m) => (mahkemeler?.includes(m) ?? true) && (esas !== null || m !== "aym")).map(adresAraligi);
  if (no === null || araliklar.length === 0) return { kimlikler: [], maliyet: { rows_read: null, ms: null } };
  const deyim = ab.env.ARSIV_SICAK.prepare(esas === null ? SICAK_KARAR_SQL : SICAK_ESAS_SQL).bind(JSON.stringify(araliklar), `${no.yil}-${no.sira}`);
  const sonuc = await okumaKotasiyla(ab, esas === null ? D1_OKUMA_TAHMINI_SICAK_KARAR_NO : D1_OKUMA_TAHMINI_NUMARA, () => deyim.all<{ kimlik: string }>());
  return { kimlikler: sonuc.results.map((s) => s.kimlik), maliyet: maliyetOku(sonuc.meta) };
}

// --- bütçe ----------------------------------------------------------------------------------------------

/** Çağıranın verdiği bütçe (varsayılan `ARSIV_BUTCESI_MS`), `ARSIV_BUTCESI_MS` ile sınırlanır. Sonlu ve negatif olmayan bir sayı olmalıdır (`RangeError`). */
export function etkinButceMs(butceMs?: number): number {
  if (butceMs === undefined) return ARSIV_BUTCESI_MS;
  if (typeof butceMs !== "number" || !Number.isFinite(butceMs) || butceMs < 0) throw new RangeError("arsiv_butcesi_gecersiz");
  return Math.min(butceMs, ARSIV_BUTCESI_MS);
}

const ZAMAN_ASIMI: unique symbol = Symbol("zaman_asimi");
type KolSonucu<T> = { durum: "tamam"; deger: T } | { durum: "zaman_asimi" } | { durum: "hata"; hata: unknown };

/** Alt sorguyu başlatır ve bütçe sözüne karşı yarıştırır. ASLA reddedilmez; bütçeyi aşan işin (arka planda sürebilecek) sonucu atılır. */
async function kolCalistir<T>(is: () => Promise<T>, butce: Promise<typeof ZAMAN_ASIMI>): Promise<KolSonucu<T>> {
  try {
    const s = await Promise.race([Promise.resolve().then(is), butce]);
    return s === ZAMAN_ASIMI ? { durum: "zaman_asimi" } : { durum: "tamam", deger: s };
  } catch (hata) {
    return { durum: "hata", hata };
  }
}

// --- arşiv kolu -----------------------------------------------------------------------------------------

export type ArsivAramaGirdisi = {
  /** Serbest metin sorgusu; `null`/boş ise yalnız künye (soğuk) kolu çalışabilir. */
  metin: string | null;
  tur?: "mevzuat" | "karar" | "rg";
  /** Yalnız `tur: "karar"` ile: sonuçta kalacak mahkemeler (`tr://<mahkeme>/…` adresindeki ad ya da `emsal`; boş olamaz). Verilmezse süzgeç yoktur (dosya başı, MAHKEME SÜZGECİ). */
  mahkemeler?: readonly string[];
  /** Yalnız `tur: "mevzuat"` ile: sorgunun andığı kanunun belge kimliği (`tr://kanun/6098`; 1960 öncesi kanunda `bedesten_mevzuat:<id>`). Bütün mevzuat aranır, bu kanunun eşleşen parçaları `kanunParcalari`nda ayrıca gelir. */
  kanun?: string;
  /** Yalnız `kanun` ile: konunun yanında yazılan madde (parça numarası: `344`, `305_a`) ve arandığı kanunlar. Numara sorguya girmez; madde konuyla eşleşmese de `ArsivAramaSonucu.istenenMadde`de gelir. */
  istenenMadde?: { no: string; kanunlar: readonly string[] } | undefined;
  /** Yalnız `tur: "mevzuat"` ile: `ArsivAramaSonucu.kanunIci` istenir. `kanun` verilmişse etkisizdir (o kanunun parçaları zaten `kanunParcalari`ndadır). Öbür alanlar ve sıraları bundan etkilenmez. */
  kanunIci?: true;
  /** Künye alanları: en az biri doluysa SOĞUK künye sorgusu yapılır (yoksa hiç yapılmaz). Soğuk katman yalnız karar içerir. */
  kunye?: SogukKunyeFiltresi;
  /** Sözcükle ve yalnız anlamla bulunanlardan ayrı ayrı en çok bu kadar belge döner; verilmezse `ARSIV_ISABET_AZAMI`. Aday sayısını (`ADAY_SAYISI`) değiştirmez: sorgular aynıdır. */
  isabetAzami?: number | undefined;
};

/**
 * İstenen madde konuyla eşleşiyor mu? `tutuyor`: kelime puanı kanunun en iyisinin `ISTENEN_MADDE_ORANI` katından az değil ya da parçayı anlam araması buldu. `zayif`: puanı bundan az. `tasimiyor`: metni konunun hiçbir sözünü
 * taşımıyor; madde yine doğru olabilir, kenar başlığı metinde yoktur (5237 m. 141 «hırsızlık» demez). `yok`: kanunun arşivdeki metninde bu numara yok.
 */
export type MaddeEslesmesi = "tutuyor" | "zayif" | "tasimiyor" | "yok";

/**
 * `notlar` ve `yalnizAnlam` yalnız söylenecek bir şey varsa bulunur (`notlar` `sorgu_yorumu.notlar`a gider; uyarı değildir, `agent_action_hint`i etkilemez). `yalnizAnlam`: yalnız anlam kolunun bulduğu belgeler. Terimlerin o
 * belgelerde geçmediği anlamına GELMEZ: tırnaklı ifade ekli biçimi bulmaz, uzun sorguda sözcüğün öbür kökleri (`fesih` için `feshi`) aranmaz, belge sözcük kolunun ilk `ADAY_SAYISI` adayına girmemiş de olabilir.
 */
export type ArsivAramaSonucu = {
  isabetler: ArsivIsabeti[];
  sogukKunyeler: SogukKunye[];
  /** Numarası tutan sıcak kararların kimlikleri (`sicakNumarayla`; künye süzgeçleri uygulanmamış, `isabetler`dekiler de içinde). Metin bunlarda aranmadı. Yalnız varsa bulunur. */
  sicakNumarali?: string[];
  uyarilar: string[];
  notlar?: string[];
  yalnizAnlam?: ReadonlySet<string>;
  /** Yalnız `tur: "karar"`: eşleşen parçalar havuzu doldurdu (`KARAR_HAVUZ_KATI`); `isabetler` aday sayısından az olsa da uyan başka karar olabilir. */
  havuzDolu?: true;
  /**
   * Yalnız `tur: "mevzuat"`: `isabetler`deki kanunların aynı aramada gelen öbür parçaları (`rrf` belge başına tek parça bırakır; ek okuma yoktur). Önce başlıklı maddenin yerinden ettiği parçalar (`basligiOneAl`), kanunun birleşik
   * puanıyla; sonra kelime listesindekiler, kendi sırasıyla. Kelime listesindekinin `skor`u parçanın sırasından RRF payıdır (`1 / (RRF_K + sıra)`). Hiçbiri kanunun `isabetler`deki skorundan büyük değildir; bir parça bir kez geçer.
   */
  digerParcalar?: ArsivIsabeti[];
  /**
   * `kanun` verilip parçası eşleştiyse: o kanunun parçaları, kendi içindeki sırasıyla (genel sıradaki yeri aranmaz). `skor` kelime ve anlam aramasındaki sıralarının RRF toplamıdır. `isabetler` ile `digerParcalar` bu kanunu taşımaz.
   */
  kanunParcalari?: ArsivIsabeti[];
  /** `istenenMadde` verildiyse, arandığı kanunlardan arşivde olanlar (olmayanın kimliği geçmez): maddenin parçaları (eşleşen önce) ve konuyla eşleşmesi. */
  istenenMadde?: ReadonlyMap<string, { eslesme: MaddeEslesmesi; parcalar: ArsivIsabeti[] }>;
  /** `kanun` verildiyse: belgelerin en iyi kelime puanı (bm25, büyüğü iyi; aynı sorgunun belgeleri birbiriyle karşılaştırılır). Genel listenin ilk `ADAY_SAYISI` parçasına giremeyen belge yoktur. */
  kelimePuani?: ReadonlyMap<string, number>;
  /**
   * `kanunIci` istendiyse: kelime sırasındaki ilk `KANUN_ICI_KANUN_AZAMI` belgenin (kimliği anahtardır; türüne bakılmaz, kanun olmayan mevzuat da olabilir) konuyla eşleşen maddeleri, en iyisi (bm25) önce, her biri bir kez.
   * `isabetler`dekiler de içindedir. Eşleşen numaralı maddesi olmayan belge geçmez; hiçbiri yoksa ya da sorgusu düştüyse alan yoktur.
   */
  kanunIci?: ReadonlyMap<string, readonly string[]>;
};

/** Terim tavanı kesmesinin sabit notu (N-8): yalnız sayılar; sorgu metni ya da terim yazılmaz. */
export const terimKesmeNotu = (kesilen: number): string => `arşiv araması sorgunun ilk ${SORGU_AZAMI_TERIM} terimiyle yapıldı (${kesilen} terim aranmadı)`;

const TURLER: ReadonlySet<string> = new Set(["mevzuat", "karar", "rg"]);
const KUNYE_ALANLARI = ["daire", "esas_no", "karar_no", "tarih_bas", "tarih_bit", "source"] as const;

const kunyeAlaniVarMi = (k: ArsivAramaGirdisi["kunye"]): k is NonNullable<ArsivAramaGirdisi["kunye"]> =>
  k !== undefined && k !== null && typeof k === "object" && KUNYE_ALANLARI.some((a) => typeof k[a] === "string" && pyKirp(k[a]) !== "");

/** UTF-16 kod birimi olarak keser (`ftsSorgusu` ile aynı sınır: `SORGU_AZAMI_KARAKTER`); tek başına kalan yüksek vekili atar. */
function sorguKirp(metin: string): string {
  if (metin.length <= SORGU_AZAMI_KARAKTER) return metin;
  const t = metin.slice(0, SORGU_AZAMI_KARAKTER);
  const son = t.charCodeAt(t.length - 1);
  return son >= 0xd800 && son <= 0xdbff ? t.slice(0, -1) : t;
}

/**
 * Arşiv kolunda arar (bkz. dosya başı: akış, hata sözleşmesi, uyarı adları, atıf önceliği).
 * Sonuç sırası: atıf anahtar aramasının bulduğu belgeler (varsa; RRF'e girmez, `skor = ATIF_SKORU`), sonra RRF (FTS + anlam) sonucu. Sınır: `ARSIV_ISABET_AZAMI`.
 * @param butceMs alt sorguların PAYLAŞTIĞI toplam süre; `ARSIV_BUTCESI_MS` ile sınırlanır (varsayılan o).
 * @throws RangeError yalnız çağıran hatası: geçersiz `tur` ya da `butceMs`; boş ya da `tur: "karar"` olmadan verilmiş `mahkemeler`; `tur: "mevzuat"` olmadan verilmiş `kanun` ya da `kanunIci`.
 */
export async function arsivAra(ab: ArsivBaglami, g: ArsivAramaGirdisi, butceMs?: number): Promise<ArsivAramaSonucu> {
  const butce = etkinButceMs(butceMs);
  const tur = g.tur ?? undefined;
  if (tur !== undefined && !TURLER.has(tur)) throw new RangeError("arsiv_ara_tur_gecersiz");
  const { mahkemeler, kanun, istenenMadde } = g;
  if (mahkemeler !== undefined && (tur !== "karar" || mahkemeler.length === 0)) throw new RangeError("arsiv_ara_mahkeme_gecersiz");
  if (kanun !== undefined && tur !== "mevzuat") throw new RangeError("arsiv_ara_kanun_gecersiz");
  if (g.kanunIci === true && tur !== "mevzuat") throw new RangeError("arsiv_ara_kanun_ici_gecersiz");
  const baslangic = ab.saat().getTime();

  const metin = typeof g.metin === "string" ? sorguKirp(g.metin) : "";
  const fts5 = metin.trim() === "" ? null : ftsSorgusu(metin);
  const ifade = fts5?.ifade ?? null;
  const atif = ifade === null ? BOS_ATIF : atifCoz(metin);
  const anlamGerek = ifade !== null && !atif.salt;
  const atifPlan = ifade === null ? null : atifPlani(atif);
  const kunye = kunyeAlaniVarMi(g.kunye) ? g.kunye : undefined;
  const uyarilar: string[] = [];
  const uyari = (tam: ArsivKoluUyarisi): void => {
    if (!uyarilar.includes(tam)) uyarilar.push(tam);
    gunluk(ab, "arsiv_kolu_uyari", { uyari: tam });
  };

  // Soğuk kol yalnız karar içindir ve yalnız dizin kullanabilen filtrelerle çalışır; yoksa atlanır (tam tarama ASLA).
  let sogukFiltresi: SogukKunyeFiltresi | undefined;
  if (kunye !== undefined) {
    if (tur !== undefined && tur !== "karar") {
      uyari(`${ATLANDI}soguk_tur`);
    } else {
      let destekli = false;
      try {
        destekli = sogukSorguDestekleniyorMu(kunye);
      } catch {
        destekli = false; // beklenmeyen biçimde bozuk filtre: soğuk kol atlanır, arama düşmez
      }
      if (destekli) sogukFiltresi = kunye;
      else uyari(`${ATLANDI}soguk_desteklenmiyor`);
    }
  }

  const ftsDurumu: FtsDurumu = { sureDoldu: false, kanunIciHatasi: false };
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  const butceSozu = new Promise<typeof ZAMAN_ASIMI>((coz) => {
    zamanlayici = setTimeout(() => {
      ftsDurumu.sureDoldu = true;
      coz(ZAMAN_ASIMI);
    }, butce);
  });
  let fts: KolSonucu<KolCiktisi> | undefined;
  let anlam: KolSonucu<ArsivIsabeti[]> | undefined;
  let atifSonucu: KolSonucu<KolCiktisi> | undefined;
  let soguk: KolSonucu<SogukKunye[]> | undefined;
  let numara: KolSonucu<{ kimlikler: string[]; maliyet: D1Maliyeti }> | undefined;
  try {
    [fts, anlam, atifSonucu, soguk, numara] = await Promise.all([
      ifade === null ? undefined : kolCalistir(() => ftsAra(ab, ifade, { tur, mahkemeler, kanun, istenenMadde, kanunIci: g.kanunIci === true && kanun === undefined }, ftsDurumu), butceSozu),
      anlamGerek ? kolCalistir(() => anlamAra(ab, metin, { tur, mahkemeler }, ADAY_SAYISI), butceSozu) : undefined,
      atifPlan === null ? undefined : kolCalistir(() => atifAra(ab, atifPlan, metin, tur), butceSozu),
      sogukFiltresi === undefined ? undefined : kolCalistir(() => sogukKunyeAra(ab, sogukFiltresi, sogukAzami(sogukFiltresi) + 1), butceSozu),
      tur !== "karar" || kunye === undefined || (kunye.esas_no === undefined && kunye.karar_no === undefined) ? undefined : kolCalistir(() => sicakNumarayla(ab, kunye, mahkemeler), butceSozu),
    ]);
  } finally {
    clearTimeout(zamanlayici);
  }

  let ftsListe: ArsivIsabeti[] = [];
  let baslikta: ArsivIsabeti[] = [];
  let vektorsuz: ReadonlySet<string> | undefined;
  let ftsMaliyet: D1Maliyeti = { rows_read: null, ms: null };
  let kanununki: ArsivIsabeti[] = [];
  let maddeninki: ArsivIsabeti[] = [];
  let kanunIci: ReadonlyMap<string, readonly string[]> = new Map();
  if (fts?.durum === "tamam") {
    if (tur === "mevzuat") {
      baslikta = basligiTasiyanlar(fts.deger.liste, metin);
      vektorsuz = fts.deger.vektorsuz;
    }
    ftsListe = [...new Set([...baslikta, ...fts.deger.liste])];
    kanununki = basligaGore(fts.deger.kanunun ?? [], metin);
    maddeninki = fts.deger.istenen ?? [];
    kanunIci = fts.deger.kanunIci ?? kanunIci;
    ftsMaliyet = fts.deger.maliyet;
  } else if (fts?.durum === "zaman_asimi") uyari(`${HATA}fts_zaman_asimi`);
  else if (fts?.durum === "hata") uyari(fts.hata instanceof OkumaKotasiDolu ? `${ATLANDI}okuma_kotasi` : `${HATA}fts`);

  let anlamListe: ArsivIsabeti[] = [];
  if (anlam?.durum === "tamam") anlamListe = anlam.deger;
  else if (anlam?.durum === "zaman_asimi") uyari(`${HATA}vektor_zaman_asimi`);
  else if (anlam?.durum === "hata") uyari(anlam.hata instanceof AnlamAramaHatasi ? (`${HATA}${anlam.hata.asama}` as ArsivKoluUyarisi) : `${HATA}vektor`);

  let atifListe: ArsivIsabeti[] = [];
  let atifMaliyet: D1Maliyeti = { rows_read: null, ms: null };
  if (atifSonucu?.durum === "tamam") {
    atifListe = atifSonucu.deger.liste;
    atifMaliyet = atifSonucu.deger.maliyet;
  } else if (atifSonucu?.durum === "zaman_asimi") uyari(`${HATA}atif_zaman_asimi`);
  else if (atifSonucu?.durum === "hata") uyari(`${HATA}atif`);

  let sogukKunyeler: SogukKunye[] = [];
  if (soguk?.durum === "tamam") {
    const azami = sogukAzami(sogukFiltresi!);
    sogukKunyeler = soguk.deger.slice(0, azami);
    if (soguk.deger.length > azami) uyari(`${KESILDI}soguk`);
  } else if (soguk?.durum === "zaman_asimi") uyari(`${HATA}soguk_zaman_asimi`);
  else if (soguk?.durum === "hata") uyari(soguk.hata instanceof OkumaKotasiDolu ? `${ATLANDI}okuma_kotasi` : soguk.hata instanceof SogukSorguHatasi ? `${ATLANDI}soguk_desteklenmiyor` : `${HATA}soguk`);

  const sicakNumarali = numara?.durum === "tamam" ? numara.deger.kimlikler : [];
  if (numara?.durum === "zaman_asimi") uyari(`${HATA}atif_zaman_asimi`);
  else if (numara?.durum === "hata") uyari(numara.hata instanceof OkumaKotasiDolu ? `${ATLANDI}okuma_kotasi` : `${HATA}atif`);

  const kelimePuani = new Map<string, number>();
  if (kanun !== undefined) for (const i of [...kanununki, ...ftsListe]) kelimePuani.set(i.belge_kimlik, Math.max(i.skor, kelimePuani.get(i.belge_kimlik) ?? 0));
  const enIyiPuan = Math.max(0, ...kelimePuani.values());
  const istenenler = new Map<string, { eslesme: MaddeEslesmesi; parcalar: ArsivIsabeti[] }>();
  for (const kimlik of istenenMadde?.kanunlar ?? []) {
    const buMadde = (i: ArsivIsabeti): boolean => i.belge_kimlik === kimlik && i.madde_no === istenenMadde!.no;
    const [kelimeyle, anlamca] = [maddeninki.filter(buMadde), anlamListe.filter(buMadde)];
    if (kelimeyle.length === 0 && anlamca.length === 0 && !maddeninki.some((i) => i.belge_kimlik === kimlik)) continue;
    const puan = Math.max(0, ...kelimeyle.map((i) => i.skor));
    const tutuyor = anlamca.length > 0 || (puan > 0 && puan >= ISTENEN_MADDE_ORANI * (kelimePuani.get(kimlik) ?? enIyiPuan));
    istenenler.set(kimlik, {
      eslesme: tutuyor ? "tutuyor" : puan > 0 ? "zayif" : kelimeyle.length > 0 ? "tasimiyor" : "yok",
      parcalar: [...new Map([...kelimeyle, ...anlamca].reverse().map((i) => [i.parca_sira, i])).values()].reverse().map((i) => ({ ...i, skor: 1 / (RRF_K + KANUN_PARCA_AZAMI + 1) })), // `kanunParcalari`na giremeyenin puanı; giren parçanınki oradadır
    });
  }
  const kanunParcalari = kanun === undefined ? [] : parcaRrf([kanununki, anlamListe.filter((i) => i.belge_kimlik === kanun)]);
  if (kanunParcalari.length > 0) [atifListe, ftsListe, anlamListe] = [atifListe, ftsListe, anlamListe].map((l) => l.filter((i) => i.belge_kimlik !== kanun)) as [ArsivIsabeti[], ArsivIsabeti[], ArsivIsabeti[]];

  // Atıf anahtar aramasının bulduğu belgeler başa konur (RRF'e girmez); RRF sonucundaki kopyaları atılır.
  const atifBelgeleri = new Set(atifListe.map((i) => i.belge_kimlik));
  const sozcukle = new Set([...atifBelgeleri, ...ftsListe.map((i) => i.belge_kimlik)]);
  const birlesik = rrf([ftsListe, anlamListe], RRF_K, anlamListe.length === 0 ? undefined : vektorsuz).filter((i) => !atifBelgeleri.has(i.belge_kimlik));
  const sirali = [...atifListe, ...basligiOneAl(birlesik, baslikta)];
  const isabetAzami = g.isabetAzami ?? ARSIV_ISABET_AZAMI;
  const anlamla = sirali.filter((i) => !sozcukle.has(i.belge_kimlik)).slice(0, isabetAzami);
  const alinan = new Set([...sirali.filter((i) => sozcukle.has(i.belge_kimlik)).slice(0, isabetAzami), ...anlamla]);
  const isabetler = sirali.filter((i) => alinan.has(i));
  const donen = new Map(isabetler.map((i) => [i.belge_kimlik, i.parca_sira]));
  const oburleri = [...birlesik, ...ftsListe.map((i, n) => ({ ...i, skor: 1 / (RRF_K + n + 1) }))].filter((i) => donen.has(i.belge_kimlik) && donen.get(i.belge_kimlik) !== i.parca_sira);
  const digerParcalar = tur === "mevzuat" ? oburleri.filter((i, n) => oburleri.findIndex((x) => x.belge_kimlik === i.belge_kimlik && x.parca_sira === i.parca_sira) === n) : [];
  gunluk(ab, "arsiv_ara", {
    fts: ftsListe.length,
    anlam: anlamListe.length,
    atif: atifListe.length,
    isabet: isabetler.length,
    soguk: sogukKunyeler.length,
    sicak_numara: sicakNumarali.length,
    uyari: uyarilar.length,
    fts_rows_read: ftsMaliyet.rows_read,
    fts_ms: ftsMaliyet.ms,
    atif_rows_read: atifMaliyet.rows_read,
    kanun_ici: kanunIci.size,
    kanun_ici_hata: ftsDurumu.kanunIciHatasi ? 1 : 0,
    sure_ms: Math.max(0, ab.saat().getTime() - baslangic),
  });
  // Not «ilk N terimle yapıldı» der: kelime araması bitmediyse (kota dolu, hata, zaman aşımı) yazılmaz; o durumu uyarı zaten söyler.
  const kesilen = fts?.durum === "tamam" ? (fts5?.kesilen ?? 0) : 0;
  return {
    isabetler,
    sogukKunyeler,
    uyarilar,
    ...(sicakNumarali.length > 0 ? { sicakNumarali } : {}),
    ...(kesilen > 0 ? { notlar: [terimKesmeNotu(kesilen)] } : {}),
    ...(fts?.durum === "tamam" && fts.deger.havuzDolu ? { havuzDolu: true as const } : {}),
    ...(anlamla.length > 0 ? { yalnizAnlam: new Set(anlamla.map((i) => i.belge_kimlik)) } : {}),
    ...(digerParcalar.length > 0 ? { digerParcalar } : {}),
    ...(kanunParcalari.length > 0 ? { kanunParcalari } : {}),
    ...(istenenler.size > 0 ? { istenenMadde: istenenler } : {}),
    ...(kelimePuani.size > 0 ? { kelimePuani } : {}),
    ...(kanunIci.size > 0 ? { kanunIci } : {}),
  };
}
