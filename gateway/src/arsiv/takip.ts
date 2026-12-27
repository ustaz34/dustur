// Günlük değişiklik takibi (Görev 11; spec §5.5c "Günlük değişiklik takibi"): Resmî Gazete fihristi + Bedesten mevzuat türü değişiklik göstergeleri.
//
// AKIŞ (gece cron'u, `zamanlanmis.ts`; her çalıştırma en çok `TAKIP_ISTEK_AZAMI` = 10 BEKÇİ çağrısı ve 9 dakika (`takip_sure_bitti`); kaynağa yalnız bekçi üzerinden gidilir). Üç aşama, bu SIRAYLA bütçeden pay alır:
//   A. RG FİHRİSTİ (öncelikli). Durum `is_durumu`: `takip:son_gun` (tamamlanan son RG günü). Başlangıç `TAKIP_BASLANGIC_GUNU` (2026-12-01). Günler sırayla `dün`e (İstanbul) kadar okunur
//      (günde 1 çağrı, mükerrer sayı varsa en çok `MUKERRER_FIHRIST_AZAMI` ek); kalemler (günün PDF'i hariç) sıcağa `tur: rg`, `tamlik: kismi` yazılır (metin = başlık). Gün YALNIZ fihristin okunmasına
//      bağlıdır: Bedesten tarafındaki bir sorun günü hiç etkilemez. Resmî Gazete'ye gecede en çok `TAKIP_RG_AZAMI` = 5 istek gider: birikmiş günler gecelere yayılır (23 gün ~6 gecedir), kalan pay Bedesten'indir.
//      Mevzuat başlıklı kalemler (`mevzuatGrubu`) "değişti" ADAYI olarak `takip:bekleyen` listesine yazılır (gün tamamlanmadan önce); aday listesi KALICIDIR.
//   B. BEDESTEN (kalan bütçe). Yetişilmişse (`son_gun = dün`) tür listesi (`bedesten.mevzuat_turleri`, en çok 1 çağrı) alınır: İLK çalıştırmada yalnız gösterge (baz) KAYDEDİLİR, hiçbir tür "değişti"
//      sayılmaz; sonraki gecelerde baza göre değişen türlerin bekleyen adayları "hazır" olur. Geride kalınan günlerin adayları baz bilinemediğinden doğrudan "hazır"dır (sınırlı: bkz. aşağıda).
//      Hazır adaylar, bütçe elverdikçe, günden güne en çok `GUN_ARAMA_AZAMI` aday olmak üzere işlenir; yetmeyen aday listede kalır ve sonraki gece sürer.
//   C. KALEM METNİ (artan bütçe). Son okunan günün kanun/KHK/CBK kalemlerinin metni (`kalem_getir`, en çok 2) `hamYazVeKuyrukla` ile arşiv kuyruğuna verilir (kuyruk tüketicisi kaynağın kendi
//      çıkarıcısıyla `tam` metni yazar).
//
// ADAY VE HEDEF. Aday = bir RG kalemi. Hedefler: (1) kalemin kendi adı (yeni belge ise Bedesten'de aynı adla bulunur), (2) kalem bir DEĞİŞİKLİK belgesiyse ("… Değişiklik Yapılmasına Dair …") DEĞİŞTİRİLEN
// belge: tek belge adı ("X Yönetmeliğinde …" → "X Yönetmeliği"), başlıkta "N sayılı" atıfları ya da — "… ile Bazı Kanunlarda …" gibi çoklu başlıkta — kalem metninde geçen en çok `ATIF_AZAMI` atıf (`kalem_getir`).
// ATIF TÜRÜ (R-1, S-1): "N sayılı" numarasının türü, O NUMARAYA AİT başlıktan okunur (pencere bir sonraki "N sayılı"da biter). Başlık bir KANUN başlığıysa kanun numarasıdır (`tr://kanun/N`); hemen ardından "Kanun
// Hükmünde(ki) Kararname" ya da "KHK" gelirse KHK, "Cumhurbaşkanlığı Kararnamesi"/"CBK" CBK (kendi tür koduyla aranır, künye kimliğiyle yazılır); yönetmelik/tebliğ/Resmî Gazete sayısı (RG)/karar numaraları hiç
// aranmaz. KHK/CBK ifadesi başlıkta kanun sözcüğünden SONRA da geçiyorsa tür BELİRSİZDİR ve numara aranmaz (ıska kabul, YANLIŞ KANUN kabul edilmez). Başlık penceresi `ATIF_PENCERESI` (800) karakterdir; başlıkta kanun sözcüğünden SONRA "Cumhurbaşkanlığı Kararname…" geçiyorsa (CBK başlığı) numara KANUN/KHK sayılmaz (S-2). Numaranın hemen önünde "Resmî Gazete"/"RG" varsa numara RG sayısıdır, atıf değildir. Aranan numaranın künyesi ATIF TÜRÜNDE olmalıdır (Kanun 375 ≠ KHK
// 375). Kalemin KENDİ numarası ("Kanun No: N", "N sayılı Bazı …" başı) atıf sayılmaz.
//
// AD DOĞRULAMASI. Adla bulunan künye hedefin KENDİSİ olmalıdır (aynı başlıklı onlarca belge olabilir: her değişiklik kanunu "X Kanununda Değişiklik Yapılmasına Dair Kanun" adını taşır): ad ile yenileme YALNIZ İZİN LİSTESİYLE olur (tur 4: 'üretken liste' yerine):
//  (a) başlığın söylediği numara künyenin `mevzuat_no`suna TAM eşitse ("Kanun No: N"; değiştirilen kanunda "N sayılı X Kanununda …"), ya da
//  (b) künyenin RG tarihi VAR ve kalem gününden en çok 1 gün farklıysa VE başlıkta değişiklik kökleri (değişiklik, ek madde, eklenmesi, kaldırıl, yürürlü, bazı, değiştiril; ASCII katlanmış biçimleriyle) YOKSA.
//  Künyenin RG tarihi yoksa (ölçülen: KHK, CBK, yönetmelik, tebliğ) ve numara eşleşmesi de yoksa ad ile HİÇ yenilenmez (ıska kabul, YANLIŞ YAZIM kabul edilmez: `takip_belge_dogrulanamadi`).
//  Künyenin RG tarihi varsa ve ±1 günün dışındaysa numara eşleşse bile reddedilir.
//  Ad eşitliği, parantez içindeki ayırt edici bölümleri (Sıra No, Kararname Numarası, No:) KORUR ve karşılaştırır (S-3); yalnız "(Kanun No: N)" ek bilgisi anahtardan düşer.
//  Değiştirilen (eski) belge (`r:"temel"`) için yayın günü aranmaz: başlık numara söylüyorsa künye o numarayı taşımalıdır; söylemiyorsa yalnız ZATEN arşivde olan belge yenilenir (yeni belge eklenmez).
//  Çıkarılamıyorsa `takip_degisen_belge_bulunamadi` KALICI olarak (RG kalem kimliğiyle, `takip:hatalar`) kaydedilir. Hiçbir hedefte belge bulunamazsa aday sonraki gecelerde
// (toplam `BULUNAMADI_DENEME_AZAMI`) yeniden denenir (Bedesten RG'den geç güncellenebilir), sonra aynı kayıtla bırakılır. Bulunan her belge baştan okunur: ham `hamYaz` ile R2'ye (eski sürümün hamı içerik
// adresli anahtarda KALIR; R2 kotası doluysa ham yazılmaz, metin yine güncellenir ve `takip_ham_yazilmadi` uyarısı verilir), metin `belgeYaz` ile sıcağa (`guncellendi`; sıcakta yoksa yalnız kanun/KHK/CBK `yeni` eklenir, yönetmelik/tebliğ yalnız zaten arşivdeyse güncellenir).
//
// ZEHİRLİ KAYIT (I-1, m-1, m-2). Bir adayın kaynak sorunu (zaman aşımı, 5xx…) o gece Aşama B'yi durdurur ve adayı kuyruğun sonuna atar. AYNI aday `OGE_HATA_ESIGI` (3) ayrı gece üst üste düşerse ATLANIR: kimliği
// sınırlı bir listede (`takip:hatalar.atlanan`) saklanır, `takip_ogen_atlandi` uyarısı verilir ve kuyruk ilerler. Sayaç yalnız kaynağın o gece zaten yanıt verdiği (daha önce başarılı/içerik düzeyinde yanıtlı çağrı)
// durumda artar: genel kesintide hiçbir aday atlanmaz. Kaynak henüz yanıt vermemişken düşen aday ŞÜPHELİ sayılır (suçlanmaz, sırada sona atılır) ve aşama sıradaki adayla sürer; kaynak o gece SONRADAN yanıt verirse
// şüpheliler suçlanır, `SUPHELI_AZAMI` aday yanıtsız düşerse aşama durur (genel kesinti). Hata almış aday, almamıştan SONRA denenir. RG günü adayların fihristine değil BEDESTEN'e bağlı olmadığından zehirli bir
// Bedesten kaydı günleri durdurmaz. FİHRİSTİ 404 DÖNEN GÜN (R-3) aynı sayaçla (`gun:<gün>`) `OGE_HATA_ESIGI` gece denenir ve ilerlemez (sonraki günler de bekler); sonra `takip:hatalar.gunler_yok`a kalıcı yazılır,
// `takip_gun_atlandi` uyarısı verilir ve gün atlanır.
//
// GÖSTERGE (I-4). `last_operation_date` (ölçülen yanıtta YOK) ve `count`: iki tarafta karşılaştırılabilen her gösterge BAKILIR ve BİRİ bile değişmişse tür değişmiştir. Hiçbiri karşılaştırılamıyorsa tür değişmiş sayılır ve
// `takip_tur_bilinmiyor` uyarısı verilir. Grubun tür kodu listede yoksa `takip_tur_kodu_yok:<KOD>` uyarısı verilir; hiçbir kodu yoksa grup değişmiş sayılır.
//
// DURUM SATIRLARI (`is_durumu`): `takip:son_gun`, `takip:turler` (baz), `takip:bekleyen` (aday listesi; sınırlı), `takip:hatalar` (sayaç + atlanan + bulunamayan + kesilen + gunler_yok + mukerrer_yok + disarida; hepsi sınırlı), `takip:son_ozet` (son çalıştırmanın özeti:
// uyarı adları + sayıları, gün aralığı, istek sayısı; Görev 13 `kaynak_saglik` bunu gösterecek).
//
// KANUN SERİSİ. Kanun numarası 1960'ta yeniden başladı (tertip 1–3: 1960 öncesi; 4 ve 5: sonrası): `tr://kanun/<no>` YALNIZ tertibi `GUNCEL_KANUN_TERTIPLERI` içinde olan kanun için kullanılır, 1960 öncesi kanun
// KAYNAK kimliğiyle (`bedesten_mevzuat:<id>`) yazılır (`kanun-seri.ts`). Numarayla anılan kanunda güncel seri önceliklidir; o numarada yalnız eski seri varsa anılan odur (İİK değişikliği). Tertibi okunamayan kanun sıcağa
// YAZILMAZ: değişiklik kaynak kimliğiyle günlüğe kaydedilir ve `takip_kanun_serisi_belirsiz` uyarısı verilir. Kanun dışı türlerde adres türetilmez (kimlik künyenin kendi kimliğidir).
//
// KOTA. Belge yazımları `belgeYaz`dan geçer (D1 yazma sayacını o ayırır). Durum satırı yazımları (`is_durumu`) çalıştırma sonunda tek `kotaEkle` ile sayaca eklenir (yazım başına en çok 2 satır).
//
// GÜNLÜK. Yalnız kimlik (belge ve kaynak kimlikleri), gün, sayı ve sabit olay/uyarı adları yazılır. Başlık, metin, sorgu ve hata ayrıntısı ASLA yazılmaz. `takip_ozet` uyarıların ADLARINI ve sayılarını taşır.
//
// BİLİNEN SINIRLAR (kabul edilmiş, raporlanmış):
//   - `mevzuat_turleri` yanıtı KISMEN ölçüldü: `count` var, `lastOperationDate` ölçülen yanıtta YOK (docs/olcum/2026-12-mevzuat-turleri.json). Biçim tanınmazsa tür kapısı açılmaz (`takip_turler_sekli_bilinmiyor`);
//     RG fihristi yine işlenir, günler ilerler, geri doldurma adayları (baz gerektirmeyen) yine aranır.
//   - Aday sayısı gecelik bütçenin üstündeyse kuyruk büyür; kuyruk sınırlıdır. Dolunca EN DÜŞÜK öncelikli kayıt (en yüksek `bul`, sonra en eski gün, sonra en geri grup) çıkar; çıkan/hiç girmeyen adayların kimliği
//     `takip:hatalar.kesilen`e yazılır ve uyarılar SAYI taşır (`takip_bekleyen_dolu=<adet>`, `takip_aday_kesildi:<gün>=<adet>`). Bekleme süresi dolan kapalı aday düşer (`takip_aday_suresi_doldu`).
//   - Kuyruk eleme sırasında işlenebilir ("hazir") aday, işlenemeyen ("bekliyor": kapı kapalı) yeni aday için çıkarılmaz; bayat yeniden-denemeler (`bul` > 0) yine önce çıkar.
//   - Fihristi 404 dönen bir gün 3 gece sonraki günleri de bekletir (sonra atlanır). `takip:son_ozet` her gece ÜZERİNE yazılır: kalıcı iz yalnız `atlanan`, `bulunamayan`, `kesilen`, `gunler_yok` listeleridir.
//   - "Bazı Kanunlarda …" gibi çoklu başlıkta yalnız `ATIF_AZAMI` numara yenilenir: önce `mevzuat_takip`te takibe alınmış kanunlar, sonra metindeki sıra. Yenilenmeyen kanun numaraları `takip:hatalar.disarida`ya yazılır;
//     takipte olanı kullanıcıya `mevzuat_takip` söyler. Başlıkta "N sayılı" varsa kalem metni okunmaz: "… ile Bazı Kanunlarda"nın öbür kanunları bilinmez.

import { aramaIfadesi } from "../arama-ifadesi";
import { cagriAnahtari } from "../cagri-anahtari";
import type { Env } from "../env";
import { bekciCagir, hamYazilabilir, type FederasyonBaglami, type FederasyonManifestleri } from "../federasyon";
import { GirdiHatasi } from "../girdi-hatasi";
import { belgeTamligi } from "../govde-resim";
import { hamYaz } from "../ham-depo";
import { manifestler as paketliManifestler } from "../manifestler";
import { HEDEF_TUR_KODLARI, type MevzuatHedefTuru } from "../mevzuat-turleri";
import { sha256Hex } from "../ozet";
import { AramaSonucu, Belge, istanbulZamani, RGKalemi, type CagriSonucu, type MevzuatKunye } from "../tipler";
import { trKucuk } from "../turkce";
import { arsivBaglami, type ArsivBaglami } from "./baglam";
import { butceyle } from "./karar-kolu";
import { eskiSeriKanunuMu, GUNCEL_KANUN_TERTIPLERI, guncelKanunTertibiMi, kanunKimligiYazilabilir } from "./kanun-seri";
import { kotaEkle } from "./kota";
import { hamYazVeKuyrukla } from "./kuyruk";
import { belgeKimligi, belgeYaz, gunluk } from "./sicak-depo";

// --- sabitler --------------------------------------------------------------------------------------------------

/** Bir çalıştırmanın en çok bekçi çağrısı (başarılı ya da değil, her çağrı sayılır). */
export const TAKIP_ISTEK_AZAMI = 10;
/**
 * Bunun en çok bu kadarı Resmî Gazete'ye gider: olağan gecenin en yükseği (1 fihrist + 2 mükerrer + 2 kalem metni). Site, geliştirici IP'sini bir kez engellemiş güvenlik duvarının
 * arkasındadır; birikmiş günler (ilk açılışta 1 Aralık'tan bu yana) toplu çekilmez, gecelere yayılır.
 */
export const TAKIP_RG_AZAMI = 5;
/** Gecenin süresi: zamanlanmış işin 15 dakikasının 4'ü nöbetindir (`uyum/nobet.ts`). Dolunca yeni istek atılmaz, kaldığı yer yazılır. */
const TAKIP_SURE_AZAMI_MS = 540_000;
/** Bekçi 45 saniyede yanıtlar; ondan uzun süren çağrı askıda kalmıştır. */
const ISTEK_SURE_AZAMI_MS = 50_000;
/** `takip:son_gun` yoksa ilk işlenen gün (tohum alma tarihinden önce: spec §5.5c "Tohum tazeliği"). */
export const TAKIP_BASLANGIC_GUNU = "2026-12-01";
export const TAKIP_SON_GUN_ADI = "takip:son_gun";
export const TAKIP_TURLER_ADI = "takip:turler";
export const TAKIP_BEKLEYEN_ADI = "takip:bekleyen";
export const TAKIP_HATALAR_ADI = "takip:hatalar";
export const TAKIP_SON_OZET_ADI = "takip:son_ozet";
/** Günde en çok kaç mükerrer sayının fihristi okunur (en küçük sayılar). Fazlası `takip_mukerrer_atlandi`. */
export const MUKERRER_FIHRIST_AZAMI = 2;
/** Günde en çok kaç kalemin (kanun/KHK/CBK) metni `kalem_getir` ile okunur. */
export const KALEM_METNI_GUNLUK_AZAMI = 2;
/** Bir günde sıcağa yazılan en çok fihrist kalemi (fihrist sayfası zaten ≤ 2000 bağlantıdır). Fazlası `takip_kalem_kesildi`. */
export const GUN_KALEM_AZAMI = 500;
/** Bu kadar kalem yazıldıysa çalıştırma YENİ gün başlatmaz (alt istek sınırı: kalem başına ~5 D1 çağrısı). Başlanan gün tamamlanır. */
export const CALISMA_KALEM_YUMUSAK_AZAMI = 600;
/** `mevzuat_ara` sayfa boyutu: başlığı eşit tek künye aranır. */
export const ARAMA_BOYUTU = 5;
/** `mevzuat_ara` `phrase` en çok kod noktası. */
const PHRASE_AZAMI = 250;
/** Kalıcı aday listesinin en çok uzunluğu; dolunca en DÜŞÜK öncelikli kayıt çıkar (`takip_bekleyen_dolu=<adet>`, kimlikler `takip:hatalar.kesilen`). */
export const TAKIP_BEKLEYEN_AZAMI = 300;
/** Bir RG gününden listeye en çok kaç aday alınır (öncelik sırasıyla; fazlası `takip_aday_kesildi:<gün>`). */
export const GUN_ADAY_AZAMI = 25;
/** Bir gecede, aynı RG gününün en çok kaç adayı işleme alınır (günler arasında adil dağılım). */
export const GUN_ARAMA_AZAMI = 4;
/** Türü değişmediği için "bekliyor" kalan aday, günü bu kadar gün eskiyince düşer (Bedesten RG'den geç güncellenebilir: kısa bir bekleme). */
export const BEKLEME_GUN_AZAMI = 3;
/** Hiçbir hedefte belge bulunamayan adayın toplam deneme gecesi. */
export const BULUNAMADI_DENEME_AZAMI = 3;
/** Aynı aday bu kadar AYRI gece kaynak sorunuyla düşerse atlanır; aynı sayaç, fihristi 404 dönen günü de bu kadar gece dener. */
export const OGE_HATA_ESIGI = 3;
/** Kaynağın o gece hiç yanıt vermediği gecede, sorunlu çıkan bu kadar aday "şüpheli" olunca aşama durur (genel kesinti varsayılır). */
export const SUPHELI_AZAMI = 2;
/** `takip:hatalar` listelerinin en çok uzunluğu (en eski düşer). */
export const HATA_LISTESI_AZAMI = 100;
/** Çoklu değişiklik başlığında / kalem metninde en çok kaç atıf numarası yenilenir. */
export const ATIF_AZAMI = 3;
/** Kalem metninden numara aranan en çok kod birimi. Takipteki kanun bütün metinde aranır. */
const METIN_TARAMA_AZAMI = 40_000;
/** Dışarıda kalan kanunlar listesinde bir kalemin en çok numarası. */
const DISARIDA_NO_AZAMI = 200;
/** `mevzuat_takip` kaydının `KUNYE_KV` öneki; ardından `<kanun no>/<madde>` gelir. Kapının tek kullanıcısı vardır (`authorize.ts`): çok kullanıcıya geçilirse `sahip` oturumun sahibi olur. */
export const TAKIP_KAYDI_ONEKI = "takip:v1:sahip:";
const BEDESTEN_KIMLIK_ONEKI = "bedesten_mevzuat:";
// `tr://kanun/<no>` kimliğine yazılabilen Düstur tertipleri (`GUNCEL_KANUN_TERTIPLERI`) ve adres öneki `kanun-seri.ts`tedir (kuyruk tüketicisiyle ORTAK kural, Görev 12b ek 1); eski içe aktarmalar bozulmasın diye buradan da dışa açılır.
export { GUNCEL_KANUN_TERTIPLERI };

/** Aday önceliği: birinci sıradaki önce işlenir (bütçe yetmezse sondakiler bekler). */
const GRUP_SIRASI: readonly MevzuatHedefTuru[] = ["kanun", "khk", "cbk", "yonetmelik", "teblig"];
/** Sıcakta yoksa yeni belge olarak eklenebilen gruplar (birincil mevzuat); yönetmelik/tebliğ yalnız zaten arşivdeyse güncellenir. */
const YENI_EKLENEBILIR: readonly MevzuatHedefTuru[] = ["kanun", "khk", "cbk"];
/** `kalem_getir` ile metni okunan gruplar. */
const KALEM_METNI_GRUPLARI: readonly MevzuatHedefTuru[] = ["kanun", "khk", "cbk"];

/** Bekçi `sebep`lerinden "bu öğenin içeriği/biçimi sorunlu" olanlar; kaynağın erişilemezliği DEĞİL. Başka her sebep (ağ, zaman aşımı, 5xx, 403/429, devre) kaynak sorunudur. */
const ICERIK_SEBEPLERI: ReadonlySet<string> = new Set(["http_404", "ayristirma", "ayristirma_kaymasi", "pdf_donusturulemedi", "indeks_yok"]);

export type TakipSonucu = {
  /** Yapılan bekçi çağrısı sayısı. */
  istek: number;
  /** Bu çalıştırmada yeniden okunup sıcağa yazılan (`yeni` ya da `guncellendi`) mevzuat belgesi sayısı (RG fihrist kalemleri sayılmaz). */
  guncellenen: number;
  /** Tekil, sabit uyarı adları (bazıları `:<gun>`/`:<sebep>` ekler). Belge başlığı ya da hata ayrıntısı içermez. */
  uyarilar: string[];
};

/** `gunlukTakip` test dikişleri; üretimde hiçbiri verilmez. */
export type TakipDikisi = {
  /** Manifestler (varsayılan: üretilen paket). */
  manifestler?: FederasyonManifestleri;
  /** Kova → bekçi ucu (varsayılan: `env.BEKCI`). */
  bekci?: FederasyonBaglami["bekci"];
  /** Yalnız testler: varsayılan sınırlar yerine geçen küçük sınırlar. */
  sinirlar?: { gunKalem?: number; calismaKalem?: number; bekleyen?: number };
};

// --- saf yardımcılar -------------------------------------------------------------------------------------------

const GUN_KALIBI = /^\d{4}-\d{2}-\d{2}$/;

/** `gun` (`YYYY-AA-GG`) + `n` takvim günü. */
export function gunEkle(gun: string, n: number): string {
  return new Date(Date.parse(`${gun}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Takvimde var olan `YYYY-AA-GG` mi (`2026-02-30` değil). */
function gunGecerli(gun: unknown): gun is string {
  return typeof gun === "string" && GUN_KALIBI.test(gun) && Number.isFinite(Date.parse(`${gun}T00:00:00.000Z`)) && gunEkle(gun, 0) === gun;
}

/** İki `YYYY-AA-GG` arasındaki tam gün sayısı (`b` − `a`). */
const gunFarki = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00.000Z`) - Date.parse(`${a}T00:00:00.000Z`)) / 86_400_000);

/** İstanbul takvimi günü (`istanbulZamani` sabit +03:00; Türkiye'de yaz saati yoktur). */
const istanbulGunu = (an: Date): string => istanbulZamani(an).slice(0, 10);

function sozcukler(metin: string): string[] {
  return trKucuk(metin).split(/[^\p{L}\p{N}]+/u).filter((s) => s !== "");
}

/** Parantez içleri (kapanmayan parantez sonuna kadar) atılmış başlık. */
const parantezsiz = (baslik: string): string => baslik.replace(/\([^)]*\)?/g, " ");

/**
 * Bir RG kalem başlığının mevzuat grubu; mevzuat değilse `null`. SON sözcük belirler (parantez içleri atılır): `…Kanun(u)`, `…Yönetmelik(ği)`, `…Tebliğ(i)`, `…Kararname(si)` (KHK: `kanun hükmünde`,
 * CBK: `cumhurbaşkanlığı` geçiyorsa). "…Kanun Hükmünde Kararnamenin … Hakkında Kanun" kanundur. Cumhurbaşkanı kararı, genelge, ilan vb. `null`.
 */
export function mevzuatGrubu(baslik: string): MevzuatHedefTuru | null {
  const temiz = parantezsiz(baslik);
  const kelimeler = sozcukler(temiz);
  const son = kelimeler.at(-1);
  if (son === undefined) return null;
  if (son.startsWith("kanun")) return "kanun";
  if (/^yönetmeli[kğ]/.test(son)) return "yonetmelik";
  if (son.startsWith("tebliğ")) return "teblig";
  if (son.startsWith("kararname")) {
    const hepsi = kelimeler.join(" ");
    if (hepsi.includes("kanun hükmünde")) return "khk";
    if (hepsi.includes("cumhurbaşkanlığı")) return "cbk";
  }
  return null;
}

/** Resmî Gazete ile kaynak aynı adı şapkalı ya da şapkasız yazabilir (`İskân Kanunu`, `İSKAN KANUNU`). `hükûmet`in yaygın şapkasız yazımı `hükümet`tir: üç yazımı da ona iner. */
const sapkasiz = (kucuk: string): string => kucuk.replace(/hük[ûu]met/g, "hükümet").replace(/â/g, "a").replace(/î/g, "i").replace(/û/g, "u");

/**
 * Başlık karşılaştırma anahtarı: Türkçe küçük harf, şapkasız, baştaki "N sayılı" atılmış, noktalama tek boşluk. Parantez içleri atılır AMA içinde RAKAM olan (belgeyi tanımlayan: "(Sıra No: 2)", "(Seri No: 3)",
 * "(Kararname Numarası: 85)", "(No: 7)") parantezler anahtarda KALIR: aynı adlı serinin farklı üyeleri eşit sayılmaz (S-3). Yalnız "(Kanun No: N)" atılır: o, belgenin kendi numarasıdır ve künyenin adında
 * bulunmaz; numara olarak ayrıca (`hedef.no`) karşılaştırılır.
 */
export function baslikAnahtari(baslik: string): string {
  const ad = sapkasiz(trKucuk(baslik));
  const kimlikli = [...ad.matchAll(/\(([^)]*)\)?/gu)]
    .map((m) => m[1] ?? "")
    .filter((p) => /\d/u.test(p) && !/kanun\s+(?:no|numarası)/u.test(p))
    .map((p) => sozcukler(p).join(" "));
  const ana = sozcukler(parantezsiz(ad).replace(/^\s*\d+\s+sayılı\s+/, "")).join(" ");
  return kimlikli.length === 0 ? ana : `${ana} (${kimlikli.join(") (")})`;
}

/**
 * Başlıktan ad araması ifadesi (Bedesten noktalamayı reddeder); aranacak harf ya da rakam yoksa `null`. YALNIZ kaynağa gider: bulunan künye özgün başlıkla eşleştirilir (`baslikAnahtari`).
 * `islecsiz`: başlıktaki tire ve artı noktalamadır (`-Seri`, adında «Seri» geçen belgeyi dışlardı); sorgunun dışlama denetimi de çalışmaz, çünkü hatası burada `null` sayılır ve belgeyi üç gece sonra bıraktırırdı.
 * SINIR: ifade şapkasız gider, kaynak şapkalı harfi ayrı sayar: adı şapkalı kayıtlı belge gelmez (`takip_belge_bulunamadi`). `mevzuat_ara`daki ikinci arama (`mevzuat-adi.ts`) burada yoktur.
 */
function phraseOlustur(baslik: string): string | null {
  try {
    return aramaIfadesi(baslik, { kip: "temizle", islecsiz: true, azami: PHRASE_AZAMI }).ifade;
  } catch (e) {
    if (!(e instanceof GirdiHatasi)) throw e;
    return null;
  }
}

/** Başlık bir DEĞİŞİKLİK belgesi mi ("… Değişiklik Yapılmasına Dair …"). */
export function degisiklikMi(baslik: string): boolean {
  return trKucuk(parantezsiz(baslik)).includes("değişiklik yapılmasına dair");
}

/** Türkçe harfleri ASCII'ye katlar (ı→i, ğ→g, ü→u, ş→s, ö→o, ç→c); başlık ASCII yazılmış olabilir. */
const asciiKatla = (metin: string): string => metin.replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c");

/** Değişiklik/ekleme/kaldırma sözcük kökleri (ASCII katlanmış): bu kökleri taşıyan bir başlığın adı belgeyi TEK BAŞINA tanımlamaz (aynı kanunu değiştiren her belge aynı başlığı taşır). */
const DEGISIKLIK_KOKLERI: readonly string[] = ["degisiklik", "ek madde", "eklenmesi", "kaldiril", "yururlu", "bazi", "degistiril"];

/** Başlık değişiklik/ekleme/kaldırma/"Bazı …" sözcüklerinden birini taşıyor mu (Türkçe ya da ASCII yazımla). */
export function degisiklikSozcukluMu(baslik: string): boolean {
  const k = asciiKatla(trKucuk(baslik));
  return DEGISIKLIK_KOKLERI.some((kok) => k.includes(kok));
}

const TEMEL_EKLERI: Readonly<Record<string, string>> = {
  kanununda: "Kanunu",
  kanunda: "Kanunu",
  yönetmeliğinde: "Yönetmeliği",
  yönetmelikte: "Yönetmeliği",
  tebliğinde: "Tebliği",
  tebliğde: "Tebliği",
};

/** Değiştirilen tek belge: adı ve (başlık söylüyorsa, yalnız KANUN için) numarası. */
type Temel = { ad: string; no: string | null };

function temelCoz(baslik: string): Temel | null {
  const s = parantezsiz(baslik).normalize("NFC").replace(/\s+/g, " ").trim();
  const k = trKucuk(s);
  if (k.length !== s.length) return null; // büyük/küçük harf eşlemesi uzunluğu değiştirdi: dilimleme güvenilmez
  const m = /^(.+?)\s+(kanununda|kanunda|yönetmeliğinde|yönetmelikte|tebliğinde|tebliğde)\s+değişiklik yapılmasına dair\s+(?:kanun|yönetmelik|tebliğ)$/u.exec(k);
  if (m === null) return null;
  const bas = /^\s*(\d+)\s+sayılı(?:\s+|$)/iu.exec(s);
  const onek = s.slice(0, m[1]!.length).replace(/^\s*\d+\s+sayılı(?:\s+|$)/iu, "").trim();
  if (onek === "" || sozcukler(onek).length === 0) return null;
  const ok = trKucuk(onek);
  const kanunEki = m[2] === "kanununda" || m[2] === "kanunda";
  if (/\d+\s+sayılı/u.test(ok)) return null; // birden çok belge: tek ad çıkarılamaz
  // " ile " / "Bazı …" koruması YALNIZ kanun eklerinde (m-N1): "Personel Alımı ile Atama Yönetmeliği" tek belgedir; ad eşitliği zaten tam eşitlik ister
  if (kanunEki && (ok.includes(" ile ") || ok.startsWith("bazı "))) return null;
  const ek = TEMEL_EKLERI[m[2]!];
  if (ek === undefined) return null;
  // "5237 sayılı X Kanununda …": baştaki numara DEĞİŞTİRİLEN kanunundur. Yönetmelikte baştaki numara dayanak kanunundur (belgenin numarası değil): kullanılmaz.
  const no = kanunEki && bas !== null && /^\d{3,5}$/u.test(bas[1]!) ? bas[1]! : null;
  return { ad: `${onek} ${ek}`, no };
}

/**
 * "X Kanununda/Yönetmeliğinde/Tebliğinde Değişiklik Yapılmasına Dair …" → DEĞİŞTİRİLEN belgenin adı ("X Kanunu/Yönetmeliği/Tebliği", baştaki "N sayılı" atılmış). Tek belge adı çıkarılamıyorsa
 * ("… ile Bazı Kanunlarda …", çoğul kanun başlığı) `null`.
 */
export function degisiklikTemeli(baslik: string): string | null {
  return temelCoz(baslik)?.ad ?? null;
}

/** Bir "N sayılı" atfının türü: numara, `kanun` (tr://kanun/N), `khk` ya da `cbk` (kendi künye kimliğiyle yazılır; `tr://kanun/N` DEĞİL) belgesine aittir. */
export type Atif = { no: string; grup: "kanun" | "khk" | "cbk" };

/** Başka bir "N sayılı" atfı: bir numaranın başlık penceresi en geç buraya kadardır (başka numaranın başlığına taşmaz). */
const SONRAKI_ATIF = /(?<![\d./-])\d{3,5}\s+sayılı/u;
const AYIRICI = /[\s'’,;:.()[\]\n]+/u;
const NOKTALAMA = /[,;:.()[\]\n]/u;
const HUKMUNDE = /^h[üu]km[üu]nde/u;
/** Başlık penceresinin en çok uzunluğu (kod birimi): "Kanun Hükmünde Kararname" gibi tür belirleyen ifade başlığın sonunda olabilir. */
const ATIF_PENCERESI = 800;

const jetonlar = (metin: string): string[] => metin.split(AYIRICI).filter((k) => k !== "");
/** "Resmî Gazete'nin 6102 sayılı …", "Resmî Gazete 6102 sayılı …", "RG'nin 6102 sayılı …": numaranın hemen önünde Resmî Gazete (ek almış olabilir) varsa numara RG sayısıdır, atıf değildir. */
const RG_SAYISI_ONEKI = /(?:^|[^\p{L}])(?:gazete\p{L}*|rg)(?:['’]\p{L}*)?\s*$/u;

/**
 * "sayılı"dan sonra gelen ifadenin başlık sözcüğü numaranın türünü belirler (R-1, S-1). `null`: kanun/KHK/CBK DEĞİL ya da BELİRSİZ (ıska kabul edilir; yanlış kanun kabul EDİLMEZ).
 * Pencere bir sonraki "N sayılı"da biter. KHK: hemen ardından "Kanun Hükmünde(ki) Kararname" ya da başlığın BAŞINDA "KHK"; "Kanun Hükmünde Kararname" kanun sözcüğünden SONRA (aynı pencerede, uzakta)
 * geçiyorsa ya da pencerede KHK/CBK kısaltması varsa tür belirsizdir ("X Kanununda Değişiklik … Kanun Hükmünde Kararname" bir KHK'dir; "Bazı Kanun ve Kanun Hükmünde Kararnamelerde … Kanun" ise kanundur).
 * Resmî Gazete (RG, "Resmî Gazete'nin … nüshası") ve BKK kısaltmaları sayıyı RG sayısı yapar → `null`.
 */
function atifTuru(sonrasi: string): Atif["grup"] | null {
  const kes = sonrasi.search(SONRAKI_ATIF);
  const pencere = kes >= 0 ? sonrasi.slice(0, kes) : sonrasi;
  const hepsi = jetonlar(pencere);
  const oncesi = jetonlar(pencere.split(NOKTALAMA, 1)[0] ?? "").length; // ilk noktalamadan önceki sözcük sayısı
  const ifade = hepsi.slice(0, Math.min(oncesi, 10));
  const khkIfadesi = (j: number): boolean => hepsi[j] === "kanun" && HUKMUNDE.test(hepsi[j + 1] ?? ""); // "Kanun Hükmünde(ki) …": sonrası kesilmiş/başka sözcük olsa da KHK ifadesi sayılır (belirsizlik yönünde)
  for (const [i, k] of ifade.entries()) {
    if (k === "khk") return i === 0 ? "khk" : null;
    if (k === "cbk" || k === "cbkn") return i === 0 ? "cbk" : null;
    if (k === "rg" || k === "bkk") return null;
    if (k.startsWith("kanun")) {
      const ileri = hepsi.findIndex((_, j) => j >= i && khkIfadesi(j));
      // "… Kanununun … Cumhurbaşkanlığı Kararnamesi": numara CBK'nındır, kanunun değil (S-2): belirsiz
      if (hepsi.some((w, j) => j > i && w.startsWith("cumhurbaşkanlığı") && (hepsi[j + 1] ?? "").startsWith("kararname"))) return null;
      if (ileri === i) return "khk";
      if (ileri > i || hepsi.slice(i + 1).some((w) => w === "khk" || w === "cbk" || w === "cbkn")) return null; // KHK/CBK de anılıyor: hangisinin numarası olduğu belirsiz
      return "kanun";
    }
    if (k.startsWith("kararname")) return ifade[i - 1]?.startsWith("cumhurbaşkanlığı") === true ? "cbk" : null;
    if (/^(yönetmeli|tebliğ|gazete|karar|tüzük|genelge|sözleşme|ilke|mükerrer|nüsha)/u.test(k)) return null; // başka bir belge türünün (ya da RG sayısının) numarası
  }
  return null;
}

/** Kalemin KENDİ numarası ("Kanun No: 7524", "Kanun Numarası 7524"): atıf sayılmaz. */
export function kendiNumaralari(...metinler: string[]): Set<string> {
  const sonuc = new Set<string>();
  for (const metin of metinler) for (const m of trKucuk(metin).matchAll(/kanun\s+(?:no|numarası)\s*[:.]?\s*(\d{1,5})/gu)) sonuc.add(m[1]!);
  return sonuc;
}

/**
 * Metinde "N sayılı" biçiminde geçen KANUN / KHK / CBK atıfları (3-5 hane, tekil, sırayla, en çok `enCok`). Numara, "sayılı"dan sonraki başlık sözcüğüne göre türlenir ("375 sayılı Kanun Hükmünde Kararname"
 * KHK'dir, KANUN değil); yönetmelik, tebliğ, Resmî Gazete sayısı ve karar numaraları atılır. `haric`: kalemin kendi numaraları.
 */
export function atiflariCikar(metin: string, o: { enCok?: number; haric?: ReadonlySet<string> } = {}): Atif[] {
  const enCok = o.enCok ?? ATIF_AZAMI;
  const sonuc: Atif[] = [];
  const kucuk = trKucuk(metin);
  for (const m of kucuk.matchAll(/(?<![\d./-])(\d{3,5})\s+sayılı/gu)) {
    const no = m[1]!;
    if (no.startsWith("0") || o.haric?.has(no) === true) continue;
    // "Resmî Gazete'nin 6102 sayılı nüshası": numaranın hemen önündeki sözcük "gazete…" / "RG" ise numara Resmî Gazete sayısıdır
    if (RG_SAYISI_ONEKI.test(kucuk.slice(Math.max(0, m.index - 40), m.index))) continue;
    const grup = atifTuru(kucuk.slice(m.index + m[0].length, m.index + m[0].length + ATIF_PENCERESI));
    if (grup === null || sonuc.some((a) => a.no === no && a.grup === grup)) continue;
    sonuc.push({ no, grup });
    if (sonuc.length >= enCok) break;
  }
  return sonuc;
}

/** `atiflariCikar`ın yalnız KANUN numaraları (`tr://kanun/N` adaylarını). */
export function sayilariCikar(metin: string, enCok: number = ATIF_AZAMI, haric?: ReadonlySet<string>): string[] {
  return atiflariCikar(metin, { enCok: Number.MAX_SAFE_INTEGER, ...(haric === undefined ? {} : { haric }) })
    .filter((a) => a.grup === "kanun")
    .map((a) => a.no)
    .slice(0, enCok);
}

// --- tür göstergeleri ------------------------------------------------------------------------------------------

type TurBelirteci = { count: number | null; tarih: string | null };
type TurDurumlari = Record<string, TurBelirteci>;

const TUR_KODU_KALIBI = /^[A-Za-z0-9_]{1,40}$/;

/** Adaptörün normalleştirdiği `mevzuat_turleri` sonucu → göstergeler. Biçim tanınmıyorsa `null`. (Adaptör çıktısı güvenilmezmiş gibi okunur: bekçi `veri`si `unknown`dır.) */
function turleriCoz(veri: unknown): TurDurumlari | null {
  if (veri === null || typeof veri !== "object" || Array.isArray(veri)) return null;
  const liste = (veri as { turler?: unknown }).turler;
  if (!Array.isArray(liste)) return null;
  const sonuc: TurDurumlari = {};
  for (const oge of liste) {
    if (oge === null || typeof oge !== "object") continue;
    const { kod, count, last_operation_date: tarih } = oge as { kod?: unknown; count?: unknown; last_operation_date?: unknown };
    if (typeof kod !== "string" || !TUR_KODU_KALIBI.test(kod) || Object.hasOwn(sonuc, kod)) continue;
    sonuc[kod] = {
      count: typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null,
      tarih: typeof tarih === "string" && tarih !== "" ? tarih : null,
    };
  }
  return Object.keys(sonuc).length > 0 ? sonuc : null;
}

/** Kayıtlı `takip:turler` değeri → göstergeler; bozuksa `null`. */
function turDurumuCoz(deger: unknown): TurDurumlari | null {
  if (deger === null || typeof deger !== "object") return null;
  const t = (deger as { turler?: unknown }).turler;
  if (t === null || typeof t !== "object" || Array.isArray(t)) return null;
  const sonuc: TurDurumlari = {};
  for (const [kod, b] of Object.entries(t)) {
    if (!TUR_KODU_KALIBI.test(kod) || b === null || typeof b !== "object") continue;
    const { count, tarih } = b as { count?: unknown; tarih?: unknown };
    sonuc[kod] = { count: typeof count === "number" ? count : null, tarih: typeof tarih === "string" ? tarih : null };
  }
  return sonuc;
}

// --- aday ve hata durumu ---------------------------------------------------------------------------------------

type Grup = MevzuatHedefTuru;
/**
 * `ad`: adla aranan belge. `r` yoksa kalemin KENDİSİ (o gün yayımlanan belge); `r: "temel"` değiştirilen (eski) belge. `no`: başlığın söylediği numara (kendisi: kalemin kendi numarası; temel: değiştirilen
 * kanunun numarası); adla bulunan künye bu numarayı taşımalıdır.
 */
type AdHedefi = { t: "ad"; ad: string; r?: "temel"; no?: string };
type Hedef = AdHedefi | { t: "no"; no: string; g?: Atif["grup"] } | { t: "metin"; kalem: RGKalemi };
type Aday = {
  /** RG kalem kimliği (örn. `rg:20261220-3`). */
  id: string;
  gun: string;
  grup: Grup;
  /** `bekliyor`: türü henüz değişmedi (kapı kapalı); `hazir`: aranabilir. */
  durum: "bekliyor" | "hazir";
  /** Aranacak Bedesten tür kodları: kapı açılırken DEĞİŞEN kodlar (geri doldurmada grubun hepsi). */
  turler: string[];
  /** Sıradaki hedefler (ilki bir sonraki). */
  hedefler: Hedef[];
  /** Belge bulunamayan (yeniden denenecek) hedefler. */
  tekrar: Hedef[];
  /** Herhangi bir hedefte belge bulundu/çözüldü mü. */
  bulundu: boolean;
  /** Hiçbir hedefte belge bulunamayan gece sayısı. */
  bul: number;
};

type Hatalar = {
  /** Aday kimliği (ya da `gun:<gün>`, `mukerrer:<gün>/M<n>`) → hata aldığı AYRI gece sayısı. */
  sayac: Record<string, { n: number; gece: string }>;
  atlanan: string[];
  bulunamayan: { id: string; gun: string }[];
  /** Kuyruk dolduğu için (en düşük öncelikli olarak) kuyruktan çıkarılan ya da hiç girmeyen adayların RG kalem kimlikleri. */
  kesilen: string[];
  /** Fihristi `OGE_HATA_ESIGI` gece üst üste 404 dönen, bu yüzden atlanan günler. */
  gunler_yok: string[];
  /** Fihristi `OGE_HATA_ESIGI` gece okunamayan, bu yüzden atlanan mükerrer sayılar. */
  mukerrer_yok: { gun: string; sayi: number }[];
  /** Kalemin andığı ama `ATIF_AZAMI` yüzünden yenilenmeyen kanunların numaraları. */
  disarida: { id: string; gun: string; nolar: string[] }[];
};

const bosHatalar = (): Hatalar => ({ sayac: {}, atlanan: [], bulunamayan: [], kesilen: [], gunler_yok: [], mukerrer_yok: [], disarida: [] });

function hedefCoz(x: unknown): Hedef | null {
  if (x === null || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (o.t === "ad" && typeof o.ad === "string" && o.ad !== "" && o.ad.length <= 600) {
    return { t: "ad", ad: o.ad, ...(o.r === "temel" ? { r: "temel" as const } : {}), ...(typeof o.no === "string" && /^[0-9]{1,9}$/.test(o.no) ? { no: o.no } : {}) };
  }
  if (o.t === "no" && typeof o.no === "string" && /^[0-9]{1,9}$/.test(o.no)) return o.g === "khk" || o.g === "cbk" ? { t: "no", no: o.no, g: o.g } : { t: "no", no: o.no };
  if (o.t === "metin") {
    const k = RGKalemi.safeParse(o.kalem);
    if (k.success) return { t: "metin", kalem: k.data };
  }
  return null;
}

function adayCoz(x: unknown): Aday | null {
  if (x === null || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || o.id === "" || o.id.length > 100 || !gunGecerli(o.gun)) return null;
  if (typeof o.grup !== "string" || !GRUP_SIRASI.includes(o.grup as Grup)) return null;
  if (o.durum !== "bekliyor" && o.durum !== "hazir") return null;
  const liste = (a: unknown): Hedef[] => (Array.isArray(a) ? a.map(hedefCoz).filter((h): h is Hedef => h !== null) : []);
  const bul = typeof o.bul === "number" && Number.isSafeInteger(o.bul) && o.bul >= 0 ? o.bul : 0;
  const grup = o.grup as Grup;
  const turler = Array.isArray(o.turler) ? o.turler.filter((t): t is string => typeof t === "string" && TUR_KODU_KALIBI.test(t)) : [];
  return { id: o.id, gun: o.gun, grup, durum: o.durum, turler: turler.length > 0 ? turler : [...HEDEF_TUR_KODLARI[grup]], hedefler: liste(o.hedefler), tekrar: liste(o.tekrar), bulundu: o.bulundu === true, bul };
}

function hatalarCoz(x: unknown): Hatalar | null {
  if (x === null || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const sonuc = bosHatalar();
  if (o.sayac !== null && typeof o.sayac === "object" && !Array.isArray(o.sayac)) {
    for (const [id, v] of Object.entries(o.sayac)) {
      const { n, gece } = (v ?? {}) as { n?: unknown; gece?: unknown };
      if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && gunGecerli(gece)) sonuc.sayac[id] = { n, gece };
    }
  }
  if (Array.isArray(o.atlanan)) sonuc.atlanan = o.atlanan.filter((s): s is string => typeof s === "string").slice(-HATA_LISTESI_AZAMI);
  if (Array.isArray(o.kesilen)) sonuc.kesilen = o.kesilen.filter((s): s is string => typeof s === "string").slice(-HATA_LISTESI_AZAMI);
  if (Array.isArray(o.gunler_yok)) sonuc.gunler_yok = o.gunler_yok.filter(gunGecerli).slice(-HATA_LISTESI_AZAMI);
  if (Array.isArray(o.mukerrer_yok)) {
    for (const m of o.mukerrer_yok) {
      const { gun, sayi } = (m ?? {}) as { gun?: unknown; sayi?: unknown };
      if (gunGecerli(gun) && typeof sayi === "number" && Number.isSafeInteger(sayi) && sayi >= 1) sonuc.mukerrer_yok.push({ gun, sayi });
    }
    sonuc.mukerrer_yok = sonuc.mukerrer_yok.slice(-HATA_LISTESI_AZAMI);
  }
  if (Array.isArray(o.bulunamayan)) {
    for (const b of o.bulunamayan) {
      const { id, gun } = (b ?? {}) as { id?: unknown; gun?: unknown };
      if (typeof id === "string" && gunGecerli(gun)) sonuc.bulunamayan.push({ id, gun });
    }
    sonuc.bulunamayan = sonuc.bulunamayan.slice(-HATA_LISTESI_AZAMI);
  }
  if (Array.isArray(o.disarida)) {
    for (const d of o.disarida) {
      const { id, gun, nolar } = (d ?? {}) as { id?: unknown; gun?: unknown; nolar?: unknown };
      if (typeof id === "string" && gunGecerli(gun) && Array.isArray(nolar)) sonuc.disarida.push({ id, gun, nolar: nolar.filter((n): n is string => typeof n === "string") });
    }
    sonuc.disarida = sonuc.disarida.slice(-HATA_LISTESI_AZAMI);
  }
  return sonuc;
}

// --- çalışma durumu --------------------------------------------------------------------------------------------

type TurAsamasi = { durum: "alinmadi" } | { durum: "kapali" } | { durum: "hazir"; simdiki: TurDurumlari; degisen: ReadonlySet<string> };

type Calisma = {
  env: Env;
  ab: ArsivBaglami;
  ctx: FederasyonBaglami;
  simdi: Date;
  /** Bu andan sonra istek atılmaz (ms). */
  bitis: number;
  /** İstanbul takvimi: bugün ve dün (son okunan gün). */
  bugun: string;
  dun: string;
  sinirlar: { gunKalem: number; calismaKalem: number; bekleyen: number };
  istek: number;
  /** `istek`in Resmî Gazete payı (`TAKIP_RG_AZAMI`). */
  rgIstek: number;
  /** Bu gece bir fihrist okunamadı (404 dışında): Resmî Gazete'ye bu gece yeni istek gitmez. */
  rgDurdu: boolean;
  guncellenen: number;
  /** Uyarı adı → bu çalıştırmadaki sayısı (ekleme sırası korunur). */
  uyarilar: Map<string, number>;
  /** Yazılan `is_durumu` satırı (çalıştırma sonunda `kotaEkle`). */
  durumYazimi: number;
  /** Bu çalıştırmada sıcağa yazılan RG kalemi (yumuşak tavan). */
  rgYazilan: number;
  /** Kayıtlı tür göstergeleri (baz). `null`: yok ya da bozuk. */
  baz: TurDurumlari | null;
  tur: TurAsamasi;
  /** Bu çalıştırmada yanıt veren (başarılı ya da içerik düzeyinde) kaynaklar: kesintiyi öğe hatasından ayırır. */
  yanitli: Set<string>;
  /** Kaynak henüz yanıt vermemişken sorun çıkaran adaylar: kaynak SONRA yanıt verirse suçlanır (sayaç artar), vermezse suçlanmaz. */
  supheliler: { aday: Aday; kaynak: string }[];
  bekleyen: Aday[];
  bekleyenDegisti: boolean;
  hatalar: Hatalar;
  hatalarDegisti: boolean;
  /** Takibe alınmış kanunların numaraları (`mevzuat_takip`); liste okunamadıysa boş. */
  takipteki: ReadonlySet<string>;
  /** Bu çalıştırmada zaten okunan Bedesten künye kimlikleri (aynı belge iki kez okunmaz). */
  okunan: Set<string>;
  /** Bu çalıştırmada çözülen hedef anahtarı → belge bulundu mu. */
  hedefSonucu: Map<string, boolean>;
  /** `kalem_getir` ile okunan RG kalem kimlikleri (Aşama C aynısını yeniden okumaz). */
  kalemOkunan: Set<string>;
  /** Son okunan RG gününün kalemleri (Aşama C). */
  sonGunOgeleri: RGKalemi[] | null;
  gunIlk: string | null;
  gunSon: string | null;
  /** `son_gun` `dün`e ulaştı mı. */
  yetisildi: boolean;
};

const sureBitti = (c: Calisma): boolean => c.ab.saat().getTime() >= c.bitis;
const kalan = (c: Calisma): number => (sureBitti(c) ? 0 : TAKIP_ISTEK_AZAMI - c.istek);
/** Resmî Gazete'ye bu gece kaç istek daha gidebilir. Fihrist hatasından sonra 0: site bizi durdurmuş olabilir. */
const rgKalan = (c: Calisma): number => (c.rgDurdu ? 0 : Math.min(kalan(c), TAKIP_RG_AZAMI - c.rgIstek));

function uyar(c: Calisma, uyari: string, adet = 1): void {
  c.uyarilar.set(uyari, (c.uyarilar.get(uyari) ?? 0) + adet);
}

/** Günlük hiçbir koşulda çalışmayı bozmaz (saat dikişi bozulsa bile). */
function yaz(c: Calisma, olay: string, alanlar: Record<string, string | number | boolean | null> = {}): void {
  try {
    gunluk(c.ab, olay, alanlar);
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

type Cevap = { tamam: true; veri: unknown } | { tamam: false; sebep: string; ayrinti: string | null };

/** Tek bekçi çağrısı. Çağrı SAYILIR (başarısız olsa da). İstisna fırlatmaz. */
async function cagir(c: Calisma, kaynak: string, islem: string, govde: Record<string, unknown>): Promise<Cevap> {
  c.istek++;
  if (kaynak === "resmi_gazete") c.rgIstek++;
  const kova = c.ctx.manifestler.kaynaklar[kaynak]!.kova;
  let anahtar: string;
  try {
    anahtar = await cagriAnahtari(kaynak, islem, govde);
  } catch {
    return { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: null };
  }
  const sonuc = await butceyle<CagriSonucu>({}, () => bekciCagir(c.ctx, kova, { kaynak, islem, govde, anahtar }), ISTEK_SURE_AZAMI_MS, () => ({ tamam: false, sebep: "zaman_asimi" }));
  if (sonuc.tamam || ICERIK_SEBEPLERI.has(sonuc.sebep)) c.yanitli.add(kaynak);
  return sonuc.tamam ? { tamam: true, veri: sonuc.veri } : { tamam: false, sebep: sonuc.sebep, ayrinti: sonuc.ayrinti ?? null };
}

/** Kaynak sorunu uyarısı (yalnız sebep adı; ayrıntı yazılmaz). */
function kaynakSorunu(c: Calisma, sebep: string): void {
  uyar(c, `takip_istek_hatasi:${sebep}`);
}

// --- durum satırları -------------------------------------------------------------------------------------------

async function durumOku(c: Calisma, ad: string): Promise<unknown> {
  const satir = await c.ab.env.ARSIV_SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(ad).first<{ deger_json: string }>();
  if (satir === null) return undefined;
  try {
    return JSON.parse(satir.deger_json) as unknown;
  } catch {
    return null; // bozuk JSON
  }
}

async function durumYaz(c: Calisma, ad: string, deger: unknown): Promise<void> {
  await c.ab.env.ARSIV_SICAK.prepare(
    "INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme",
  )
    .bind(ad, JSON.stringify(deger), istanbulZamani(c.simdi))
    .run();
  c.durumYazimi++;
}

async function bekleyenYaz(c: Calisma): Promise<void> {
  if (!c.bekleyenDegisti) return;
  await durumYaz(c, TAKIP_BEKLEYEN_ADI, { liste: c.bekleyen });
  c.bekleyenDegisti = false;
}

async function hatalarYaz(c: Calisma): Promise<void> {
  if (!c.hatalarDegisti) return;
  await durumYaz(c, TAKIP_HATALAR_ADI, c.hatalar);
  c.hatalarDegisti = false;
}

/** Sınırlı listeye ekler (en eski düşer). */
function sinirliEkle<T>(liste: T[], oge: T): void {
  liste.push(oge);
  if (liste.length > HATA_LISTESI_AZAMI) liste.splice(0, liste.length - HATA_LISTESI_AZAMI);
}

/** Değişen belgenin bulunamadığını KALICI kaydeder (RG kalem kimliğiyle). */
function bulunamayanEkle(c: Calisma, id: string, gun: string): void {
  if (c.hatalar.bulunamayan.some((b) => b.id === id)) return;
  sinirliEkle(c.hatalar.bulunamayan, { id, gun });
  c.hatalarDegisti = true;
  uyar(c, "takip_degisen_belge_bulunamadi");
  yaz(c, "takip_degisen_belge_bulunamadi", { kimlik: id, gun });
}

// --- RG fihristi -----------------------------------------------------------------------------------------------

type FihristSonucu = { durum: "tamam"; ogeler: RGKalemi[]; mukerrerler: number[] } | { durum: "yalniz_mukerrer"; mukerrerler: number[] } | { durum: "yok" } | { durum: "okunamadi" } | { durum: "dur" };

const MUKERRER_UYARI_ONEKI = "mukerrer_sayi_var:";
const YALNIZ_MUKERRER_ONEKI = "yalniz_mukerrer_fihristi:";

const sayiListesi = (metin: string): number[] => metin.split(",").map(Number).filter((n) => Number.isSafeInteger(n) && n >= 1);

async function fihristOku(c: Calisma, gun: string, mukerrer: number | null): Promise<FihristSonucu> {
  const r = await cagir(c, "resmi_gazete", "fihrist", mukerrer === null ? { gun } : { gun, mukerrer });
  if (!r.tamam) {
    if (mukerrer === null && r.sebep === "ayristirma" && r.ayrinti?.startsWith(YALNIZ_MUKERRER_ONEKI) === true) {
      return { durum: "yalniz_mukerrer", mukerrerler: sayiListesi(r.ayrinti.slice(YALNIZ_MUKERRER_ONEKI.length)) };
    }
    if (r.sebep === "http_404") return { durum: "yok" };
    c.rgDurdu = true;
    if (ICERIK_SEBEPLERI.has(r.sebep)) return { durum: "okunamadi" };
    kaynakSorunu(c, r.sebep);
    return { durum: "dur" };
  }
  const arama = AramaSonucu.safeParse(r.veri);
  if (!arama.success) {
    c.rgDurdu = true;
    return { durum: "okunamadi" };
  }
  const ogeler = arama.data.ogeler.filter((o): o is RGKalemi => o.tip === "rg");
  if (arama.data.uyarilar.includes("sonuc_tavani_kesildi")) uyar(c, "takip_sonuc_tavani_kesildi");
  const mukerrerler = arama.data.uyarilar.filter((u) => u.startsWith(MUKERRER_UYARI_ONEKI)).flatMap((u) => sayiListesi(u.slice(MUKERRER_UYARI_ONEKI.length)));
  return { durum: "tamam", ogeler, mukerrerler };
}

/** `sira = 0` günün bütün PDF'idir, kalem değildir. */
const kalemMi = (k: RGKalemi): boolean => k.sira > 0;

/** Fihrist kalemlerini (günün PDF'i hariç; PDF yayımlanan kurul ve yargı kararları dahil) başlık düzeyinde sıcağa yazar. `false`: çalıştırma durmalı (kota). */
async function kalemleriYaz(c: Calisma, gun: string, ogeler: readonly RGKalemi[]): Promise<boolean> {
  const yazilacak = ogeler.filter(kalemMi);
  if (yazilacak.length > c.sinirlar.gunKalem) uyar(c, `takip_kalem_kesildi:${gun}`);
  for (const k of yazilacak.slice(0, c.sinirlar.gunKalem)) {
    const belge: Belge = { kunye: k, mime: "text/plain", metin: k.baslik, ham_sha256: await sha256Hex(k.baslik), ham_b64: null, uyarilar: [] };
    try {
      const s = await belgeYaz(c.ab, { belge, kaynak: "resmi_gazete", kaynak_kolu: "canli", tamlik: "kismi", alinma_zamani: c.simdi.toISOString(), vektorle: false });
      if (s.durum === "kota") {
        uyar(c, `takip_kota:${s.uyari ?? "bilinmiyor"}`);
        return false;
      }
      c.rgYazilan++;
    } catch (e) {
      if (!(e instanceof RangeError)) throw e; // geçersiz künye/kimlik: bu kalem atlanır; D1 hatası çalıştırmayı durdurur
      uyar(c, "takip_kalem_atlandi");
    }
  }
  return true;
}

/**
 * Kalemin andığı belgelerden yenilenecekler (en çok `ATIF_AZAMI`): `metin`in herhangi bir yerinde anılan takipteki kanunlar, sonra `pencere`de anılma sırası. Seçilmeyen kanunlar `disarida`ya yazılır.
 */
function atifSec(c: Calisma, id: string, gun: string, haric: ReadonlySet<string>, metin: string, pencere = metin): Atif[] {
  const hepsi = atiflariCikar(metin, { enCok: Number.MAX_SAFE_INTEGER, haric });
  const ayni = (a: Atif) => (b: Atif): boolean => a.no === b.no && a.grup === b.grup;
  const secilen = hepsi.filter((a) => a.grup === "kanun" && c.takipteki.has(a.no)).slice(0, ATIF_AZAMI);
  for (const a of atiflariCikar(pencere, { haric })) if (secilen.length < ATIF_AZAMI && !secilen.some(ayni(a))) secilen.push(a);
  const nolar = hepsi.filter((a) => a.grup === "kanun" && !secilen.some(ayni(a))).map((a) => a.no).slice(0, DISARIDA_NO_AZAMI);
  if (nolar.length > 0) {
    c.hatalar.disarida = c.hatalar.disarida.filter((d) => d.id !== id); // gün yeniden okunmuş olabilir
    sinirliEkle(c.hatalar.disarida, { id, gun, nolar });
    c.hatalarDegisti = true;
  }
  return secilen;
}

const atifHedefi = (a: Atif): Hedef => (a.grup === "kanun" ? { t: "no", no: a.no } : { t: "no", no: a.no, g: a.grup });

/**
 * Bir kalem için aday hedefleri: kendi adı (kalemin kendi numarası biliniyorsa onunla) + (değişiklik belgesiyse) DEĞİŞTİRİLEN belge: (1) tek belge adı çıkarılabiliyorsa ("X Yönetmeliğinde …" → "X Yönetmeliği";
 * kanunda başlıktaki numarayla), (2) başlıktaki türlenmiş "N sayılı" atıfları (kalemin kendi numarası hariç; kanun grubunda), (3) çoğul başlıkta kalem metni. `temelYok`: değişiklik belgesi ama
 * değiştirilen belge çıkarılamadı.
 */
function hedefleriKur(c: Calisma, kalem: RGKalemi, gun: string, grup: Grup): { hedefler: Hedef[]; temelYok: boolean } {
  const baslik = kalem.baslik;
  const haric = kendiNumaralari(baslik);
  const bazi = /^\s*(\d{3,5})\s+sayılı\s+bazı(?![\p{L}\p{N}])/u.exec(trKucuk(baslik)); // "N sayılı Bazı Kanunlar …": baştaki numara kalemin KENDİSİDİR (\b ASCII'dir: "ı" sonrasında sınır görmez)
  if (bazi !== null) haric.add(bazi[1]!);
  const kendiNo = haric.size === 1 ? [...haric][0]! : undefined;
  const hedefler: Hedef[] = [{ t: "ad", ad: baslik, ...(kendiNo === undefined ? {} : { no: kendiNo }) }];
  if (!degisiklikMi(baslik)) return { hedefler, temelYok: false };
  const temel = temelCoz(baslik);
  if (temel !== null) {
    hedefler.push({ t: "ad", ad: temel.ad, r: "temel", ...(temel.no === null ? {} : { no: temel.no }) });
    return { hedefler, temelYok: false };
  }
  if (grup === "kanun") {
    const atiflar = atifSec(c, kalem.kimlik, gun, haric, baslik);
    if (atiflar.length > 0) {
      hedefler.push(...atiflar.map(atifHedefi));
      return { hedefler, temelYok: false };
    }
    hedefler.push({ t: "metin", kalem }); // çoğul başlık: atıf numaraları kalem metninden okunacak
    return { hedefler, temelYok: false };
  }
  return { hedefler, temelYok: true };
}

const grupSirasi = (g: Grup): number => GRUP_SIRASI.indexOf(g);

/**
 * Kuyruk sırası: pozitif = `a`, `b`den DAHA DÜŞÜK öncelikli. Çıkarma sırası: en yüksek `bul` (bayat yeniden-denemeler), sonra bu gece İŞLENEMEYEN ("bekliyor": kapı kapalı) adaylar, sonra en eski gün, sonra en geri grup
 * (m-N2: işlenebilir bir aday, henüz işlenemeyen yeni bir aday için çıkarılmaz). Eşitse 0.
 */
const dusukOncelik = (a: Aday, b: Aday): number =>
  a.bul - b.bul || (a.durum === b.durum ? 0 : a.durum === "bekliyor" ? 1 : -1) || (a.gun < b.gun ? 1 : a.gun > b.gun ? -1 : 0) || grupSirasi(a.grup) - grupSirasi(b.grup);

/** Günün mevzuat başlıklı kalemlerini kalıcı aday listesine ekler (gün tamamlanmadan ÖNCE yazılır). Kuyruk doluysa en düşük öncelikli kayıt (yeni ya da eski) çıkar ve kimliği `kesilen` listesine yazılır. */
function adaylariEkle(c: Calisma, gun: string, ogeler: readonly RGKalemi[]): void {
  const mevcutIdler = new Set(c.bekleyen.map((a) => a.id));
  const yeniler: { aday: Aday; temelYok: boolean }[] = [];
  for (const kalem of ogeler) {
    if (!kalemMi(kalem)) continue;
    const grup = mevzuatGrubu(kalem.baslik);
    if (grup === null || mevcutIdler.has(kalem.kimlik)) continue;
    if (c.hatalar.atlanan.includes(kalem.kimlik) || c.hatalar.kesilen.includes(kalem.kimlik) || c.hatalar.bulunamayan.some((b) => b.id === kalem.kimlik)) continue; // daha önce sonuçlanmış ya da kesilmiş
    const { hedefler, temelYok } = hedefleriKur(c, kalem, gun, grup);
    yeniler.push({ aday: { id: kalem.kimlik, gun, grup, durum: gun < c.dun ? "hazir" : "bekliyor", turler: [...HEDEF_TUR_KODLARI[grup]], hedefler, tekrar: [], bulundu: false, bul: 0 }, temelYok });
  }
  yeniler.sort((a, b) => grupSirasi(a.aday.grup) - grupSirasi(b.aday.grup));
  const kesilenKimlik = (id: string): void => {
    if (!c.hatalar.kesilen.includes(id)) sinirliEkle(c.hatalar.kesilen, id);
    c.hatalarDegisti = true;
  };
  if (yeniler.length > GUN_ADAY_AZAMI) {
    for (const { aday } of yeniler.slice(GUN_ADAY_AZAMI)) kesilenKimlik(aday.id);
    uyar(c, `takip_aday_kesildi:${gun}`, yeniler.length - GUN_ADAY_AZAMI);
    yeniler.length = GUN_ADAY_AZAMI;
  }
  let dolu = 0;
  for (const { aday, temelYok } of yeniler) {
    if (c.bekleyen.length >= c.sinirlar.bekleyen) {
      let enDusuk = 0;
      for (const [i, a] of c.bekleyen.entries()) if (dusukOncelik(a, c.bekleyen[enDusuk]!) > 0) enDusuk = i;
      dolu++;
      if (c.bekleyen.length === 0 || dusukOncelik(aday, c.bekleyen[enDusuk]!) >= 0) {
        kesilenKimlik(aday.id); // yeni aday en düşük öncelikli: o girmez
        continue;
      }
      kesilenKimlik(c.bekleyen[enDusuk]!.id);
      c.bekleyen.splice(enDusuk, 1);
    }
    c.bekleyen.push(aday);
    mevcutIdler.add(aday.id);
    c.bekleyenDegisti = true;
    if (temelYok) bulunamayanEkle(c, aday.id, gun); // değişiklik belgesi, değiştirilen belge çıkarılamıyor
  }
  if (dolu > 0) {
    uyar(c, "takip_bekleyen_dolu", dolu);
    yaz(c, "takip_bekleyen_dolu", { gun, adet: dolu });
  }
}

/** Bir RG gününü okur. `true`: gün tamamlandı (adaylar listeye yazıldı; çağıran `son_gun`'u ilerletir). */
async function gunuOku(c: Calisma, gun: string): Promise<boolean> {
  if (rgKalan(c) < 1) return false;
  const ana = await fihristOku(c, gun, null);
  if (ana.durum === "dur") return false;
  if (ana.durum === "okunamadi" || (ana.durum === "yalniz_mukerrer" && ana.mukerrerler.length === 0)) {
    uyar(c, "takip_fihrist_okunamadi"); // biçim kayması: açık uyarı, gün ilerlemez
    return false;
  }
  if (ana.durum === "yok") {
    // 404: geçici bir kaynak aksaklığı da olabilir. Aynı aday sayacı: gün OGE_HATA_ESIGI ayrı gece denenir (gün ilerlemez), sonra kalıcı kayıtla (`gunler_yok`) atlanır.
    const anahtar = `gun:${gun}`;
    if (sayaciArtir(c, anahtar) < OGE_HATA_ESIGI) {
      uyar(c, "takip_gun_yok");
      return false;
    }
    delete c.hatalar.sayac[anahtar];
    if (!c.hatalar.gunler_yok.includes(gun)) sinirliEkle(c.hatalar.gunler_yok, gun);
    c.hatalarDegisti = true;
    uyar(c, "takip_gun_atlandi");
    yaz(c, "takip_gun_atlandi", { gun });
    c.sonGunOgeleri = null;
    return true;
  }
  if (c.hatalar.sayac[`gun:${gun}`] !== undefined) {
    delete c.hatalar.sayac[`gun:${gun}`]; // sayfa geri geldi
    c.hatalarDegisti = true;
  }
  const ogeler = ana.durum === "tamam" ? [...ana.ogeler] : [];
  const mukerrerler = [...new Set(ana.mukerrerler)].sort((a, b) => a - b);
  const alinacak = mukerrerler.slice(0, MUKERRER_FIHRIST_AZAMI);
  if (mukerrerler.length > alinacak.length) uyar(c, "takip_mukerrer_atlandi");
  for (const n of alinacak) {
    if (c.hatalar.mukerrer_yok.some((m) => m.gun === gun && m.sayi === n)) continue; // daha önce kalıcı kayıtla atlandı
    if (rgKalan(c) < 1) return false; // bütçe: gün eksik kalırdı; ertesi gece baştan
    const m = await fihristOku(c, gun, n);
    if (m.durum === "dur") return false;
    const ad = `${gun}/M${n}`;
    const anahtar = `mukerrer:${ad}`;
    if (m.durum === "tamam") {
      ogeler.push(...m.ogeler);
      if (c.hatalar.sayac[anahtar] !== undefined) {
        delete c.hatalar.sayac[anahtar];
        c.hatalarDegisti = true;
      }
      continue;
    }
    // Mükerrer sayı kanun ve karar taşıyabilir: ana fihristteki kuralla OGE_HATA_ESIGI ayrı gece denenir (gün kapanmaz), sonra gün ve sayı kalıcı yazılıp atlanır.
    uyar(c, `takip_mukerrer_okunamadi:${ad}`);
    if (sayaciArtir(c, anahtar) < OGE_HATA_ESIGI) return false;
    delete c.hatalar.sayac[anahtar];
    sinirliEkle(c.hatalar.mukerrer_yok, { gun, sayi: n });
    uyar(c, `takip_mukerrer_atlandi:${ad}`);
    yaz(c, "takip_mukerrer_atlandi", { gun, mukerrer: n });
  }

  if (!(await kalemleriYaz(c, gun, ogeler))) return false;
  adaylariEkle(c, gun, ogeler);
  c.sonGunOgeleri = ogeler;
  yaz(c, "takip_gun", { gun, kalem: ogeler.length, mukerrer: alinacak.length });
  return true;
}

// --- RG kalem metni --------------------------------------------------------------------------------------------

/** `kalem_getir` ile kalemi okur ve (ham saklanabiliyorsa) read-through üreticisine verir. `belge`: okunan metin; `dur`: kaynak sorunu; `yok`: içerik okunamadı. */
async function kalemOku(c: Calisma, k: RGKalemi): Promise<{ durum: "belge"; belge: Belge } | { durum: "dur"; sebep: string } | { durum: "yok" }> {
  const r = await cagir(c, "resmi_gazete", "kalem_getir", { url: k.url });
  if (!r.tamam) {
    if (ICERIK_SEBEPLERI.has(r.sebep)) return { durum: "yok" };
    return { durum: "dur", sebep: r.sebep }; // uyarıyı çağıran verir (aday sayacı ya da aşama durdurma)
  }
  const belge = Belge.safeParse(r.veri);
  if (!belge.success || belge.data.metin.trim() === "") return { durum: "yok" };
  c.kalemOkunan.add(k.kimlik);
  if (hamYazilabilir(c.ctx, "resmi_gazete")) {
    try {
      const anahtar = await hamYazVeKuyrukla(c.env, "resmi_gazete", k.kimlik, belge.data, { kunye: k, tamlik: belgeTamligi(belge.data) });
      if (anahtar === null) uyar(c, "takip_ham_yazilmadi"); // R2 kotası dolu ya da ham yok/bozuk: ileti gitmez, kalem başlık düzeyinde kalır
    } catch {
      uyar(c, "takip_ham_yazma_hatasi"); // R2 hatası: kalem başlık düzeyinde kalır, çalıştırma sürer
    }
  }
  return { durum: "belge", belge: belge.data };
}

/** Aşama C: son okunan günün kanun/KHK/CBK kalemlerinin metni (artan bütçeyle). */
async function kalemMetinleri(c: Calisma): Promise<void> {
  if (c.sonGunOgeleri === null || !hamYazilabilir(c.ctx, "resmi_gazete")) return;
  const secilen = c.sonGunOgeleri.filter((k) => kalemMi(k) && KALEM_METNI_GRUPLARI.includes(mevzuatGrubu(k.baslik) as MevzuatHedefTuru) && !c.kalemOkunan.has(k.kimlik)).slice(0, KALEM_METNI_GUNLUK_AZAMI);
  for (const k of secilen) {
    if (rgKalan(c) < 1) return;
    const r = await kalemOku(c, k);
    if (r.durum === "dur") {
      kaynakSorunu(c, r.sebep);
      return;
    }
    if (r.durum === "yok") uyar(c, "takip_kalem_metni_yok");
  }
}

// --- Bedesten: tür kapısı --------------------------------------------------------------------------------------

/** Tür göstergelerini bir kez alır. `hazir`: kullanılabilir; `kapali`: biçim tanınmadı (uyarı verildi); `dur`: kaynak sorunu; `butce`: istek hakkı yok. */
async function turleriAl(c: Calisma): Promise<"hazir" | "kapali" | "dur" | "butce"> {
  if (c.tur.durum !== "alinmadi") return c.tur.durum === "hazir" ? "hazir" : "kapali";
  if (kalan(c) < 1) return "butce";
  const r = await cagir(c, "bedesten", "mevzuat_turleri", {});
  if (!r.tamam) {
    if (!ICERIK_SEBEPLERI.has(r.sebep)) {
      kaynakSorunu(c, r.sebep);
      return "dur";
    }
    uyar(c, "takip_turler_sekli_bilinmiyor");
    c.tur = { durum: "kapali" };
    return "kapali";
  }
  const simdiki = turleriCoz(r.veri);
  if (simdiki === null) {
    uyar(c, "takip_turler_sekli_bilinmiyor");
    c.tur = { durum: "kapali" };
    return "kapali";
  }
  c.tur = { durum: "hazir", simdiki, degisen: degisenKodlar(c, simdiki) };
  return "hazir";
}

/**
 * Baza göre değişen tür kodları. Baz yoksa (ilk çalıştırma) HİÇBİRİ değişmiş sayılmaz. İki tarafta karşılaştırılabilen her gösterge (`tarih`, `count`) bakılır, BİRİ farklıysa tür değişmiştir;
 * hiçbiri karşılaştırılamıyorsa değişmiş sayılır ve `takip_tur_bilinmiyor` verilir. Baza girmemiş (yeni görülen) kod değişmiş sayılır.
 */
function degisenKodlar(c: Calisma, simdiki: TurDurumlari): Set<string> {
  const degisen = new Set<string>();
  if (c.baz === null) return degisen;
  let bilinmiyor = false;
  for (const [kod, b] of Object.entries(simdiki)) {
    const o = c.baz[kod];
    if (o === undefined) {
      degisen.add(kod);
      continue;
    }
    const tarihKarsilastirilir = o.tarih !== null && b.tarih !== null;
    const sayiKarsilastirilir = o.count !== null && b.count !== null;
    if (!tarihKarsilastirilir && !sayiKarsilastirilir) {
      bilinmiyor = true;
      degisen.add(kod);
    } else if ((tarihKarsilastirilir && o.tarih !== b.tarih) || (sayiKarsilastirilir && o.count !== b.count)) {
      degisen.add(kod);
    }
  }
  if (bilinmiyor) uyar(c, "takip_tur_bilinmiyor"); // gece başına BİR uyarı (tür kodu başına değil)
  return degisen;
}

/** Kapısı kapalı ("bekliyor") adaylardan türü değişenleri "hazir" yapar; bekleme süresi dolanları düşürür. Baz yoksa (ilk çalıştırma) kapı AÇILMAZ. */
function kapiyiAc(c: Calisma, simdiki: TurDurumlari, degisen: ReadonlySet<string>): void {
  const gruplar = new Set(c.bekleyen.filter((a) => a.durum === "bekliyor").map((a) => a.grup));
  for (const g of gruplar) {
    const kodlar = HEDEF_TUR_KODLARI[g];
    const mevcut = kodlar.filter((k) => Object.hasOwn(simdiki, k));
    for (const k of kodlar) if (!mevcut.includes(k)) uyar(c, `takip_tur_kodu_yok:${k}`); // sessiz atlama yok
    if (c.baz === null) continue;
    if (mevcut.length === 0 || mevcut.some((k) => degisen.has(k))) {
      const aranacak = mevcut.length === 0 ? [...kodlar] : mevcut.filter((k) => degisen.has(k)); // yalnız DEĞİŞEN türlerde aranır
      for (const a of c.bekleyen) {
        if (a.grup === g && a.durum === "bekliyor") {
          a.durum = "hazir";
          a.turler = aranacak;
          c.bekleyenDegisti = true;
        }
      }
    }
  }
}

/** Bekleme süresi dolan kapalı adayları düşürür. */
function suresiDolanlariAt(c: Calisma): void {
  const kalanlar = c.bekleyen.filter((a) => {
    const dolu = a.durum === "bekliyor" && gunFarki(a.gun, c.dun) > BEKLEME_GUN_AZAMI;
    if (dolu) uyar(c, "takip_aday_suresi_doldu");
    return !dolu;
  });
  if (kalanlar.length !== c.bekleyen.length) {
    c.bekleyen = kalanlar;
    c.bekleyenDegisti = true;
  }
}

// --- Bedesten: aday işleme -------------------------------------------------------------------------------------

async function sicakVarMi(c: Calisma, kimlik: string): Promise<boolean> {
  return (await c.ab.env.ARSIV_SICAK.prepare("SELECT 1 AS v FROM belge WHERE kimlik = ?1").bind(kimlik).first()) !== null;
}

type HedefSonucu = "bulundu" | "yok" | "butce" | "dur" | "atla" | "supheli" | "genisledi" | "ertele";

/** `anahtar` için hata sayacını, bu gece henüz sayılmadıysa, bir artırır (aynı gece iki kez sayılmaz); yeni değeri döndürür. Sayaç sınırlıdır (en eski anahtar düşer). */
function sayaciArtir(c: Calisma, anahtar: string): number {
  const girdi = c.hatalar.sayac[anahtar] ?? { n: 0, gece: "" };
  if (girdi.gece !== c.bugun) {
    girdi.n++;
    girdi.gece = c.bugun;
  }
  c.hatalar.sayac[anahtar] = girdi;
  const anahtarlar = Object.keys(c.hatalar.sayac);
  if (anahtarlar.length > HATA_LISTESI_AZAMI) delete c.hatalar.sayac[anahtarlar.find((k) => k !== anahtar)!];
  c.hatalarDegisti = true;
  return girdi.n;
}

/** Adayı bu gece kaynak sorunu yüzünden suçlar: sayaç artar, eşik dolunca aday atlanır (`atla`), değilse `dur`. */
function adayiSucla(c: Calisma, aday: Aday): "dur" | "atla" {
  const n = sayaciArtir(c, aday.id);
  if (n < OGE_HATA_ESIGI) return "dur";
  delete c.hatalar.sayac[aday.id];
  sinirliEkle(c.hatalar.atlanan, aday.id);
  c.bekleyen = c.bekleyen.filter((a) => a.id !== aday.id);
  c.bekleyenDegisti = true;
  uyar(c, "takip_ogen_atlandi");
  yaz(c, "takip_ogen_atlandi", { kimlik: aday.id, gece_sayisi: n });
  return "atla";
}

/**
 * Adayın bir kaynak sorunuyla düşmesi. Kaynak o gece zaten yanıt verdiyse aday suçlanır (sayaç AYRI geceler için artar; `dur` ya da eşikte `atla`). Yanıt vermediyse genel kesinti olabilir: aday
 * `supheli` olarak not edilir ve suçlama kaynak SONRA yanıt verirse yapılır (`supheleriSucla`).
 */
function adayHatasi(c: Calisma, aday: Aday, kaynak: string, sebep: string): "dur" | "atla" | "supheli" {
  kaynakSorunu(c, sebep);
  if (!c.yanitli.has(kaynak)) {
    if (!c.supheliler.some((x) => x.aday.id === aday.id)) c.supheliler.push({ aday, kaynak });
    return "supheli";
  }
  return adayiSucla(c, aday);
}

/** Şüphelilerden, kaynağı o gece SONRADAN yanıt verenleri suçlar (kaynak sağlam, sorun adayda). */
function supheleriSucla(c: Calisma): void {
  const kalanlar: typeof c.supheliler = [];
  for (const s of c.supheliler) {
    if (c.yanitli.has(s.kaynak)) adayiSucla(c, s.aday);
    else kalanlar.push(s);
  }
  c.supheliler = kalanlar;
}

/** Eşleşen tek künyeyi baştan okuyup sıcağa yazar (kanun serisi, yeni/mevcut ayrımı, ham önce). */
async function kunyeIsle(c: Calisma, aday: Aday, grup: Grup, kunye: MevzuatKunye, yalnizMevcut = false): Promise<HedefSonucu> {
  if (c.okunan.has(kunye.kimlik)) return "bulundu"; // bu gece zaten okundu
  const hotKimlik = belgeKimligi(kunye);
  // Kanun serisi: tertibi okunamayan kanun yazılmaz (bkz. dosya başı).
  if (!kanunKimligiYazilabilir(kunye)) {
    yaz(c, "takip_kanun_serisi_belirsiz", { kimlik: kunye.kimlik, tertip: kunye.tertip });
    uyar(c, "takip_kanun_serisi_belirsiz");
    return "bulundu";
  }
  const mevcut = await sicakVarMi(c, hotKimlik);
  if (!mevcut && (yalnizMevcut || !YENI_EKLENEBILIR.includes(grup))) {
    yaz(c, "takip_yeni_belge_atlandi", { kimlik: hotKimlik });
    return "bulundu";
  }
  if (!kunye.kimlik.startsWith(BEDESTEN_KIMLIK_ONEKI)) {
    uyar(c, "takip_belge_okunamadi");
    return "yok";
  }
  if (kalan(c) < 1) return "butce";
  const metin = await cagir(c, "bedesten", "mevzuat_metni", { mevzuat_id: kunye.kimlik.slice(BEDESTEN_KIMLIK_ONEKI.length) });
  if (!metin.tamam) {
    if (ICERIK_SEBEPLERI.has(metin.sebep)) {
      uyar(c, "takip_belge_okunamadi");
      return "yok";
    }
    return adayHatasi(c, aday, "bedesten", metin.sebep);
  }
  const okunan = Belge.safeParse(metin.veri);
  if (!okunan.success) {
    uyar(c, "takip_belge_okunamadi");
    return "yok";
  }
  if (okunan.data.metin.trim() === "") {
    uyar(c, "takip_bos_metin");
    return "yok";
  }
  const belge: Belge = { ...okunan.data, kunye };
  // Ham önce (kuyruk tüketicisiyle aynı sıra): içerik adresli anahtar, eski sürümün hamı yerinde kalır.
  if (hamYazilabilir(c.ctx, "bedesten")) {
    try {
      const ham = await hamYaz(c.env, "bedesten", kunye.kimlik, belge);
      if (ham === null) uyar(c, "takip_ham_yazilmadi"); // R2 kotası dolu ya da ham yok/bozuk: değişen metin yine yazılır (eski metin arşivde kalmasın), ham kopyası eksik olur
    } catch {
      uyar(c, "takip_ham_yazma_hatasi"); // R2 hatası: sıcak yazım yine de yapılır
    }
  }
  try {
    const s = await belgeYaz(c.ab, { belge, kaynak: "bedesten", kaynak_kolu: "canli", tamlik: belgeTamligi(belge), alinma_zamani: c.simdi.toISOString(), vektorle: true });
    if (s.durum === "kota") {
      uyar(c, `takip_kota:${s.uyari ?? "bilinmiyor"}`);
      return "dur";
    }
    c.okunan.add(kunye.kimlik);
    if (s.durum === "yeni" || s.durum === "guncellendi") {
      c.guncellenen++;
      yaz(c, "takip_degisen_belge", { kimlik: s.kimlik, durum: s.durum });
    }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    uyar(c, "takip_yazma_hatasi");
    return "yok";
  }
  return "bulundu";
}

/** `mevzuat_ara` sonucundan hedefe uyan künyeleri seçer (tür, ad ya da numara). */
function adaylariSec(veri: unknown, uygun: (k: MevzuatKunye) => boolean): MevzuatKunye[] | null {
  const sonuclar = AramaSonucu.safeParse(veri);
  if (!sonuclar.success) return null;
  const secilen = new Map<string, MevzuatKunye>();
  for (const o of sonuclar.data.ogeler) if (o.tip === "mevzuat" && uygun(o)) secilen.set(o.kimlik, o);
  return [...secilen.values()];
}

/**
 * Adla bulunan künyenin hedefe GERÇEKTEN ait olup olmadığı (S-4: ad eşitliği tek başına yetmez; İZİN LİSTESİ). Kalemin KENDİSİ adla yalnız şu koşullardan biriyle yenilenir:
 *  (a) başlığın söylediği numara ("Kanun No: N") künyenin numarasıyla TAM eşit; ya da
 *  (b) künyenin RG tarihi VAR, kalem gününden en çok 1 gün farklı VE başlıkta değişiklik/ekleme/kaldırma/"Bazı" sözcüğü YOK.
 * Künyenin RG tarihi yoksa (ölçüm: KHK, CBK, yönetmelik, tebliğ) ve numara tutmuyorsa ad ile ASLA yenilenmez. Tarih var ama gün uyuşmuyorsa numara tutsa bile yenilenmez.
 * DEĞİŞTİRİLEN (eski) belge (`r: "temel"`): başlık numara söylüyorsa künye aynı numarayı taşımalı; söylemiyorsa ad eşitliği yeter ama belge yalnız ZATEN arşivdeyse yenilenir (yeni kimlik açılmaz: `kunyeIsle`).
 */
function adKunyesiDogru(hedef: AdHedefi, aday: Aday, k: MevzuatKunye): boolean {
  if (hedef.no !== undefined && k.mevzuat_no !== hedef.no) return false;
  if (hedef.r === "temel") return true; // değiştirilen belge ESKİDİR: yayın günü atıf yapan kalemle eşleşmez
  if (eskiSeriKanunuMu(k)) return false; // bugün yayımlanan kanun 1960 öncesi seriden olamaz: numarası tutan adaşıdır
  let gunUyumu: boolean | null = null; // künyede yayın günü yok/okunamıyor: bilinmiyor
  if (k.rg_tarihi !== null) {
    const fark = gunFarki(k.rg_tarihi, aday.gun);
    if (Number.isFinite(fark)) gunUyumu = Math.abs(fark) <= 1; // ±1 gün: kaynağın saat dilimsiz zamanı Türkiye gününe çevrilirken bir gün kayabilir
  }
  if (gunUyumu === false) return false; // başka günde yayımlanmış, aynı adlı başka belge
  if (hedef.no !== undefined) return true; // (a)
  return gunUyumu === true && !degisiklikSozcukluMu(hedef.ad); // (b)
}

/** Bir hedefi işler. Dönen `bulundu`/`yok` hedefi tüketir; `butce`/`dur` hedefi bırakır; `atla` adayı kuyruktan çıkarır; `genisledi` hedef listesini değiştirdi. */
async function hedefIsle(c: Calisma, aday: Aday, hedef: Hedef): Promise<HedefSonucu> {
  if (hedef.t === "metin") {
    if (rgKalan(c) < 1) return kalan(c) < 1 ? "butce" : "ertele"; // RG payı bitti: aday ertesi geceye kalır, Bedesten'e bağlı adaylar sürer
    const r = await kalemOku(c, hedef.kalem);
    if (r.durum === "dur") return adayHatasi(c, aday, "resmi_gazete", r.sebep);
    if (r.durum === "yok") {
      uyar(c, "takip_kalem_metni_yok");
      bulunamayanEkle(c, aday.id, aday.gun);
      return "yok";
    }
    const pencere = r.belge.metin.slice(0, METIN_TARAMA_AZAMI);
    const atiflar = atifSec(c, aday.id, aday.gun, kendiNumaralari(hedef.kalem.baslik, pencere), r.belge.metin, pencere); // kalemin kendi numarası atıf sayılmaz
    if (atiflar.length === 0) {
      bulunamayanEkle(c, aday.id, aday.gun); // değiştirilen belge çıkarılamadı
      return "yok";
    }
    aday.hedefler.splice(0, 1, ...atiflar.map(atifHedefi));
    c.bekleyenDegisti = true;
    return "genisledi";
  }

  const noGrubu: Grup = hedef.t === "no" ? (hedef.g ?? "kanun") : "kanun";
  // Ad hedefinin sonucu rolüne (kendisi/temel), numarasına ve (kendisi için) yayın gününe bağlıdır: aynı başlıklı farklı günlerin kalemleri aynı sonucu paylaşmaz.
  const anahtar = hedef.t === "ad" ? `ad:${hedef.r ?? "kendi"}:${hedef.no ?? ""}:${hedef.r === "temel" ? "" : aday.gun}:${baslikAnahtari(hedef.ad)}` : `no:${noGrubu}:${hedef.no}`;
  const onceki = c.hedefSonucu.get(anahtar);
  if (onceki !== undefined) return onceki ? "bulundu" : "yok"; // aynı hedef bu gece zaten çözüldü
  if (kalan(c) < 1) return "butce";

  const phrase = hedef.t === "ad" ? phraseOlustur(hedef.ad.replace(/^\s*\d+\s+sayılı\s+/iu, "")) : undefined;
  if (phrase === null) {
    uyar(c, "takip_belge_bulunamadi"); // aranacak sözcük yok: istek atılmaz
    c.hedefSonucu.set(anahtar, false);
    return "yok";
  }
  const ara = hedef.t === "ad"
    ? await cagir(c, "bedesten", "mevzuat_ara", { phrase, turler: [...aday.turler], boyut: ARAMA_BOYUTU })
    : await cagir(c, "bedesten", "mevzuat_ara", { mevzuat_no: hedef.no, turler: [...HEDEF_TUR_KODLARI[noGrubu]], boyut: ARAMA_BOYUTU });
  if (!ara.tamam) {
    if (ICERIK_SEBEPLERI.has(ara.sebep)) {
      uyar(c, "takip_belge_okunamadi");
      c.hedefSonucu.set(anahtar, false);
      return "yok";
    }
    return adayHatasi(c, aday, "bedesten", ara.sebep);
  }

  const grup: Grup = hedef.t === "ad" ? aday.grup : noGrubu;
  const eslesenler =
    hedef.t === "ad"
      ? adaylariSec(ara.veri, (k) => aday.turler.includes(k.tur) && baslikAnahtari(k.ad) === baslikAnahtari(hedef.ad))
      : adaylariSec(ara.veri, (k) => HEDEF_TUR_KODLARI[noGrubu].includes(k.tur) && k.mevzuat_no === hedef.no); // numara, ATIF TÜRÜNÜN künyesine aittir (KHK 375 ≠ Kanun 375)
  if (eslesenler === null) {
    uyar(c, "takip_belge_okunamadi");
    c.hedefSonucu.set(anahtar, false);
    return "yok";
  }
  if (eslesenler.length === 0) {
    uyar(c, "takip_belge_bulunamadi");
    c.hedefSonucu.set(anahtar, false);
    return "yok";
  }
  let secim = eslesenler;
  if (hedef.t === "ad") {
    // Adla bulunan künye hedefin KENDİSİ olmalı (aynı başlıklı onlarca belge olabilir): numara/yayın günü doğrulaması.
    secim = eslesenler.filter((k) => adKunyesiDogru(hedef, aday, k));
    if (secim.length === 0) {
      uyar(c, "takip_belge_dogrulanamadi");
      yaz(c, "takip_belge_dogrulanamadi", { kimlik: aday.id });
      c.hedefSonucu.set(anahtar, false);
      return "yok";
    }
  }
  if (hedef.t === "no" && noGrubu === "kanun") {
    secim = eslesenler.filter((k) => guncelKanunTertibiMi(k.tertip));
    if (secim.length === 0) secim = eslesenler.filter(kanunKimligiYazilabilir); // yalnız 1960 öncesi seride
    if (secim.length === 0) {
      // tertip okunamıyor: hangi seriden olduğu söylenemez
      yaz(c, "takip_kanun_serisi_belirsiz", { kimlik: eslesenler[0]!.kimlik, tertip: eslesenler[0]!.tertip });
      uyar(c, "takip_kanun_serisi_belirsiz");
      c.hedefSonucu.set(anahtar, true);
      return "bulundu";
    }
  }
  if (secim.length > 1) {
    uyar(c, "takip_belge_belirsiz"); // hangisinin doğru olduğu bilinemez: yazılmaz
    c.hedefSonucu.set(anahtar, true);
    return "bulundu";
  }
  const r = await kunyeIsle(c, aday, grup, secim[0]!, hedef.t === "ad" && hedef.r === "temel" && hedef.no === undefined); // numarasız ad eşitliğiyle bulunan eski belge: yalnız arşivdeyse yenilenir
  if (r === "bulundu") c.hedefSonucu.set(anahtar, true);
  if (r === "yok") c.hedefSonucu.set(anahtar, false);
  return r;
}

/** Bir adayı sürdürür. `bitti`: aday sonuçlandı (listeden çıktı ya da yeniden denemeye ayrıldı); `butce`: bütçe bitti; `dur`: aşama durmalı; `atla`: aday atlandı; `supheli`: kaynak henüz yanıt vermedi, aday not edildi. */
async function adayiIsle(c: Calisma, aday: Aday): Promise<"bitti" | "butce" | "dur" | "atla" | "supheli" | "ertele"> {
  while (aday.hedefler.length > 0) {
    if (kalan(c) < 1) return "butce";
    const hedef = aday.hedefler[0]!;
    const r = await hedefIsle(c, aday, hedef);
    if (r === "butce" || r === "dur" || r === "atla" || r === "supheli" || r === "ertele") return r;
    if (r === "genisledi") continue;
    aday.hedefler.shift();
    if (r === "bulundu") aday.bulundu = true;
    else aday.tekrar.push(hedef);
    c.bekleyenDegisti = true;
  }
  // tüm hedefler sonuçlandı
  if (aday.bulundu) {
    c.bekleyen = c.bekleyen.filter((a) => a.id !== aday.id);
    delete c.hatalar.sayac[aday.id];
    c.bekleyenDegisti = true;
    c.hatalarDegisti = true;
    return "bitti";
  }
  aday.bul++;
  if (aday.bul >= BULUNAMADI_DENEME_AZAMI || aday.tekrar.length === 0) {
    c.bekleyen = c.bekleyen.filter((a) => a.id !== aday.id);
    bulunamayanEkle(c, aday.id, aday.gun);
  } else {
    aday.hedefler = aday.tekrar.filter((h) => h.t !== "metin");
    aday.tekrar = [];
  }
  c.bekleyenDegisti = true;
  return "bitti";
}

/** Aday önceliği (küçük = önce): taze (`bul` 0) yeniden denenenden, hiç hata almamış hata almışından, eski gün yeni günden, öncelikli grup sonrakinden önce. */
const oncelikSirasi = (c: Calisma) => (a: Aday, b: Aday): number =>
  a.bul - b.bul || (c.hatalar.sayac[a.id]?.n ?? 0) - (c.hatalar.sayac[b.id]?.n ?? 0) || (a.gun < b.gun ? -1 : a.gun > b.gun ? 1 : grupSirasi(a.grup) - grupSirasi(b.grup));

/** Adayı kuyruğun sonuna atar: sorunlu aday başkalarını sonsuza dek engellemez. */
function sonaAt(c: Calisma, aday: Aday): void {
  c.bekleyen = [...c.bekleyen.filter((a) => a.id !== aday.id), aday];
  c.bekleyenDegisti = true;
}

async function hazirDongusu(c: Calisma): Promise<void> {
  const sira = c.bekleyen.filter((a) => a.durum === "hazir").sort(oncelikSirasi(c));
  const gunSayaci = new Map<string, number>();
  for (const aday of sira) {
    if (kalan(c) < 1) return;
    const n = gunSayaci.get(aday.gun) ?? 0;
    if (n >= GUN_ARAMA_AZAMI) continue;
    gunSayaci.set(aday.gun, n + 1);
    const r = await adayiIsle(c, aday);
    if (r === "butce") return;
    if (r === "dur") {
      sonaAt(c, aday);
      return;
    }
    if (r === "supheli") {
      sonaAt(c, aday);
      if (c.supheliler.length >= SUPHELI_AZAMI) return; // kaynak hiç yanıt vermiyor: genel kesinti varsayılır, kimse suçlanmaz
      continue; // tek şüpheli: sıradaki aday kaynağın sağlam olup olmadığını gösterir
    }
  }
}

/** Hazır adayları (öncelik sırasıyla) bütçe elverdikçe işler. Şüpheliler, aşama biterken kaynak yanıt vermişse suçlanır. */
async function hazirAdaylariIsle(c: Calisma): Promise<void> {
  await hazirDongusu(c);
  supheleriSucla(c);
}

/** Aşama B: tür kapısı (yetişilmişse) + hazır adaylar. */
async function bedestenAsamasi(c: Calisma): Promise<void> {
  if (c.yetisildi) {
    const kapaliAday = c.bekleyen.some((a) => a.durum === "bekliyor");
    if (kapaliAday || c.baz === null) {
      const t = await turleriAl(c);
      if (t === "dur") return; // kaynak sorunu: bu gece Bedesten'e dokunulmaz (kapı değerlendirilemedi: kapalı adaylar da yaşlanmaz)
      if (t === "hazir" && c.tur.durum === "hazir") {
        const { simdiki, degisen } = c.tur;
        kapiyiAc(c, simdiki, degisen);
        if (c.baz !== null) suresiDolanlariAt(c); // yalnız kapı GERÇEKTEN değerlendirildiyse (baz var, tür listesi okundu) süresi dolan kapalı aday düşer
        await bekleyenYaz(c); // önce adaylar, sonra baz: arada çökme yalnız fazladan arama getirir
        await durumYaz(c, TAKIP_TURLER_ADI, { turler: simdiki });
        c.baz = simdiki;
      }
    }
  }
  await hazirAdaylariIsle(c);
}

// --- giriş ---------------------------------------------------------------------------------------------------------

/** Takibin ihtiyaç duyduğu kaynaklar: ikisi de `aktif` olmalı (biri kapalıyken gün tüketilirse değişiklikler sonradan yakalanamaz). */
const GEREKLI_KAYNAKLAR = ["resmi_gazete", "bedesten"] as const;

/**
 * Günlük değişiklik takibi (dosya başına bakın). `ab` ve `simdi` test dikişleridir (varsayılan: üretim bağlamı ve onun saati). Hiçbir koşulda istisna fırlatmaz.
 */
export async function gunlukTakip(env: Env, ab?: ArsivBaglami, simdi?: Date, dikis: TakipDikisi = {}): Promise<TakipSonucu> {
  let c: Calisma | null = null;
  try {
    const baglam = ab ?? arsivBaglami(env);
    const manifestler: FederasyonManifestleri = dikis.manifestler ?? paketliManifestler;
    const kapali = GEREKLI_KAYNAKLAR.filter((k) => !(Object.hasOwn(manifestler.kaynaklar, k) && manifestler.kaynaklar[k]!.durum === "aktif"));
    const ctx: FederasyonBaglami = { env, manifestler, ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }) };
    const an = simdi ?? baglam.saat();
    const bugun = istanbulGunu(an);
    c = {
      env,
      ab: baglam,
      ctx,
      simdi: an,
      bitis: baglam.saat().getTime() + TAKIP_SURE_AZAMI_MS,
      bugun,
      dun: gunEkle(bugun, -1),
      sinirlar: {
        gunKalem: dikis.sinirlar?.gunKalem ?? GUN_KALEM_AZAMI,
        calismaKalem: dikis.sinirlar?.calismaKalem ?? CALISMA_KALEM_YUMUSAK_AZAMI,
        bekleyen: dikis.sinirlar?.bekleyen ?? TAKIP_BEKLEYEN_AZAMI,
      },
      istek: 0,
      rgIstek: 0,
      rgDurdu: false,
      guncellenen: 0,
      uyarilar: new Map(),
      durumYazimi: 0,
      rgYazilan: 0,
      baz: null,
      tur: { durum: "alinmadi" },
      yanitli: new Set(),
      supheliler: [],
      bekleyen: [],
      bekleyenDegisti: false,
      hatalar: bosHatalar(),
      hatalarDegisti: false,
      takipteki: new Set(),
      okunan: new Set(),
      hedefSonucu: new Map(),
      kalemOkunan: new Set(),
      sonGunOgeleri: null,
      gunIlk: null,
      gunSon: null,
      yetisildi: false,
    };
    if (kapali.length > 0) {
      yaz(c, "takip_kaynak_kapali", { kaynaklar: kapali.join(",") });
      return { istek: 0, guncellenen: 0, uyarilar: ["takip_kaynak_kapali"] };
    }
    await calistir(c);
  } catch {
    if (c === null) return { istek: 0, guncellenen: 0, uyarilar: ["takip_beklenmeyen_hata"] };
    uyar(c, "takip_beklenmeyen_hata"); // hata iletisi yazılmaz (belge metni ya da sorgu taşıyabilir)
    yaz(c, "takip_hata");
  }
  if (c === null) return { istek: 0, guncellenen: 0, uyarilar: ["takip_beklenmeyen_hata"] };
  await ozetiYaz(c);
  return { istek: c.istek, guncellenen: c.guncellenen, uyarilar: [...c.uyarilar.keys()] };
}

/** Son çalıştırmanın özetini saklar (`takip:son_ozet`), D1 yazma sayacını günceller ve günlüğe uyarı ADLARINI yazar. Hiçbir koşulda fırlatmaz. */
async function ozetiYaz(c: Calisma): Promise<void> {
  const uyarilar = Object.fromEntries(c.uyarilar);
  const adlar = [...c.uyarilar].map(([ad, n]) => `${ad}=${n}`).join(",");
  try {
    await durumYaz(c, TAKIP_SON_OZET_ADI, {
      zaman: c.simdi.toISOString(),
      gun_ilk: c.gunIlk,
      gun_son: c.gunSon,
      istek: c.istek,
      guncellenen: c.guncellenen,
      bekleyen: c.bekleyen.length,
      uyarilar,
    });
  } catch {
    yaz(c, "takip_ozet_yazilamadi");
  }
  try {
    if (c.durumYazimi > 0) await kotaEkle(c.ab.env.ARSIV_SICAK, "d1_yazilan_satir", c.durumYazimi * 2, c.simdi); // en çok 2 satır/yazım (tablo + birincil anahtar dizini)
  } catch {
    yaz(c, "takip_kota_sayaci_hatasi");
  }
  yaz(c, "takip_ozet", { istek: c.istek, guncellenen: c.guncellenen, uyari: c.uyarilar.size, uyarilar: adlar, bekleyen: c.bekleyen.length, gun_ilk: c.gunIlk, gun_son: c.gunSon });
}

async function calistir(c: Calisma): Promise<void> {
  const sonGunKaydi = await durumOku(c, TAKIP_SON_GUN_ADI);
  let sonGun: string | null = null;
  if (sonGunKaydi !== undefined) {
    const gun = sonGunKaydi !== null && typeof sonGunKaydi === "object" ? (sonGunKaydi as { gun?: unknown }).gun : undefined;
    if (gunGecerli(gun)) sonGun = gun;
    else uyar(c, "takip_durum_bozuk");
  }
  const turKaydi = await durumOku(c, TAKIP_TURLER_ADI);
  if (turKaydi !== undefined) {
    c.baz = turDurumuCoz(turKaydi);
    if (c.baz === null) uyar(c, "takip_durum_bozuk");
  }
  const bekleyenKaydi = await durumOku(c, TAKIP_BEKLEYEN_ADI);
  if (bekleyenKaydi !== undefined) {
    const liste = bekleyenKaydi !== null && typeof bekleyenKaydi === "object" ? (bekleyenKaydi as { liste?: unknown }).liste : undefined;
    if (Array.isArray(liste)) {
      c.bekleyen = liste.map(adayCoz).filter((a): a is Aday => a !== null);
      if (c.bekleyen.length !== liste.length) uyar(c, "takip_durum_bozuk");
    } else {
      uyar(c, "takip_durum_bozuk");
    }
  }
  const hataKaydi = await durumOku(c, TAKIP_HATALAR_ADI);
  if (hataKaydi !== undefined) {
    const hatalar = hatalarCoz(hataKaydi);
    if (hatalar === null) uyar(c, "takip_durum_bozuk");
    else c.hatalar = hatalar;
  }

  try {
    c.takipteki = new Set((await c.env.KUNYE_KV.list({ prefix: TAKIP_KAYDI_ONEKI })).keys.map((k) => k.name.slice(TAKIP_KAYDI_ONEKI.length).split("/", 1)[0]!));
  } catch {
    uyar(c, "takip_listesi_okunamadi"); // takiptekiler öne alınamaz; gece sürer
  }

  // Aşama A: RG fihristi (bütçenin önceliği)
  let ilk = true;
  for (let gun = sonGun === null ? TAKIP_BASLANGIC_GUNU : gunEkle(sonGun, 1); gun <= c.dun; gun = gunEkle(gun, 1)) {
    if (rgKalan(c) < 1) break;
    if (!ilk && c.rgYazilan >= c.sinirlar.calismaKalem) break; // alt istek sınırı: yeni gün başlatılmaz
    if (!(await gunuOku(c, gun))) break;
    await bekleyenYaz(c); // adaylar (ve kesilen/atlanan gün kayıtları) günden ÖNCE kalıcı olur
    await hatalarYaz(c);
    await durumYaz(c, TAKIP_SON_GUN_ADI, { gun });
    ilk = false;
    sonGun = gun;
    c.gunIlk ??= gun;
    c.gunSon = gun;
  }
  c.yetisildi = sonGun !== null && sonGun >= c.dun;

  // Aşama B: Bedesten (kalan bütçe); Aşama C: kalem metni (artan bütçe)
  await bedestenAsamasi(c);
  await kalemMetinleri(c);
  if (sureBitti(c)) uyar(c, "takip_sure_bitti");
  await bekleyenYaz(c);
  await hatalarYaz(c);
}
