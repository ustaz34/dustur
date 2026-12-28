// Arşivin `karar_ara` / `karar_getir` kolu (Görev 12a; spec §5.4, §5.6, A4/A5).
//
// Bu modül federasyonun (`federasyon.ts`) arşivle konuştuğu TEK yerdir: kapı yalnız `arsivKararAra` ve `arsivdenKararGetir`i çağırır, zarfa girecek künyeleri/belgeyi bunlardan alır. Hiçbiri
// canlı kaynağa gitmez ve hiçbiri canlı kolu BOZMAZ: `arsivKararAra` asla fırlatmaz (hata `arsiv_kolu_hata/…` uyarısı + `basarisiz` olur), `arsivdenKararGetir` hatayı değer olarak döner.
// İkisi de KENDİ süre bütçesiyle çalışır (`KARAR_ARA_BUTCESI_MS`, `ARSIV_GETIR_BUTCESI_MS`): takılan bir D1/R2 adımı canlı kolu geciktiremez (bütçe aşımı `zaman_asimi`; iş iptal edilemez, sonucu atılır).
//
// ZARF ALANLARI. Arşivden gelen künyelere `kaynak_kolu` (sunum: `arsiv_sicak` | `arsiv_soguk`), `alinma_zamani`, `arsiv_skoru` ve `tamlik` yazılır (`Kunye` isteğe bağlı alanları). SQL `belge.kaynak_kolu`
// sütunu belgenin ARŞİVE GİRİŞ kaynağıdır (`canli`: canlıdan okunup arşive alınmış); zarfta arşivden sunulan her belge `arsiv_sicak` olur (`sunumKolu`). `canli` zarfta yalnız canlı kaynaktan gelene yazılır.
//
// karar_ara. Arşiv kolu canlıyla EŞZAMANLI çalışır; yalnız numarası tam yazılmış kararda kapı önce bunu kısaca bekler (`federasyon.ts` `arsivTekBasinaYeter`) (kendi 5 sn bütçesi: `ARSIV_BUTCESI_MS`), yalnız 1. sayfada. `bedesten_turler` ya da `mahkeme_turu` verilmişse arşiv sorgulanmaz (sabit not; uyarı değil:
// kullanıcının açık seçimi; arşivde bu alanlara göre süzülecek künye alanı yoktur). Diğer süzgeçler SONUÇ KÜNYESİNDEN uygulanır (`kunyeSuzgeci`): `mahkeme_duzeyi` (`TUR_DUZEYLERI`), `alan` (daire/mahkeme adından ve
// `TUR_ALANLARI`ndan çıkarılır; `alan` verilmezse alan süzgeci yoktur), `daire` (`arsivDaireAnahtari`: Danıştay biriminin iki etiketi bir sayılır), `esas_no`/`karar_no`, `tarih_bas`/`tarih_bit`. Sessiz süzgeçsiz sonuç YOKTUR: süzgeci karşılayıp karşılamadığı
// bilinemeyen künye (alanı belirlenemeyen, tarihsiz…) ELENİR ve sabit notla sayılır; süzgeçler en iyi ≤20 arşiv adayına uygulandığından bir şey elendiyse sınırlılık notu düşer. Soğuk kol yalnız dizin
// kullanabilen künye filtreleriyle çalışır (tam tarama ASLA); dairesi yazılmamış numara bütün dairelerde aranır ve `DAIRESIZ_NOTU` bunu söyler. Canlı ve arşiv aynı belgeyi dönerse birleştirme canlıyı tutar (`zarf.ts` `arsivleBirlestir`).
//
// MAHKEME DÜZEYİ (S11). Düzey, adaylar seçilmeden ÖNCE de süzülür: sıcakta belge kimliğinin önekiyle (`duzeyMahkemeleri`), dairesiz soğuk aramada korpus kaynağıyla (`duzeyKaynaklari`). Yalnız sonuçtan süzülseydi sayıca üstün
// mahkemenin kararları aday yerlerini doldurur, istenen düzeyin kararı hiç görünmezdi. `kunyeSuzgeci` son denetimdir: öneki mahkemesini söylemeyen sıcak karar (dairesi ya da numarası yazılmamış) ve daireli soğuk arama
// yalnız onda süzülür. Dört düzey birlikte istenirse ön süzgeç yoktur.
//
// YALNIZ ANLAMLA GELEN KARAR (S11 düzeltme 1). Anlam kolu, aranan terimlerin hiçbirini taşımayan kararı da getirir ve konusu ilgisiz olabilir. Kol bunları ayrıca verir (`ArsivKolu.yalnizAnlam`); yanıtta kalıp kalmadıkları
// birleştirmede belli olduğundan notu ve `eslesme_belirsiz` uyarısını `zarf.ts` `anlamBildirimi` yazar. En yakın `ANLAM_YALNIZ_AZAMI`si gösterilir: künye süzgecinden sonra sayılır, gösterilmeyen karar sayfada yer tutmaz.
//
// SOĞUK KOL VE `metin` (S10). Soğuk katmanda metin aranamaz: metin R2 paketlerinde, dizin yalnız künyededir. `metin` verildiyse soğuk kol ancak `esas_no` ya da `karar_no` da varsa çalışır; yalnız daire ve/veya tarihle soğuk
// D1'e HİÇ gidilmez (aranan ifadeyle ilgisi olmayan kararlar sonuç diye gelirdi). Bu kalıcı bir sınırdır: uyarı düşmez, yüksek yargı aranıyorsa `METIN_SICAKTA_NOTU` söyler. Numarayla bulunan soğuk karar yanıtta kalırsa `filtre_yok_sayildi`
// uyarısı ve `METIN_ARANMADI_NOTU` düşer; aynı kararın canlı ya da sıcak kopyası kaldıysa düşmez (metin onda arandı). Hangisinin kaldığı ancak birleştirmede belli olur: koşulu `zarf.ts` uygular (`ArsivKolu.kosullu`).
//
// KESİLEN LİSTE. Süzgeçler `ADAY_SAYISI` adaya uygulanır, kol en çok `boyut` karar verir. Uyan karar bundan çoksa `BOYUT_KESILDI_UYARISI` ve kaçından kaçının gösterildiği yazılır; sayının kesin olmadığı hâlde (dizin de kesilmişse
// ya da adaylar veya onların seçildiği parça havuzu dolmuşsa) «en az» denir. İki kolun birlikte çalıştığı KONU aramasında yazılmaz: orada listeyi canlı kol taşır, arşiv yakınlık sırasıyla birkaç karar ekler ve hemen her konuda daha çoğu vardır; uyarı bütün konu
// aramalarını kusurlu gösterirdi. Orada `arsivToplamNotu` toplamın neyi saymadığını söyler (`ArsivKolu.kesildi`). `karsi_tez_tara` sınırını kendisi verir ve kendisi anlatır.
//
// karar_getir. Sıra: SICAK → SOĞUK → (kapı) CANLI. Sıcakta `tamlik: "kismi"` kayıt tam karar olarak sunulmaz (soğukta tam kopya varsa o sunulur, yoksa canlıya düşülür). Soğuk okuma tek aralık okumasıdır; metin SHA-256'sı
// künyeyle doğrulanır (`sogukKarariGetir`): uyuşmazlık bir ARŞİV bozulmasıdır ve `kaynak_erisilemedi(arsiv)` olarak yüzeye çıkar, kaynak sağlığına/kanaryaya KATILMAZ. Soğuktan okunan karar arka planda sıcağa
// alınır (`sogukSicagaAl`; D1 yazma kotası ve `sicak_tavan` `belgeYaz`ın kendi denetimidir; tavan etkinse yazma denenmez ve yanıta `sicak_tavan` uyarısı düşer).
//
// BELGE NUMARASI. `bedesten:<no>`, `yargitay:<no>` ve `danistay:<no>` numarası arşivdeki `corpus_id`nin numarasıdır (28 Aralık 2026, canlıda açılmış 10 eski kararın 10'u): soğuk künye birincil anahtarla, tek satır
// okunarak bulunur. Künye önbelleği boşsa sıcaktan ÖNCE bakılır: sıcakta yalnız adresiyle duran kararın adresi oradan öğrenilir. Önbellekte künye varsa sıcaktan sonra bakılır; esas, karar numarası ya da tarihi önbellektekiyle
// çelişen soğuk kayıt sunulmaz (`kunyelerCelisirMi`; bir yanda eksik ya da okunamayan alan çelişki değildir). Aynı numarayı iki mahkemenin kararı taşıyorsa hiçbiri seçilmez. Uykudaki soğuk D1 ilk soruyu saniyelerce
// yanıtlamayabilir: sıcaktan önce en çok `SOGUK_KUNYE_BEKLEME_MS` beklenir (`korpus:` kimliğinde de), gecikirse sıcağa künyesi bilinmeyen kimlik gibi bakılır; geç gelen künye yalnız sıcakta kopya yoksa kullanılır.
// `korpus:` kimliği soğukta tek kararı kesin gösterir: verilen adresteki sıcak kayıt bu kimliği taşımıyorsa başka kararın olabilir, künye beklenir; okunamazsa o kayıt sunulmaz.
//
// KİMLİK VE ADRES BİRLİKTE (son inceleme 6, S7–S9). `kimlik` önceliklidir, canlı zincirdeki gibi.
//  - Künyesi biliniyorsa (önbellek; `korpus:` kimliğinde ve belge numarasında soğuk künye) adres künyeden gelir ve verilen `tr_uri` ne sıcakta ne soğukta kullanılır (künyedeki adresten farklıysa `ADRES_KULLANILMADI_NOTU` düşer).
//  - Künyesi bilinmiyorsa ama sıcakta KENDİ satırı, yani anahtarı bu kimlik olan bir satır varsa (adresi üretilemeyen karar böyle saklanır) adres o satırın künyesinden gelir ve aynı kural işler. Verilen adresteki kayıt da bu
//    kimliği taşıyorsa ikisi aynı kararın eski ve yeni satırıdır: adresteki sunulur.
//  - İkisi de yoksa kopya verilen adresle bulunur ve sunulur; istenen karar olup olmadığını adresteki sıcak kaydın kimlikleri söyler (`kimlikEslesmesi`), metin soğuktan da gelse. İstenen kimlik kayıttaysa not düşmez. Aynı ad
//    uzayından başka bir kimlik varsa `KIMLIK_FARKLI_NOTU` ve `eslesme_belirsiz` uyarısı birlikte düşer. Karşılaştırılacak kimlik yoksa (`bedesten:` isteği, yalnız `korpus:` kopyası) nötr `KIMLIK_DENETLENEMEDI_NOTU` düşer,
//    uyarı düşmez: aynı kararın kimliği kaynaktan kaynağa zaten değişir.
//  - Bilinen iki sınır. (1) Satırı adresiyle saklanan karar kimlikten bulunamaz (dizin yok): künyesi ne önbellekte ne soğuk dizindeyse verilen adresteki kopya sunulur. (2) Kimliğin kendi satırı sunulamıyorsa (kısmi ya da imleç ona ait
//    değil) verilen adresteki kopya, sıcakta tam dursa da, kullanılmaz: satırın künyesinde adres varsa soğuğa onunla bakılır, yoksa canlıya gidilir.
//
// AYM ADRESİ (son inceleme 5, §5; son inceleme 6). `tr://aym/<tip>/<no>` yalnız esas/başvuru numarasını taşır: aynı numarayla ikinci bir karar yayımlanırsa (örn. tedbir kararı) ikisi sıcakta TEK kayda düşer. Kimlikle
// istenen kararın kayıttakinden başka olduğu biliniyorsa ya da aynı olduğu hiçbir alanla denetlenemiyorsa kopya sunulmaz (`aymKopyaEngeli`): `korpus:` kimliğinde kararın kendi soğuk kaydı okunur, `aym:` kimliğinde neden
// nota yazılıp canlıya düşülür. Yalnız adresle gelen istek iki kararı ayıramaz: kayıttaki sunulur (künyesi hangi karar olduğunu söyler).
//
// DEVAM İMLECİ (düzeltme turu 1, I1). `devam_imleci` bir ofset ve metnin ÖZETİNİ (`ham_sha256`) taşır; ofset sunulan `metin` üzerindedir. Aynı belge hangi koldan gelirse gelsin imleç tutarlı kalsın diye: (a) arşivden
// sunulan her metin SICAK biçimdedir (`arsivMetni`: maskeli parçaların birleşimi) ve `ham_sha256` o metnin özetidir (soğuk ve sıcak okuma birebir aynı `metin`/özeti verir); (b) kapı imlecin özetini
// (`imlecSha`) verirse arşiv YALNIZ özeti eşleşen kopyayı sunar, eşleşmezse (imleç canlı kopyadan ya da başka kopyadan üretilmiştir) `yok` döner ve zincir canlıya düşer: imleç hiçbir zaman sessizce başka
// metne uygulanmaz. İmleçle okumada soğuktan sıcağa alma denenmez (ilk okumada alınmıştır).
// BİLİNEN MALİYET (yeniden inceleme M-R5, bilinçli kapatılmadı): imleç başka bir kopyadan üretilmişse sıcak katmanın parçaları okunup özetlenir ve soğuk künye de sorgulanır, sonra canlıya düşülür. Sıcak satırda SUNULAN metnin
// özeti saklanmadığından (satırdaki `ham_sha256` kaynak kopyanın özetidir) kesin bir kısa yol yoktur; kısayol sezgileri (`ham_sha256` eşitliği) düz metin kaynaklarda geçerli bir kopyayı reddederdi. Etki: yalnız uyuşmayan imleçle devam
// eden sayfalarda ek D1/R2 okuması (CPU ihmal edilebilir). Çözüm yolu: `belge`ye sunum özeti sütunu (göç + belgeYaz değişikliği) — ayrı iş.
//
// GÜNLÜK. Yalnız sabit olay adları, sayılar ve `corpus_id`/belge kimliği. Sorgu metni, künye alanı, belge metni ve hata iletisi ASLA yazılmaz.

import { numaraAyir } from "../atif-ayikla";
import { arsivDaireAnahtari, daireNormal } from "../daire-normal";
import { gorunmezsiz } from "../gorunmez";
import { ALANLAR, VARSAYILAN_ALANLAR, VARSAYILAN_DUZEYLER } from "../karar-sabitleri";
import { AdaptorHatasi } from "../kaynak/hata";
import { sha256Hex } from "../ozet";
import { Belge, Sonuc, istanbulZamani, type Kunye, type KaynakKolu, type Sebep, type Tamlik } from "../tipler";
import { ayristir } from "../tr-uri";
import { arsivleBirlestir, type ArsivKolu } from "../zarf";
import { ADAY_SAYISI, ANLAM_YALNIZ_AZAMI, arsivAra, ARSIV_KOLU_UYARI_ONEKLERI, sogukAzami } from "./ara";
import type { ArsivBaglami } from "./baglam";
import { KOL_UYARILARI } from "./kol-uyarilari";
import { OKUMA_KOTASI_UYARISI, OkumaKotasiDolu } from "./okuma-kotasi";
import { adUzayi, arsivMetni, AYM_ADRES_ONEKI, belgeKimligi, belgeYaz, gunluk, sicakBelgeGetir, sicakTavanDurumu, type SicakBelge } from "./sicak-depo";
import { esasNormal, KAYNAK_TURU, KORPUS_BELGE_KIMLIGI_KALIBI, KORPUS_KAYNAKLARI, korpusKunyesi, numaraNormal, sogukKarariGetir, sogukKunyeAra, sogukKunyeGetir, sogukSorguDestekleniyorMu, type KorpusKaynagi } from "./soguk";
import { ARSIV_BUTCESI_MS, HF_COMMIT, HF_DEPO, type SogukKunye } from "./tipler";

// --- sabitler ---------------------------------------------------------------------------------------------------------------

/** `arsivKararAra`nın `arsivAra`dan ayrı üretebileceği uyarılar (künye çözümü, bütçe; kapalı küme). Üç kolun ortak kümesidir (`kol-uyarilari.ts`). `ara.ts` `ARSIV_KOLU_UYARILARI` listesine EK değildir: aynı önek altında ayrı sabitler. */
export const KARAR_KOLU_UYARILARI = KOL_UYARILARI;
/** Aramaya uyan arşiv kararlarının hepsi gösterilmedi (dosya başı, KESİLEN LİSTE). */
export const BOYUT_KESILDI_UYARISI = `${ARSIV_KOLU_UYARI_ONEKLERI[2]}boyut`;
/** Künye dizini bu süzgeçle aranamadı. */
export const SOGUK_SUZGEC_UYARISI = `${ARSIV_KOLU_UYARI_ONEKLERI[1]}soguk_desteklenmiyor`;
const SOGUK_KESILDI_UYARISI = `${ARSIV_KOLU_UYARI_ONEKLERI[2]}soguk`;

/** Arşiv kolunun `karar_ara` sonuç tavanı (zarf sayfa boyutuyla birlikte). `arsivAra`nın iki kümesi birlikte bunu aşabilir, fazlası kesilir. */
export const KARAR_KOLU_SONUC_AZAMI = 20;
const VARSAYILAN_BOYUT = 10;

/** `karar_ara` arşiv kolunun TOPLAM süresi: `arsivAra`nın 5 sn'si + künye çözümü/süzgeç payı. Aşılırsa kol `arsiv_kolu_hata/zaman_asimi` ile düşer, canlı kol beklemez. */
export const KARAR_ARA_BUTCESI_MS = ARSIV_BUTCESI_MS + 2_000;
/** `karar_getir` arşiv adımının (sıcak + soğuk, R2 okuması, özet) toplam süresi: aşılırsa `hata/zaman_asimi` (çağıran canlıya düşer). */
export const ARSIV_GETIR_BUTCESI_MS = 10_000;
/** İstenen kararın soğuk künyesi sıcaktan önce en çok bu kadar beklenir (dosya başı, BELGE NUMARASI). */
const SOGUK_KUNYE_BEKLEME_MS = 1_000;
/** Toplu çağrının bitişine az kala arama bu kadar erken kesilir: bulunanın künyesi bu sürede okunur. */
const KUNYE_PAYI_MS = 500;

export const SAYFA_NOTU = "arşiv kolu yalnız 1. sayfada sorgulanır; 1. sayfada arşivden eklenen karar canlının sonraki sayfalarında yeniden görünebilir";
export const FILTRE_NOTU = "arşiv kolu atlandı: bedesten_turler ve mahkeme_turu filtreleri arşivde desteklenmez";
export const suzgecSiniriNotu = (azami: number = ADAY_SAYISI): string => `arşiv kolu süzgeçleri (daire, numara, tarih, alan, kimi kararda mahkeme düzeyi) yalnız arşivin sözcükle ve anlamca en iyi eşleşen en çok ${azami}'${azami === 40 || azami % 10 === 9 ? "ar" : "şer"} adayına uygulanır: süzgeçleri karşılayan başka arşiv kararları listede olmayabilir`;
export const SUZGEC_SINIRI_NOTU = suzgecSiniriNotu();
/** Ayırt edici `arsiv_skoru`dur: metniyle bulunan karar skor taşır. */
export const METIN_ARANMADI_NOTU =
  "arşivden numarayla bulunan kararlarda (arsiv_skoru yok) metin aranmadı: aranan ifade geçmeyebilir, karar_getir ile denetleyin";
/** Soğuk katmanda söz aranamaz (dosya başı, SOĞUK KOL VE `metin`). AYM kararlarının hepsi sıcaktadır: onlar için yazılmaz. */
export const METIN_SICAKTA_NOTU = "Yargıtay ve Danıştay arşivinde söz yalnız daha önce açılmış kararlarda arandı; öbürleri yalnız esas ya da karar numarasıyla bulunur";
/** Soğuk dizin dairesi yazılmamış numarayla arandı: gelen kararlar ayrı dairelerin olabilir. */
export const DAIRESIZ_NOTU = "arşiv: daire yazılmadı, bütün dairelerde arandı";
/** Arşiv kolu gerçekten aradı mı (okuma hakkı, süzgeç ya da sayfa engellemedi mi)? Aranmayan arşivin son günü yazılmaz: arandı sanılırdı. */
export const arsivArandiMi = (uyarilar: readonly string[], notlar: readonly string[]): boolean =>
  !uyarilar.some((u) => u === OKUMA_KOTASI_UYARISI || u === SOGUK_SUZGEC_UYARISI) && !notlar.some((n) => n === SAYFA_NOTU || n === FILTRE_NOTU);
/** Arşivin okuma hakkı dolduğundan aramanın bir bölümü ya da hepsi yapılmadı (`OKUMA_KOTASI_UYARISI`). */
const kotaNotuYaz = (ab: ArsivBaglami): string => `arşive tam bakılamadı (${ab.okumaPayi === undefined ? "aylık" : "bu toplu çağrının"} okuma hakkı doldu): karar arşivde olabilir`;
/** `gosterilen` ≤ `uyan`; `enAz`: uyan kararların sayısı bilinmiyor, en az bu kadardır. */
function kesmeNotu(gosterilen: number, uyan: number, enAz: boolean, boyut: number): string {
  const daralt = "daire, numara ya da tarihle daraltın";
  if (gosterilen === uyan) return `arşivden ${gosterilen} karar gösterildi, aramaya uyan başka kararlar olabilir: ${daralt}`;
  return `arşivde aramaya uyan ${enAz ? "en az " : ""}${uyan} karardan ${gosterilen} tanesi gösterildi: ${boyut < KARAR_KOLU_SONUC_AZAMI ? `boyut: ${KARAR_KOLU_SONUC_AZAMI} yazın ya da ` : ""}${daralt}`;
}
export const IMLEC_NOTU = "devam_imleci arşivdeki kopyaya ait değil (imleç başka bir kaynak kopyasının metninden üretilmiş): arşiv kopyası sunulmadı";
/** N-2: arama YAPILMADI; "arşivde yok" denmez. */
export const OKUMA_KOTASI_NOTU = "soğuk arşivin künye dizini aranmadı (aylık D1 okuma kotası dolu): karar arşivde olabilir, canlı kaynağa gidildi";
/** Aynı atlama, dolan aylık kota değil toplu çağrının kendi payıysa (`ArsivBaglami.okumaPayi`): sonraki çağrıda yeniden aranır. */
export const OKUMA_PAYI_NOTU = "soğuk arşivin künye dizini aranmadı (bu toplu çağrının arşiv okuma payı doldu): karar arşivde olabilir, canlı kaynağa gidildi";
export const KISMI_SOGUK_NOTU = "arşivdeki sıcak kayıt kısmi (tam karar değil): tam metin soğuk kayıttan alındı";
// «Sunulmadı» diyen üç not canlıdan söz etmez: aynı dala `korpus:` kimliği de düşer ve onun canlı karşılığı yoktur.
export const KISMI_CANLI_NOTU = "arşivdeki kayıt kısmi (tam karar değil): arşiv kopyası sunulmadı";
export const BASKA_KARAR_NOTU = "arşivdeki kopya aynı esas/başvuru numaralı başka bir AYM kararı (karar numarası, tarihi ya da kimliği farklı): arşiv kopyası sunulmadı";
export const KARAR_DOGRULANAMADI_NOTU =
  "arşivde aynı esas/başvuru numaralı bir AYM kararı var, ama istenen kararla aynı karar olduğu doğrulanamadı (istenen kararın tarihi ve karar numarası bilinmiyor): arşiv kopyası sunulmadı; kopyayı görmek için yalnız tr_uri verin";
export const KUNYE_UYUSMADI_NOTU = "arşivde bulunan kayıt istenen kararla uyuşmuyor (esas numarası, karar numarası ya da tarihi farklı): arşiv kopyası sunulmadı";
export const BELGE_NO_BELIRSIZ_NOTU = "arşivde bu belge numarasıyla hem Yargıtay hem Danıştay kararı var: hangisinin istendiği bilinmediğinden arşiv kopyası sunulmadı";
export const ADRES_KULLANILMADI_NOTU = "verilen tr_uri istenen kimliğin künyesindeki adres değil: kimlik esas alındı, tr_uri kullanılmadı";
export const KIMLIK_FARKLI_NOTU = "arşiv kopyası verilen tr_uri ile bulundu, ama kimliği istenen kimlikten farklı; aynı karar olduğu doğrulanamadı: künyesini denetleyin";
/** Nötrdür: uyarı düşmez, ajan ipucu değişmez. Karşılaştırılacak kimliğin olmaması çelişki değildir. */
export const KIMLIK_DENETLENEMEDI_NOTU =
  "arşiv kopyası verilen tr_uri ile bulundu; istenen kimlikle aynı karar olduğu denetlenemedi (kopyada karşılaştırılacak kimlik yok): künyedeki esas ve karar numarasına bakın";
const belirsizAlanNotu = (n: number): string =>
  `alanı belirlenemeyen ${n} arşiv kararı alan süzgecinden elendi (daire/mahkeme adından hukuk, ceza ya da idare anlaşılamadı; hukuk, ceza ve idare birlikte verilirse görünür)`;

/**
 * Künye `tur` değerinin mahkeme düzeyleri (`mahkeme_duzeyi` süzgeci). Haritada olmayan tür SÜZÜLMEZ (bilinmeyeni sessizce atmak yerine gösterir); bu yüzden manifestlerdeki ve korpustaki her tür
 * burada olmalıdır (kapsam testi: `test/arsiv/karar-araclari.workers.test.ts` "tür tabloları manifest/korpusla tutarlı").
 * `EMSAL` (UYAP emsal) istinaf ve yerel mahkeme kararlarının karışımıdır: ikisinden birini isteyen sorguda görünür.
 */
export const TUR_DUZEYLERI: Readonly<Record<string, readonly string[]>> = {
  YARGITAY: ["yuksek_yargi"],
  YARGITAYKARARI: ["yuksek_yargi"],
  KYB: ["yuksek_yargi"],
  DANISTAYKARAR: ["yuksek_yargi"],
  ISTINAFHUKUK: ["istinaf"],
  YERELHUKUK: ["ilk_derece"],
  EMSAL: ["istinaf", "ilk_derece"],
  AYM_NORM: ["anayasa"],
  AYM_BIREYSEL: ["anayasa"],
};

/**
 * `tr://<mahkeme>/…` adresinin mahkeme düzeyi. Sıcakta kararın anahtarı bu adrestir: istenen düzey adaylar seçilmeden önce bu önekle süzülür (dosya başı, MAHKEME DÜZEYİ). Künyesinden adres üretilen her türde
 * `TUR_DUZEYLERI` ile aynı düzeyi verir ve `tr-uri.ts`nin her karar adresi buradadır (kapsam testi yukarıdakiyle birlikte).
 */
export const ADRES_DUZEYLERI: Readonly<Record<string, string>> = {
  yargitay: "yuksek_yargi",
  danistay: "yuksek_yargi",
  istinaf: "istinaf",
  yerel: "ilk_derece",
  aym: "anayasa",
};

/** Düzeylerin mahkemeleri (`arsivAra` `mahkemeler`): `tr://` adresindeki adlar ve korpusun emsal kararları için `emsal`. Hepsi istendiyse `undefined` (süzgeç gerekmez). */
function duzeyMahkemeleri(duzeyler: readonly string[]): string[] | undefined {
  const tumu = Object.keys(ADRES_DUZEYLERI);
  const istenen = tumu.filter((m) => duzeyler.includes(ADRES_DUZEYLERI[m]!));
  if (istenen.length === tumu.length) return undefined;
  return TUR_DUZEYLERI["EMSAL"]!.some((d) => duzeyler.includes(d)) ? [...istenen, "emsal"] : istenen;
}

/** Düzeylerin korpus kaynakları (dairesiz soğuk arama yalnız bunları tarar). */
const duzeyKaynaklari = (duzeyler: readonly string[]): KorpusKaynagi[] => KORPUS_KAYNAKLARI.filter((k) => TUR_DUZEYLERI[KAYNAK_TURU[k]]!.some((d) => duzeyler.includes(d)));

/**
 * Künye `tur` değerinin ALANI, daire/mahkeme adı bir şey söylemediğinde yedek (Bedesten manifest kapsamı: `YARGITAYKARARI`/`KYB`/`ISTINAFHUKUK`/`YERELHUKUK` hukuk, `DANISTAYKARAR` idare; ilk ikisi ceza da: `TUR_IKINCI_ALANLARI`). `YARGITAY` ve `EMSAL`
 * hem hukuk hem ceza içerir: alan yalnız daire/mahkeme adından çıkar. AYM türleri alan süzgecine hiç girmez (`anayasa`: canlı kolda da alan uygulanmaz).
 */
export const TUR_ALANLARI: Readonly<Record<string, string>> = {
  YARGITAYKARARI: "hukuk",
  KYB: "hukuk",
  ISTINAFHUKUK: "hukuk",
  YERELHUKUK: "hukuk",
  DANISTAYKARAR: "idare",
};

/**
 * `TUR_ALANLARI` yedeğine eklenen ikinci alan. Bedesten Yargıtay'ın hukuk ve ceza dairelerini aynı türlerle verir: adı alan söylemeyen karar iki sorguda da görünür, canlı kol da onu elemez
 * (bilinmeyeni sessizce atmak yerine gösterir).
 */
const TUR_IKINCI_ALANLARI: Readonly<Record<string, string>> = { YARGITAYKARARI: "ceza", KYB: "ceza" };

// --- ortak -----------------------------------------------------------------------------------------------------------------

/**
 * SQL `belge.kaynak_kolu` (arşive giriş kaynağı) → zarfta gösterilen kol. Arşivden sunulan belge `canli` OLAMAZ (canlı kaynaktan gelmedi, o sırada canlıdan alınmadı): `canli` → `arsiv_sicak`.
 * `arsiv_soguk` ve `arsiv_tohum` olduğu gibi kalır.
 */
export function sunumKolu(sutun: KaynakKolu): KaynakKolu {
  return sutun === "canli" ? "arsiv_sicak" : sutun;
}

/** `alinma_zamani` (UTC, `...Z`) → zarf biçimi (`Europe/Istanbul`, +03:00); okunamıyorsa `null`. */
export function zamanOku(utc: unknown): string | null {
  if (typeof utc !== "string") return null;
  const t = Date.parse(utc);
  return Number.isNaN(t) ? null : istanbulZamani(t);
}

// --- karar_ara -------------------------------------------------------------------------------------------------------------

/** `arsivKararAra` girdisi: `KararAraGirdisi`nin arşivi ilgilendiren alt kümesi (`federasyon.ts` `KararAraGirdisi` bunu sağlar). */
export type ArsivKararAraGirdisi = {
  metin?: string | undefined;
  bedesten_turler?: readonly string[] | undefined;
  mahkeme_duzeyi?: readonly string[] | undefined;
  alan?: readonly string[] | undefined;
  mahkeme_turu?: readonly string[] | undefined;
  daire?: string | undefined;
  esas_no?: string | undefined;
  karar_no?: string | undefined;
  tarih_bas?: string | undefined;
  tarih_bit?: string | undefined;
  sayfa?: number | undefined;
  boyut?: number | undefined;
  nereden?: string | undefined;
  /** Yalnız `karsi_tez_tara` verir: `KARAR_KOLU_SONUC_AZAMI` yerine geçen sınır. */
  isabetAzami?: number | undefined;
};

const BOS_KOL = (notlar: readonly string[] = []): ArsivKolu => ({ ogeler: [], uyarilar: [], notlar, basarisiz: null });

/** Çağrının süresi kolun adımları arasında bitti (`bitisiDenetle`). `butceyle` kolun zaman aşımı yanıtına çevirir; kolların `catch`i bunu hata saymaz, yeniden fırlatır. */
export class CagriBitti extends Error {
  override name = "CagriBitti";
}

/**
 * Kolun adımları arasında çağrılır: çağrı bittiyse (`ab.kalanMs`) kol sıradaki adıma geçmez. Kesilen kol iptal edilemez; bu olmadan arkada soru sormayı sürdürürdü.
 * Başlamış adımın içine bakılmaz. İki yardımcı bitişten sonra da soru başlatabilir: `numaraninKanunlari` (ikinci D1 sorgusu) ve `sogukKarariGetir` (künyeden sonra metnin R2 okuması). Bilerek bırakıldı:
 * kolun yanıtı o anda verilmiştir ve değişmez, yalnız birkaç okuma boşa gider.
 */
export function bitisiDenetle(ab: ArsivBaglami): void {
  if (ab.kalanMs !== undefined && ab.kalanMs() <= 0) throw new CagriBitti();
}

/**
 * Koldaki aramanın (`arsivAra`; 5 saniyelik tavanını kendisi uygular) süresi. Çağrının bitişine az kaldıysa kısalır: yoksa takılan alt sorgu beklenirken kol bütünüyle kesilir, öbür alt sorguların bulduğu da düşerdi.
 * @throws CagriBitti künyeleri okuyacak süre kalmadıysa (arama boşuna okumasın)
 */
export function aramaSuresi(ab: ArsivBaglami): number {
  const kalan = ab.kalanMs?.();
  if (kalan === undefined) return ARSIV_BUTCESI_MS;
  if (kalan <= KUNYE_PAYI_MS) throw new CagriBitti();
  return kalan - KUNYE_PAYI_MS;
}

/**
 * `is`i başlatır ve süreye bağlar: `ms` ya da çağrının bitişine kalan (`ab.kalanMs`), hangisi küçükse. Süre dolarsa `zamanAsimi()` döner (iş İPTAL EDİLEMEZ, geç sonucu/hatası atılır; yakalanmamış ret oluşmaz).
 * Çağrı çoktan bittiyse `is` hiç başlamaz. Zamanlayıcı her durumda temizlenir.
 */
export async function butceyle<T>(ab: Pick<ArsivBaglami, "kalanMs">, is: () => Promise<T>, ms: number, zamanAsimi: () => T): Promise<T> {
  const kalan = ab.kalanMs?.();
  if (kalan !== undefined && kalan <= 0) return zamanAsimi();
  const suren = is();
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  const sinir = new Promise<T>((coz) => {
    zamanlayici = setTimeout(() => coz(zamanAsimi()), kalan === undefined ? ms : Math.min(ms, kalan));
  });
  suren.catch(() => undefined); // bütçe aşıldıktan SONRA gelen ret işlenmemiş kalmasın
  try {
    return await Promise.race([suren, sinir]);
  } catch (e) {
    if (e instanceof CagriBitti) return zamanAsimi();
    throw e;
  } finally {
    clearTimeout(zamanlayici);
  }
}

/** Arşiv kolu bu sorguda sorgulanır mı? `null`: evet; değilse sabit not. */
function atlamaNotu(g: ArsivKararAraGirdisi): string | null {
  if (g.sayfa !== undefined && g.sayfa > 1) return SAYFA_NOTU;
  if ((g.bedesten_turler?.length ?? 0) > 0 || (g.mahkeme_turu?.length ?? 0) > 0) return FILTRE_NOTU;
  return null;
}

/** D1 `belge` satırlarından künyeleri çözer (kimlik → satır). */
async function kunyeSatirlari(ab: ArsivBaglami, kimlikler: readonly string[]): Promise<Map<string, { kunye_json: string; tamlik: Tamlik; kaynak_kolu: KaynakKolu; alinma_zamani: string }>> {
  const sonuc = await ab.env.ARSIV_SICAK.prepare("SELECT kimlik, kunye_json, tamlik, kaynak_kolu, alinma_zamani FROM belge WHERE tur = 'karar' AND kimlik IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(kimlikler))
    .all<{ kimlik: string; kunye_json: string; tamlik: Tamlik; kaynak_kolu: KaynakKolu; alinma_zamani: string }>();
  return new Map(sonuc.results.map((s) => [s.kimlik, s]));
}

// --- künye süzgeçleri (Görev 12a düzeltme turu 1, I2) -----------------------------------------------------------------------

/** Künyenin alanı: `anayasa` (alan süzgecine girmez) ya da hukuk/ceza/idare kümesi; boş küme = belirlenemedi. */
type KararAlani = "anayasa" | readonly string[];

/**
 * 1. basamak: daire/mahkeme adındaki ALAN sözcükleri (`daireNormal` anahtarının `-` ile ayrılmış sözcükleri). `9. Hukuk Dairesi`, `5. Ceza Dairesi`, `Hukuk Genel Kurulu`, `Ceza Daireleri Başkanlar Kurulu`,
 * `Asliye Hukuk Mahkemesi`, `Bölge Adliye Mahkemesi 3. Hukuk Dairesi`, `İdare Dava Daireleri Kurulu`, `Vergi Mahkemesi`…
 */
const ALAN_SOZCUKLERI: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["hukuk", ["hukuk"]],
  ["ceza", ["ceza"]],
  ["idare", ["idare", "idari", "vergi"]],
];
/**
 * 2. basamak: adında alan sözcüğü OLMAYAN mahkeme türleri (UYAP emsal ve Yargıtay `mahkeme_turu_adlari` manifest kapsamı): `Asliye Ticaret`, `İş`, `Aile`, `Tüketici`, `Kadastro`, `İcra` mahkemeleri hukuk;
 * `Ağır Ceza` zaten ceza sözcüğü taşır, `Çocuk` ve `İnfaz Hakimliği` ceza; `Danıştay` idare. 1. basamakta bir şey bulunduysa buraya inilmez (`İcra Ceza Mahkemesi` yalnız ceza).
 */
const MAHKEME_TURU_SOZCUKLERI: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["hukuk", ["ticaret", "is", "aile", "tuketici", "icra", "kadastro", "fikri", "sinai"]],
  ["ceza", ["cocuk", "infaz", "agir"]],
  ["idare", ["danistay"]],
];
/** Yargıtay'ın alan sözcüğü taşımayan kurulları (`İçtihadı Birleştirme Büyük Genel Kurulu`, `Birinci Başkanlık Kurulu`, `Büyük Genel Kurul`): hukuk VE ceza birlikte karar verir. */
const KURUL_SOZCUKLERI: readonly string[] = ["kurul", "kurulu", "birlestirme", "baskanlik"];
/** Yargıtay'a ait künye türleri (kurul yedeği yalnız bunlarda: Danıştay kurulları idaredir). */
const YARGITAY_TURLERI: readonly string[] = ["YARGITAY", "YARGITAYKARARI", "KYB"];

/**
 * Künyenin alanını çıkarır; sıra: (1) daire/mahkeme adındaki alan sözcükleri, (2) mahkeme türü sözcükleri, (3) Yargıtay kurulu (hukuk+ceza), (4) `TUR_ALANLARI` ve `TUR_IKINCI_ALANLARI` (Bedesten türü).
 * Hiçbiri söylemiyorsa (örn. daire adı olmayan `YARGITAY` kararı, adsız emsal) boş küme: alan BİLİNMİYOR (süzgeçte elenir, notla sayılır).
 * Tablo testi: `test/arsiv/karar-araclari.workers.test.ts` "alan çıkarımı tablosu" (Yargıtay 1–23. Hukuk/Ceza daireleri, kurullar, emsal ve Danıştay adları).
 */
export function kararAlani(k: Kunye): KararAlani {
  if (TUR_DUZEYLERI[k.tur]?.includes("anayasa") === true) return "anayasa";
  const sozcukler = new Set(daireNormal(`${k.daire ?? ""} ${k.mahkeme}`).split("-"));
  const bul = (tablo: ReadonlyArray<readonly [string, readonly string[]]>): string[] => tablo.filter(([, kelimeler]) => kelimeler.some((x) => sozcukler.has(x))).map(([alan]) => alan);
  const adAlanlari = bul(ALAN_SOZCUKLERI);
  if (adAlanlari.length > 0) return adAlanlari;
  const turAlanlari = bul(MAHKEME_TURU_SOZCUKLERI);
  if (turAlanlari.length > 0) return turAlanlari;
  if ((YARGITAY_TURLERI.includes(k.tur) || k.mahkeme === "Yargıtay") && KURUL_SOZCUKLERI.some((x) => sozcukler.has(x))) return ["hukuk", "ceza"];
  return [TUR_ALANLARI[k.tur], TUR_IKINCI_ALANLARI[k.tur]].filter((a) => a !== undefined);
}

type SuzgecSonucu = { tutan: Kunye[]; belirsizAlan: number; elenen: number };

/**
 * Arşiv künyelerine `karar_ara` süzgeçlerini uygular (sıcak ve soğuk aynı yoldan). Süzgeç yoksa hiçbir künye elenmez; süzgeç VARSA karşılayıp karşılamadığı bilinemeyen künye (ilgili alanı boş) ELENİR
 * (sessizce süzgeçsiz sonuç dönmek yok). `elenen`: süzgeçlerle atılan künye sayısı; `belirsizAlan`: bunlardan yalnız alanı belirlenemediği için atılanlar.
 */
export function kunyeSuzgeci(kunyeler: readonly Kunye[], g: ArsivKararAraGirdisi): SuzgecSonucu {
  const duzeyler = new Set(g.mahkeme_duzeyi ?? VARSAYILAN_DUZEYLER);
  const alanlar = g.alan ?? VARSAYILAN_ALANLAR;
  const alanSuzulur = !ALANLAR.every((a) => alanlar.includes(a));
  const daireAnahtari = g.daire === undefined ? null : arsivDaireAnahtari(g.daire);
  const esas = g.esas_no?.trim();
  const karar = g.karar_no === undefined ? null : numaraNormal(g.karar_no.trim());
  const tutan: Kunye[] = [];
  let belirsizAlan = 0;
  let elenen = 0;
  for (const k of kunyeler) {
    const duzey = TUR_DUZEYLERI[k.tur];
    let tuttu = duzey === undefined || duzey.some((d) => duzeyler.has(d));
    if (tuttu && daireAnahtari !== null) tuttu = daireAnahtari !== "" && arsivDaireAnahtari(k.daire ?? k.mahkeme) === daireAnahtari;
    if (tuttu && esas !== undefined) tuttu = esasNormal(k.esas_no.trim(), k.daire ?? "") === esasNormal(esas, k.daire ?? "");
    if (tuttu && karar !== null) tuttu = k.karar_no !== null && numaraNormal(k.karar_no.trim()) === karar;
    if (tuttu && g.tarih_bas !== undefined) tuttu = k.karar_tarihi !== null && k.karar_tarihi >= g.tarih_bas;
    if (tuttu && g.tarih_bit !== undefined) tuttu = k.karar_tarihi !== null && k.karar_tarihi <= g.tarih_bit;
    if (tuttu && alanSuzulur) {
      const a = kararAlani(k);
      if (a !== "anayasa") {
        if (a.length === 0) {
          tuttu = false;
          belirsizAlan++;
        } else {
          tuttu = a.some((x) => alanlar.includes(x));
        }
      }
    }
    if (tuttu) tutan.push(k);
    else elenen++;
  }
  return { tutan, belirsizAlan, elenen };
}

/**
 * Arşivden dönen karar künyesini önbelleğe (KV) yazılacak hâle getirir: SUNUM alanları (`kaynak_kolu`, `alinma_zamani`, `arsiv_skoru`, `tamlik`) atılır (canlı künye önbellekte bunlarsız durur ve zarfa girerken
 * damgalanır). Yazılmayanlar (`null`): `korpus:` künyeleri (kimlikleri arşivin kendisinden çözülür; `tr_uri`ye bağlanıp canlı çözümlemeyi gölgelemesin) ve sıcak anahtarı künye kimliğinin KENDİSİ olanlar
 * (`belgeKimligi(k) === k.kimlik`: `tr://` adresi künyeden üretilemeyen karar; önbelleksiz de kimlikle doğrudan bulunur). Yazılanlar: sıcak anahtarı künyeden TÜRETİLEN `tr://` adresi olanlar (kimlik → adres eşlemesi yalnız künyede).
 */
export function onbellegeUygunKunye(k: Sonuc): Kunye | null {
  if (k.tip !== "karar" || k.kimlik.startsWith("korpus:") || belgeKimligi(k) === k.kimlik) return null;
  const { kaynak_kolu: _kaynakKolu, alinma_zamani: _alinma, arsiv_skoru: _skor, tamlik: _tamlik, ...temiz } = k;
  return temiz;
}

/**
 * Arşiv kolunda `karar_ara` yürütür. ASLA fırlatmaz: beklenmeyen hata `arsiv_kolu_hata/beklenmeyen`, bütçe aşımı `arsiv_kolu_hata/zaman_asimi` + `basarisiz` olur. `basarisiz`: kol sonuç VEREMEDEN düştü
 * (tüm alt kollar hata/bütçe aşımı). Dönüş künyeleri zarfa girmeye hazırdır (`kaynak_kolu`, `alinma_zamani`, `arsiv_skoru`, `tamlik` dolu); sıcak sonuçlar soğuklardan önce gelir; aynı karar iki katmanda da
 * varsa `zarf.ts` `arsivleBirlestir` tekrarı atar. `butceMs`: kolun toplam süresi (testler kısaltır).
 */
export async function arsivKararAra(ab: ArsivBaglami, g: ArsivKararAraGirdisi, butceMs: number = KARAR_ARA_BUTCESI_MS): Promise<ArsivKolu> {
  const asim = (): ArsivKolu => {
    try {
      gunluk(ab, "arsiv_kolu_uyari", { uyari: "arsiv_kolu_hata/zaman_asimi" });
    } catch {
      // günlük yazılamıyor: kol yine de değer olarak düşer
    }
    return { ogeler: [], uyarilar: ["arsiv_kolu_hata/zaman_asimi"], notlar: [], basarisiz: "zaman_asimi" };
  };
  return butceyle(ab, () => arsivKararAraIc(ab, g), butceMs, asim);
}

async function arsivKararAraIc(ab: ArsivBaglami, g: ArsivKararAraGirdisi): Promise<ArsivKolu> {
  try {
    const atla = atlamaNotu(g);
    if (atla !== null) return BOS_KOL([atla]);

    const kunye: { daire?: string; esas_no?: string; karar_no?: string; tarih_bas?: string; tarih_bit?: string } = {};
    if (g.daire !== undefined) kunye.daire = g.daire;
    if (g.esas_no !== undefined) kunye.esas_no = g.esas_no;
    if (g.karar_no !== undefined) kunye.karar_no = g.karar_no;
    if (g.tarih_bas !== undefined) kunye.tarih_bas = g.tarih_bas;
    if (g.tarih_bit !== undefined) kunye.tarih_bit = g.tarih_bit;
    // Metin varken soğuk kol ancak numarayla çalışır (dosya başı). `arsivAra` `kunye`yi yalnız soğuk kolda kullanır: verilmemesi sıcak aramayı değiştirmez, sıcak isabetleri aşağıda `kunyeSuzgeci` süzer.
    const numarali = g.esas_no !== undefined || g.karar_no !== undefined;
    const sogukAranir = Object.keys(kunye).length > 0 && (g.metin === undefined || numarali);
    const duzeyler = g.mahkeme_duzeyi ?? VARSAYILAN_DUZEYLER;
    const sonuc = await arsivAra(
      ab,
      { metin: g.metin ?? null, tur: "karar", isabetAzami: g.isabetAzami ?? ADAY_SAYISI, mahkemeler: duzeyMahkemeleri(duzeyler), ...(sogukAranir ? { kunye: { ...kunye, kaynaklar: duzeyKaynaklari(duzeyler) } } : {}) },
      aramaSuresi(ab),
    );

    const uyarilar = [...sonuc.uyarilar];
    const ogeler: Kunye[] = [];
    const anlamla: Kunye[] = [];
    let kunyeHatasi = false;

    // Sıcak isabetler ve numarası tutan sıcak kararlar (metniyle de bulunan bir kez, isabet olarak): künye D1'deki `belge.kunye_json`dan (tek sorgu).
    const isabetli = new Set(sonuc.isabetler.map((i) => i.belge_kimlik));
    const sicaklar: ReadonlyArray<{ belge_kimlik: string; skor?: number }> = [...sonuc.isabetler, ...(sonuc.sicakNumarali ?? []).filter((k) => !isabetli.has(k)).map((belge_kimlik) => ({ belge_kimlik }))];
    const sicakNumarali: Kunye[] = [];
    if (sicaklar.length > 0) {
      let satirlar: Awaited<ReturnType<typeof kunyeSatirlari>>;
      try {
        satirlar = await kunyeSatirlari(
          ab,
          sicaklar.map((i) => i.belge_kimlik),
        );
      } catch {
        satirlar = new Map();
        kunyeHatasi = true;
      }
      for (const i of sicaklar) {
        const s = satirlar.get(i.belge_kimlik);
        if (s === undefined) continue;
        let k: Sonuc | null = null;
        try {
          const ham = Sonuc.safeParse(JSON.parse(gorunmezsiz(s.kunye_json)));
          k = ham.success ? ham.data : null;
        } catch {
          k = null;
        }
        if (k === null || k.tip !== "karar") {
          kunyeHatasi = true;
          continue;
        }
        const zaman = zamanOku(s.alinma_zamani);
        const oge: Kunye = {
          ...k,
          kaynak_kolu: sunumKolu(s.kaynak_kolu),
          ...(zaman === null ? {} : { alinma_zamani: zaman }),
          ...(i.skor === undefined ? {} : { arsiv_skoru: i.skor }),
          tamlik: s.tamlik,
        };
        (i.skor === undefined ? sicakNumarali : ogeler).push(oge);
        if (sonuc.yalnizAnlam?.has(i.belge_kimlik) === true) anlamla.push(oge);
      }
    }
    // Soğuk künyeler (metin R2 paketinde; skor yok).
    const soguklar: Kunye[] = [];
    for (const sk of sonuc.sogukKunyeler) {
      try {
        const k = korpusKunyesi(sk);
        if (korpusKimligiCoz(k.kimlik) === null) {
          kunyeHatasi = true; // `karar_getir`le açılamayacak kimlik (desen dışı belge kimliği) listelenmez: açılamayan sonuç göstermek yerine uyarı
          continue;
        }
        soguklar.push({ ...k, kaynak_kolu: "arsiv_soguk", tamlik: "tam" });
      } catch {
        kunyeHatasi = true;
      }
    }
    // Dizin daire adı sırasıyla verir; dairesiz aramada en yeni karar önde gelir (sayfaya sığmayan, eskisi olur). Aynı karar iki katmandaysa sıcaktaki önde kalır.
    const dairesiz = numarali && g.daire === undefined;
    const numarayla = [...sicakNumarali, ...soguklar];
    if (dairesiz) numarayla.sort((a, b) => (b.karar_tarihi ?? "").localeCompare(a.karar_tarihi ?? ""));
    if (kunyeHatasi) uyarilar.push("arsiv_kolu_hata/kunye");

    // Künye süzgeçleri (canlı kol bunları kaynağa iletir; arşivde sonuç künyesinden uygulanır).
    const { tutan: uyanlar, belirsizAlan, elenen: tumElenen } = kunyeSuzgeci([...ogeler, ...numarayla], g);
    const elenen = tumElenen - kunyeSuzgeci(sicakNumarali, g).elenen; // sıcak numara araması kesilmez: ondan elenen, eksik kalmış adayı göstermez
    const tutan = arsivleBirlestir([], uyanlar).sonuclar as Kunye[]; // iki katmandaki aynı karar bir sayılır ve sayfada bir yer tutar; nesneler değişmez
    const notlar: string[] = [...(sonuc.notlar ?? [])];
    if (belirsizAlan > 0) notlar.push(belirsizAlanNotu(belirsizAlan));
    // Yalnız numarayla aranınca dizindeki bütün kayıtlar süzüldü: dizin kesilmediyse dışarıda kalan karar yoktur.
    if (elenen > 0 && (g.metin !== undefined || uyarilar.includes(SOGUK_KESILDI_UYARISI))) notlar.push(suzgecSiniriNotu(g.metin === undefined ? sogukAzami(kunye) : g.isabetAzami));
    const azami = g.isabetAzami ?? Math.min(g.boyut ?? VARSAYILAN_BOYUT, KARAR_KOLU_SONUC_AZAMI);
    const sinirli: Kunye[] = [];
    let anlamSayisi = 0;
    for (const o of tutan) {
      if (sinirli.length >= azami) break;
      if (anlamla.includes(o) && ++anlamSayisi > ANLAM_YALNIZ_AZAMI) continue;
      sinirli.push(o);
    }

    const sozcukle = (liste: readonly Kunye[]): number => liste.filter((o) => !anlamla.includes(o)).length;
    const [uyan, gosterilen] = [sozcukle(tutan), sozcukle(sinirli)];
    const havuzDolu = sonuc.havuzDolu === true;
    const fazlasiOlabilir = havuzDolu || uyarilar.includes(SOGUK_KESILDI_UYARISI);
    if (g.isabetAzami === undefined) {
      const kotaDolu = uyarilar.includes(OKUMA_KOTASI_UYARISI);
      if (dairesiz && duzeyler.includes("yuksek_yargi") && !uyarilar.some((u) => u === OKUMA_KOTASI_UYARISI || u === SOGUK_SUZGEC_UYARISI || u.startsWith(`${ARSIV_KOLU_UYARI_ONEKLERI[0]}soguk`))) notlar.push(DAIRESIZ_NOTU);
      if (kotaDolu) notlar.push(kotaNotuYaz(ab));
      else if (g.metin !== undefined && !numarali && duzeyler.includes("yuksek_yargi") && !uyarilar.some((u) => u.startsWith(`${ARSIV_KOLU_UYARI_ONEKLERI[0]}fts`))) notlar.push(METIN_SICAKTA_NOTU);
      const listeyiCanliTasir = g.metin !== undefined && !numarali && g.nereden !== "arsiv";
      if ((gosterilen < uyan || fazlasiOlabilir) && !listeyiCanliTasir) {
        if (gosterilen < uyan || havuzDolu) uyarilar.push(BOYUT_KESILDI_UYARISI);
        // Uyanların hepsi gösterildiyse ve süzgeç adayları eledi ise başka karar olabileceğini süzgeç notu söyledi.
        if (gosterilen < uyan || elenen === 0) notlar.push(kesmeNotu(gosterilen, uyan, fazlasiOlabilir || sonuc.isabetler.length - (sonuc.yalnizAnlam?.size ?? 0) >= ADAY_SAYISI, azami));
      }
    }

    // Hiç sonuç yok ve bir alt kol düştüyse (`arsiv_kolu_hata/…`): `basarisiz` (sonuç verdiyse kısmi hata yalnız uyarıdır). Sebep: yalnız bütçe aşımı → `zaman_asimi`; yalnız günlük vektör kotası → `hiz_siniri`; diğer → `baglanti_kesildi`.
    const hatalar = uyarilar.filter((u) => u.startsWith(ARSIV_KOLU_UYARI_ONEKLERI[0]));
    const basarisiz: Sebep | null =
      sinirli.length > 0 || hatalar.length === 0
        ? null
        : hatalar.every((u) => u.endsWith("zaman_asimi"))
          ? "zaman_asimi"
          : hatalar.every((u) => u.endsWith("zaman_asimi") || u.endsWith("/kota"))
            ? "hiz_siniri"
            : "baglanti_kesildi";
    return {
      ogeler: sinirli,
      uyarilar,
      notlar,
      basarisiz,
      ...(gosterilen < uyan || fazlasiOlabilir ? { kesildi: true } : {}),
      ...(g.metin !== undefined && numarayla.length > 0 ? { kosullu: { ogeler: numarayla, uyarilar: ["filtre_yok_sayildi"], notlar: [METIN_ARANMADI_NOTU] } } : {}),
      ...(sonuc.yalnizAnlam === undefined ? {} : { yalnizAnlam: { ogeler: anlamla, kesildi: anlamSayisi > ANLAM_YALNIZ_AZAMI } }),
    };
  } catch (e) {
    if (e instanceof CagriBitti) throw e;
    // Beklenmeyen: canlı kolu bozmadan sabit uyarı (ileti, yığın ve veri yazılmaz).
    try {
      gunluk(ab, "arsiv_kolu_uyari", { uyari: "arsiv_kolu_hata/beklenmeyen" });
    } catch {
      // günlük (saat dikişi dahil) yazılamıyor: yapılacak bir şey yok; kol yine de değer olarak düşer
    }
    return { ogeler: [], uyarilar: ["arsiv_kolu_hata/beklenmeyen"], notlar: [], basarisiz: "baglanti_kesildi" };
  }
}

// --- karar_getir -----------------------------------------------------------------------------------------------------------

/** `korpus:<kaynak>:<belge_kimligi>` kimliği: `corpus_id` (`<kaynak>:<belge_kimligi>`) ve kaynak. Biçim tutmazsa `null` (belge kimliği deseni: `KORPUS_BELGE_KIMLIGI_KALIBI`, `korpusKunyesi` ile ORTAK). */
export function korpusKimligiCoz(kimlik: string): { kaynak: KorpusKaynagi; corpusId: string } | null {
  const m = /^korpus:([a-z_]{1,16}):(.{1,256})$/.exec(kimlik);
  if (m === null || !(KORPUS_KAYNAKLARI as readonly string[]).includes(m[1]!) || !KORPUS_BELGE_KIMLIGI_KALIBI.test(m[2]!)) return null;
  return { kaynak: m[1] as KorpusKaynagi, corpusId: `${m[1]}:${m[2]}` };
}

/** `arsivdenKararGetir` hedefi: kapının çözdüğü kimlik/adres ve (varsa) önbellekteki künye. */
export type ArsivGetirHedefi = {
  /** Çözülmüş kimliğin kendisi (`yargitay:<uuid>`, `bedesten:<id>`, `aym:…`, `korpus:…`); yoksa `null`. */
  kimlik: string | null;
  /** Kanonik `tr://` adresi (`uret` çıktısı); yoksa `null`. */
  uri: string | null;
  /** Kimlik/adres için künye önbelleğindeki künye (karar). */
  kunye: Sonuc | null;
  /** Kimlik mahkemesiyle yazıldıysa (`danistay:<no>`): belge numarası yalnız onun kararlarında aranır. */
  mahkeme?: string;
};

/** `arsivdenKararGetir` seçenekleri. */
export type ArsivGetirSecenegi = {
  /** Soğuktan okunan kararın sıcağa alınmasını yaşatır (`ctx.waitUntil`); verilmezse iş beklenmeden bırakılır. */
  arkaPlan?: (is: Promise<void>) => void;
  /** İstekteki `devam_imleci`nin metin özeti: verilirse arşiv YALNIZ özeti bununla eşleşen kopyayı sunar (bkz. dosya başı, DEVAM İMLECİ). `null`/yok: imleçsiz okuma. */
  imlecSha?: string | null;
  /** Arşiv adımının toplam süresi (varsayılan `ARSIV_GETIR_BUTCESI_MS`; testler kısaltır). */
  butceMs?: number;
};

export type ArsivGetirSonucu =
  | { durum: "bulundu"; belge: Belge; kolu: KaynakKolu; uyarilar: string[]; notlar: string[] }
  /** `uyarilar` yalnız soğuk künye araması atlandıysa bulunur (D1 okuma kotası dolu; N-2). */
  | { durum: "yok"; notlar: string[]; uyarilar?: string[]; imlecUyusmadi?: true }
  | { durum: "hata"; sebep: Sebep; ayrinti: string; notlar: string[] };

/** Soğuk sorgusu için künyeden (ya da adresten) daire/numara/kaynak; çıkarılamıyorsa `null`. */
function sogukAnahtari(h: ArsivGetirHedefi): { source: "yargitay" | "danistay"; daire: string; esas_no: string; karar_no: string } | null {
  const k = h.kunye;
  // Dairesi boş künyenin numarası aranmaz: soğuk dizin onu bütün dairelerde arar, bulunan başka dairenin kararı olabilirdi.
  if (k !== null && k.tip === "karar" && k.daire !== null && k.daire.trim() !== "" && k.karar_no !== null && (k.mahkeme === "Yargıtay" || k.mahkeme === "Danıştay")) {
    return { source: k.mahkeme === "Yargıtay" ? "yargitay" : "danistay", daire: k.daire, esas_no: k.esas_no, karar_no: k.karar_no };
  }
  const uri = h.uri ?? (k !== null && k.tip === "karar" ? k.tr_uri : null);
  const ayr = uri === null || uri === undefined ? null : ayristir(uri);
  if (ayr === null || (ayr.tur !== "yargitay" && ayr.tur !== "danistay")) return null;
  const { birim, esas, karar } = ayr.parcalar;
  if (birim === undefined || esas === undefined || karar === undefined) return null;
  return { source: ayr.tur, daire: birim, esas_no: esas, karar_no: karar };
}

const BELGE_NO_MAHKEMELERI = { yargitay: "Yargıtay", danistay: "Danıştay" } as const;

/** Kimlikteki belge numarasını taşıyabilecek `corpus_id`ler (dosya başı, BELGE NUMARASI). `mahkeme`: biliniyorsa yalnız onunki. Numara olmayan kimlikte (UUID) boş. */
function belgeNoAdaylari(kimlik: string, mahkeme: string | undefined): string[] {
  const [, onek, no] = /^(bedesten|yargitay|danistay):([0-9]{1,20})$/.exec(kimlik) ?? [];
  if (no === undefined) return [];
  return Object.entries(BELGE_NO_MAHKEMELERI).flatMap(([kaynak, ad]) => ((onek === "bedesten" || onek === kaynak) && (mahkeme === undefined || mahkeme === ad) ? [`${kaynak}:${no}`] : []));
}

/** İki numara da okunuyor ve farklı. */
function numaraFarkliMi(a: string | null, b: string | null): boolean {
  const [n1, n2] = [numaraAyir(a), numaraAyir(b)];
  return n1 !== null && n2 !== null && (n1.yil !== n2.yil || n1.sira !== n2.sira);
}

const tarihFarkliMi = (a: string | null, b: string | null): boolean => a !== null && b !== null && a !== b;

/** İki künye ayrı kararların mı: iki yanda da okunan esas, karar numarası ya da tarihten biri farklı. */
function kunyelerCelisirMi(a: Kunye, b: Kunye): boolean {
  const esas = (k: Kunye): string => esasNormal(k.esas_no.trim(), k.daire ?? "");
  return numaraFarkliMi(esas(a), esas(b)) || numaraFarkliMi(a.karar_no, b.karar_no) || tarihFarkliMi(a.karar_tarihi, b.karar_tarihi);
}

/** Aynı AYM adresindeki iki kararı ayırabilen künye alanları. */
type AyirtEdiciAlanlar = Pick<Kunye, "kimlik" | "karar_no" | "karar_tarihi">;

/**
 * AYM adresindeki arşiv kopyası, kimlikle istenen karar diye neden SUNULAMAZ (yanıta düşen not)? Sunulabiliyorsa `null`.
 *  1. Aynı ad uzayında (`aym:`, `korpus:`) kimlik belirleyicidir: farklıysa karar başkadır; aynıysa kaynakta düzeltilen tarih ya da numara onu başka karar yapmaz. İki uzayın kimlikleri birbiriyle KARŞILAŞTIRILMAZ:
 *     korpusun belge kimliğinin canlı UUID ile aynı olduğu bilinmiyor.
 *  2. Uzaylar farklı ve istenen kararın ne tarihi ne okunabilir bir numarası biliniyorsa denetlenecek bir şey yoktur (künye önbelleği boş, künye tarihsiz, `korpus:` kimliğinin soğuk künyesi yok).
 *  3. Değilse yalnız iki tarafta da bulunan alan karşılaştırılır: arşivdeki kopyada eksik ya da okunamayan alan fark SAYILMAZ.
 * `es_kimlikler` kanıt değildir: yazma yolu aynı adrese düşen iki ayrı kararın kimliklerini de tek listede toplar (`sicak-depo.ts`).
 */
function aymKopyaEngeli(istenen: AyirtEdiciAlanlar, arsivdeki: AyirtEdiciAlanlar): string | null {
  // UUID'nin harf büyüklüğü kimliği değiştirmez (`aym.ts` `kimlikAyniMi`).
  if (adUzayi(istenen.kimlik) === adUzayi(arsivdeki.kimlik)) return istenen.kimlik.toLowerCase() === arsivdeki.kimlik.toLowerCase() ? null : BASKA_KARAR_NOTU;
  if (numaraAyir(istenen.karar_no) === null && istenen.karar_tarihi === null) return KARAR_DOGRULANAMADI_NOTU;
  return numaraFarkliMi(istenen.karar_no, arsivdeki.karar_no) || tarihFarkliMi(istenen.karar_tarihi, arsivdeki.karar_tarihi) ? BASKA_KARAR_NOTU : null;
}

type KimlikEslesmesi = "ayni" | "farkli" | "bilinmiyor";

/**
 * Kayıt istenen kimliği taşıyor mu (kendi ya da eş kimlik)? `farkli`: kayıtta AYNI ad uzayından kimlik var ama istenen aralarında yok. Başka karar demek DEĞİLDİR: kaynak aynı kararı iki kimlikle yayımlamış olabilir
 * (federasyon da bunu `belirsiz` sayar, `eslesenKunyeler`). `bilinmiyor`: kayıtta o ad uzayından kimlik yok; ad uzayları arasında kimlik karşılaştırılmaz.
 */
function kimlikEslesmesi(istenen: string, k: Kunye): KimlikEslesmesi {
  const ayniUzay = [k.kimlik, ...k.es_kimlikler].filter((x) => adUzayi(x) === adUzayi(istenen)).map((x) => x.toLowerCase());
  if (ayniUzay.length === 0) return "bilinmiyor";
  return ayniUzay.includes(istenen.toLowerCase()) ? "ayni" : "farkli";
}

/** Sıcaktaki karar kaydı, birincil anahtarıyla birlikte; yoksa, künyesi bozuksa ya da karar değilse `null`. */
async function sicakKararGetir(ab: ArsivBaglami, anahtar: string): Promise<(SicakBelge & { anahtar: string; kunye: Kunye }) | null> {
  const b = await sicakBelgeGetir(ab, anahtar);
  return b !== null && b.kunye.tip === "karar" ? { ...b, anahtar, kunye: b.kunye } : null;
}

/** Soğuk künyesini sıcağa alan arka plan işi (`korpus.ts` `sicagaAl` ile AYNI kayıt: aynı belge iki yoldan gelse tek atıfta birleşir). */
export function sogukSicagaAl(ab: ArsivBaglami): (k: SogukKunye, metin: string) => Promise<void> {
  return async (k, metin) => {
    await belgeYaz(ab, {
      belge: { kunye: korpusKunyesi(k), mime: "text/plain", metin, ham_sha256: k.raw_sha256, ham_b64: null, uyarilar: [] },
      kaynak: "korpus",
      kaynak_kolu: "arsiv_soguk",
      tamlik: "tam",
      alinma_zamani: istanbulZamani(ab.saat()),
      kaynak_veri: JSON.stringify({ korpus: HF_DEPO, hf_commit: HF_COMMIT, corpus_id: k.corpus_id }),
      vektorle: true,
    });
  };
}

/** `korpus:` kimliği + `tr_uri` isteği arşiv hatasıyla dönünce (sebep adı aynı kalır; ne yapılacağını not söyler). */
export const ARSIV_KAYDI_OKUNAMADI_NOTU = "kararın arşiv kaydı okunamadı: biraz sonra yeniden deneyin ya da yalnız tr_uri ile isteyin, künyesini karşılaştırın";
export const ARSIV_KAYDI_BOZUK_NOTU = "kararın arşiv kaydı bozuk: yeniden denemek değiştirmez; yalnız tr_uri ile isteyin, gelen kararın künyesini karşılaştırın";
/** Verilen adres başka kararınsa «tr_uri ile isteyin» denmez ve `ADRES_KULLANILMADI_NOTU` bu cümlenin içindedir. */
export const ARSIV_KAYDI_OKUNAMADI_BASKA_ADRES_NOTU = "kararın arşiv kaydı okunamadı ve verilen tr_uri bu kimliğin kararına ait değil: onunla istemeyin, biraz sonra aynı kimlikle yeniden deneyin";
export const ARSIV_KAYDI_BOZUK_BASKA_ADRES_NOTU = "kararın arşiv kaydı bozuk ve verilen tr_uri bu kimliğin kararına ait değil: yeniden denemek değiştirmez, onunla da istemeyin";

function hataSonucu(e: unknown, notlar: string[]): ArsivGetirSonucu {
  // Paket hataları (`ArsivPaketHatasi extends AdaptorHatasi`) sabit sebep ve ayrıntı taşır (`ayristirma` = ARŞİV bozulması: çağıran `arsiv` kaynağıyla etiketler, kanaryaya katmaz). Diğer her hata (D1) bağlantı sorunudur.
  if (e instanceof AdaptorHatasi) return { durum: "hata", sebep: e.sebep, ayrinti: e.ayrinti ?? "arsiv", notlar };
  return { durum: "hata", sebep: "baglanti_kesildi", ayrinti: "arsiv_d1", notlar };
}

/**
 * Kararı arşivden getirir: sıcak, sonra soğuk. `yok`: arşivde bulunamadı (yokluk kanıtı DEĞİLDİR; çağıran canlıya gider); `hata`: arşiv okunamadı, bozuk ya da bütçeyi aştı (çağıran `arsiv` kaynağını
 * `erisilemedi` yazar ve canlıya düşer). Seçenekler: bkz. `ArsivGetirSecenegi`.
 */
export async function arsivdenKararGetir(ab: ArsivBaglami, h: ArsivGetirHedefi, secenek: ArsivGetirSecenegi = {}): Promise<ArsivGetirSonucu> {
  const notlar: string[] = [];
  const kayit = { bozuk: false };
  const s = await butceyle(ab, () => arsivdenKararGetirIc(ab, h, secenek, notlar, kayit), secenek.butceMs ?? ARSIV_GETIR_BUTCESI_MS, (): ArsivGetirSonucu => ({ durum: "hata", sebep: "zaman_asimi", ayrinti: "arsiv_butcesi", notlar }));
  if (s.durum === "hata" && h.uri !== null && h.kimlik !== null && korpusKimligiCoz(h.kimlik) !== null) {
    const bozuk = kayit.bozuk || s.sebep === "ayristirma"; // `ayristirma`: paket bozulması, kalıcı
    const i = notlar.indexOf(ADRES_KULLANILMADI_NOTU);
    if (i >= 0) notlar.splice(i, 1);
    notlar.push(i >= 0 ? (bozuk ? ARSIV_KAYDI_BOZUK_BASKA_ADRES_NOTU : ARSIV_KAYDI_OKUNAMADI_BASKA_ADRES_NOTU) : bozuk ? ARSIV_KAYDI_BOZUK_NOTU : ARSIV_KAYDI_OKUNAMADI_NOTU);
  }
  return s;
}

async function arsivdenKararGetirIc(ab: ArsivBaglami, h: ArsivGetirHedefi, secenek: ArsivGetirSecenegi, notlar: string[], sogukKayit: { bozuk: boolean }): Promise<ArsivGetirSonucu> {
  const imlecSha = secenek.imlecSha ?? null;
  const imlecli = imlecSha !== null;
  let kismi = false;
  let aymEngeli: string | null = null;
  let imlecUyusmadi = false;
  let kunyeUyusmadi = false;
  let belgeNoBelirsiz = false;
  let kotaNotu: string | null = null;
  /** Kopyaya verilen adresle ulaşıldıysa: adresteki sıcak kayıt istenen kimliği taşıyor mu. Yalnız kimlik, yalnız adres ve künyesi (ya da kendi satırı) bilinen kimlikte `null`: söylenecek bir şey yok. */
  let adresEslesmesi: KimlikEslesmesi | null = null;
  /** Sunulan kopya. Eşleşme sıcak kayıttan anlaşılır ama metin soğuktan da gelebilir: not iki dönüşte de düşer. Uyarı yalnız `farkli` iken, notuyla birlikte (not «denetleyin» derken ajan ipucu `auto_proceed` kalmasın). */
  const bulundu = (belge: Belge, kolu: KaynakKolu, uyarilar: string[]): ArsivGetirSonucu => {
    if (adresEslesmesi === "farkli") {
      notlar.push(KIMLIK_FARKLI_NOTU);
      return { durum: "bulundu", belge, kolu, uyarilar: [...uyarilar, "eslesme_belirsiz"], notlar };
    }
    if (adresEslesmesi === "bilinmiyor") notlar.push(KIMLIK_DENETLENEMEDI_NOTU);
    return { durum: "bulundu", belge, kolu, uyarilar, notlar };
  };
  /** Canlıya düşülecek dönüş: not sırası (kullanılmayan adres, kısmi kayıt, AYM kopyasının engeli, iki mahkemede aynı numara, uyuşmayan künye, okuma kotası, imleç) sabittir. */
  const yok = (): ArsivGetirSonucu => {
    if (kismi) notlar.push(KISMI_CANLI_NOTU);
    if (aymEngeli !== null) notlar.push(aymEngeli);
    if (belgeNoBelirsiz) notlar.push(BELGE_NO_BELIRSIZ_NOTU);
    if (kunyeUyusmadi) notlar.push(KUNYE_UYUSMADI_NOTU);
    if (kotaNotu !== null) notlar.push(kotaNotu);
    const ek = kotaNotu !== null ? { uyarilar: [OKUMA_KOTASI_UYARISI] } : {};
    if (imlecUyusmadi) {
      notlar.push(IMLEC_NOTU);
      return { durum: "yok", notlar, ...ek, imlecUyusmadi: true }; // çağıran: başka kopya yoksa "bulunamadı" değil "imleç bu kopyaya ait değil" der
    }
    return { durum: "yok", notlar, ...ek };
  };
  try {
    // Kimlikle istenen kararın künyesi: önbellekten, `korpus:` kimliğinde ve belge numarasında soğuk künyeden (bir kez okunur). Yalnız adresle gelen istek belli bir kararı göstermez: `null`.
    const onbellekteki: Kunye | null = h.kimlik !== null && h.kunye?.tip === "karar" ? h.kunye : null;
    let istenenKunye = onbellekteki;
    const korpus = h.kimlik === null ? null : korpusKimligiCoz(h.kimlik);
    /** Kimliğin soğuk künyesi, birincil anahtarla (dosya başı, BELGE NUMARASI); künyesi bozuksa reddedilir. */
    const kimliginKunyesi = async (): Promise<{ corpusId: string; kunye: Kunye } | null> => {
      const adaylar = korpus !== null ? [korpus.corpusId] : h.kimlik === null ? [] : belgeNoAdaylari(h.kimlik, h.mahkeme ?? onbellekteki?.mahkeme);
      const kayitlar = (await Promise.all(adaylar.map((id) => sogukKunyeGetir(ab, id)))).filter((k) => k !== null);
      belgeNoBelirsiz = kayitlar.length > 1;
      if (kayitlar.length !== 1) return null;
      try {
        return { corpusId: kayitlar[0]!.corpus_id, kunye: korpusKunyesi(kayitlar[0]!) };
      } catch (e) {
        sogukKayit.bozuk = true; // D1 yanıtladı, kayıt okunamıyor: geçici arıza değil
        throw e;
      }
    };
    /** Sıcakta bu kimliğin kendi satırı var ya da verilen adresteki kayıt bu kimliği taşıyor. */
    const sicaktaKesin = async (kimlik: string, adres: string): Promise<boolean> => {
      const [kendi, adresteki] = await Promise.all([sicakKararGetir(ab, kimlik), sicakKararGetir(ab, adres)]);
      return kendi !== null || (adresteki !== null && kimlikEslesmesi(kimlik, adresteki.kunye) === "ayni");
    };
    // Sıcakta hazır duran karar soğuk D1'i beklemez: geç gelen künye ve hata ancak sıcakta kopya yoksa, 2. adımda kullanılır.
    bitisiDenetle(ab);
    const sogukKunyesi = korpus !== null || onbellekteki === null ? kimliginKunyesi() : null;
    if (sogukKunyesi !== null) {
      const okunursa = sogukKunyesi.catch(() => undefined);
      /** `undefined`: gecikti ya da okunamadı; `null`: soğukta kaydı yok. */
      let kayit = await butceyle(ab, () => okunursa, SOGUK_KUNYE_BEKLEME_MS, () => undefined);
      if (kayit === undefined && korpus !== null && onbellekteki === null && h.uri !== null && !(await sicaktaKesin(h.kimlik!, h.uri))) kayit = await sogukKunyesi;
      istenenKunye = kayit?.kunye ?? istenenKunye;
    }
    // Künye biliniyorsa verilen adres aday DEĞİLDİR: başka bir kararın olabilir (dosya başı, KİMLİK VE ADRES BİRLİKTE). Künyede adres yoksa (korpusun emsal kararları) fark söylenemez: not düşmez.
    let uri = istenenKunye === null ? h.uri : null;
    const kendiAdresi = istenenKunye?.tr_uri ?? null;
    if (h.uri !== null && kendiAdresi !== null && h.uri !== kendiAdresi) notlar.push(ADRES_KULLANILMADI_NOTU);

    // --- 1. sıcak ------------------------------------------------------------------------------------------------------
    // Sıcak birincil anahtar `belgeKimligi(künye)`dir (`tr://` adresi, yoksa künye kimliği). Adaylar: gelen adres, künyenin anahtarı, gelen kimlik.
    const kunyesi = istenenKunye ?? h.kunye;
    const aday = new Set<string>();
    for (const a of [uri, kunyesi === null ? null : belgeKimligi(kunyesi), h.kimlik]) if (typeof a === "string" && a !== "") aday.add(a);
    // Kimlikle istenen kararın bilinen alanları (bkz. `aymKopyaEngeli`).
    const istenen: AyirtEdiciAlanlar | null = h.kimlik === null ? null : { kimlik: h.kimlik, karar_no: istenenKunye?.karar_no ?? null, karar_tarihi: istenenKunye?.karar_tarihi ?? null };
    const adaylar = [...aday];
    if (adaylar.length > 0) {
      bitisiDenetle(ab);
      const var1 = await ab.env.ARSIV_SICAK.prepare("SELECT kimlik FROM belge WHERE tur = 'karar' AND kimlik IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(adaylar)).all<{ kimlik: string }>();
      const bulunan = new Set(var1.results.map((r) => r.kimlik));
      const ilk = adaylar.find((a) => bulunan.has(a));
      bitisiDenetle(ab);
      let b = ilk === undefined ? null : await sicakKararGetir(ab, ilk);
      if (uri !== null && h.kimlik !== null) {
        // Künyesi bilinmeyen kimlik adresle birlikte verildi (dosya başı, KİMLİK VE ADRES BİRLİKTE): kimliğin KENDİ satırı varsa o, yoksa adresteki kayıt.
        const eslesme = b === null ? "bilinmiyor" : kimlikEslesmesi(h.kimlik, b.kunye);
        if (bulunan.has(h.kimlik) && !(ilk === uri && eslesme === "ayni")) {
          bitisiDenetle(ab);
          if (ilk !== h.kimlik) b = await sicakKararGetir(ab, h.kimlik);
          uri = b?.kunye.tr_uri ?? null; // soğukta da: verilen adres bırakılır, adres bu satırın künyesinden gelir
          if (uri !== null && uri !== h.uri) notlar.push(ADRES_KULLANILMADI_NOTU);
        } else {
          adresEslesmesi = eslesme;
        }
      }
      if (b !== null) {
        // Yalnız AYM adresi: öbür mahkemelerin adresi karar numarasını da taşır; orada tarih farkı kaynak hatası olabilir, arşiv atlatılmaz.
        if (istenen !== null && b.anahtar.startsWith(AYM_ADRES_ONEKI)) aymEngeli = aymKopyaEngeli(istenen, b.kunye);
        if (aymEngeli !== null) {
          // sunulmaz: istenen kararın soğukta kendi kaydı varsa (`korpus:`) oradan, yoksa canlıdan
        } else if (b.tamlik === "kismi") {
          kismi = true; // tam karar değil: sunulmaz; soğukta tam kopya varsa oradan, yoksa canlıdan
        } else {
          const ozet = await sha256Hex(b.metin);
          if (imlecli && ozet !== imlecSha) {
            imlecUyusmadi = true; // imleç başka bir kopyadan üretilmiş: bu kopya sunulmaz
          } else {
            const zaman = zamanOku(b.alinma_zamani);
            const kunye = Sonuc.parse({ ...b.kunye, kaynak_kolu: sunumKolu(b.kaynak_kolu), ...(zaman === null ? {} : { alinma_zamani: zaman }), tamlik: b.tamlik });
            const belge = Belge.parse({ kunye, mime: "text/plain", metin: b.metin, ham_sha256: ozet, ham_b64: null, uyarilar: [] });
            return bulundu(belge, sunumKolu(b.kaynak_kolu), []);
          }
        }
      }
    }

    // --- 2. soğuk ------------------------------------------------------------------------------------------------------
    bitisiDenetle(ab);
    let corpusId: string | null = korpus === null ? null : korpus.corpusId;
    /** Önbellekteki künyeyle çelişen soğuk kayıt sunulmaz. */
    const uyusan = (k: Kunye): boolean => {
      if (onbellekteki === null || !kunyelerCelisirMi(onbellekteki, k)) return true;
      kunyeUyusmadi = true;
      return false;
    };
    if (corpusId === null) {
      const kayit = await (sogukKunyesi ?? kimliginKunyesi());
      if (kayit !== null && uyusan(kayit.kunye)) {
        corpusId = kayit.corpusId;
        if (istenenKunye === null) {
          // Künye geç geldi: karar kendi numarasıyla bulundu, verilen adresle değil. Adresteki kısmi kayıt başka kararınsa notu düşmez.
          const adresi = kayit.kunye.tr_uri ?? null;
          if (adresEslesmesi !== null && adresEslesmesi !== "ayni" && h.uri !== adresi) kismi = false;
          adresEslesmesi = null;
          if (h.uri !== null && adresi !== null && h.uri !== adresi && !notlar.includes(ADRES_KULLANILMADI_NOTU)) notlar.push(ADRES_KULLANILMADI_NOTU);
        }
      }
    }
    if (corpusId === null) {
      const anahtar = sogukAnahtari({ ...h, uri });
      if (anahtar !== null && sogukSorguDestekleniyorMu({ daire: anahtar.daire, esas_no: anahtar.esas_no, karar_no: anahtar.karar_no, source: anahtar.source })) {
        // D1 okuma kotası dolu (SEC-2): soğuk künye araması ATLANIR (arşiv hatası değil); `yok` atlama uyarısı ve notuyla döner, çağıran canlı kaynağa gider.
        const adaylarSoguk = await sogukKunyeAra(ab, { daire: anahtar.daire, esas_no: anahtar.esas_no, karar_no: anahtar.karar_no, source: anahtar.source }, 3).catch((e: unknown): SogukKunye[] => {
          if (!(e instanceof OkumaKotasiDolu)) throw e;
          gunluk(ab, "arsiv_kolu_uyari", { uyari: OKUMA_KOTASI_UYARISI });
          kotaNotu = e.dolan === "cagri_payi" ? OKUMA_PAYI_NOTU : OKUMA_KOTASI_NOTU;
          return [];
        });
        // Danıştay'da dairenin iki etiketi de gelir (`arsivEtiketleri`): adresteki etiketin kaydı varsa odur, yoksa öbürününki.
        const uyusanlar = adaylarSoguk.filter((k) => uyusan(korpusKunyesi(k)));
        const kendi = uyusanlar.filter((k) => daireNormal(k.daire) === daireNormal(anahtar.daire));
        const adaylar = kendi.length > 0 ? kendi : uyusanlar;
        if (adaylar.length === 1) corpusId = adaylar[0]!.corpus_id;
        else if (adaylar.length > 1) notlar.push("arşivde aynı künyeyle birden fazla soğuk kayıt var: eşleşme belirsiz, canlı kaynağa gidildi");
      }
    }
    if (corpusId === null) return yok();

    bitisiDenetle(ab);
    // İmleçle okumada sıcağa alma denenmez (ilk okumada alınmıştır; özeti eşleşmeyen okuma zaten sunulmayacak).
    const tavanAktif = imlecli
      ? false
      : await sicakTavanDurumu(ab.env.ARSIV_SICAK).then(
          (d) => d.aktif,
          () => false, // denetlenemedi: yazma `belgeYaz`ın kendi (kapalı başarısız) denetimine kalır
        );
    bitisiDenetle(ab);
    const okunan = await sogukKarariGetir(ab, corpusId, tavanAktif || imlecli ? {} : { sicagaAl: sogukSicagaAl(ab), ...(secenek.arkaPlan === undefined ? {} : { arkaPlan: secenek.arkaPlan }) });
    if (okunan === null) return yok();

    // Sunulan metin SICAK biçimdedir (maskeli parçaların birleşimi): aynı karar sıcağa alındıktan sonra da aynı `metin` ve aynı özetle okunur. Kesilen/boş metin sıcakta `kismi` olurdu: ham metin ve künye özeti.
    const sicakBicimi = arsivMetni(okunan.metin, "karar");
    const sunulan = sicakBicimi !== null && !sicakBicimi.kesildi ? { metin: sicakBicimi.metin, ozet: await sha256Hex(sicakBicimi.metin) } : { metin: gorunmezsiz(okunan.metin), ozet: okunan.kunye.raw_sha256 };
    if (imlecli && sunulan.ozet !== imlecSha) {
      imlecUyusmadi = true;
      return yok();
    }
    const kunye = Sonuc.parse({ ...korpusKunyesi(okunan.kunye), kaynak_kolu: "arsiv_soguk", tamlik: "tam" });
    const belge = Belge.parse({ kunye, mime: "text/plain", metin: sunulan.metin, ham_sha256: sunulan.ozet, ham_b64: null, uyarilar: [] });
    if (kismi) notlar.push(KISMI_SOGUK_NOTU);
    return bulundu(belge, "arsiv_soguk", tavanAktif ? ["sicak_tavan"] : []);
  } catch (e) {
    if (e instanceof CagriBitti) throw e;
    return hataSonucu(e, notlar);
  }
}
