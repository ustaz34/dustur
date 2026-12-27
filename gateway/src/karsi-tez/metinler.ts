// `karsi_tez_tara` yanıtının sabit cümleleri: neye bakıldığı (`kapsam`) ve yanıttan neyin çıkarılamayacağı (`soylenemeyen`). Tasarım 2026-12-23 §5.1, §6.5; plan Görev 6. Saf.
//
// Kesin söz (`test/yardimci/yasak-sozler.ts`) geçmez. İki liste de hiçbir durumda boş kalmaz (sözleşme). Tarih ve sayı koda yazılmaz, durumdan gelir.

import { BEKCI_RETLERI, BEKLEME_AZAMI_MS } from "../bekci-reddi";
import type { SonucTuru } from "../tipler";
import type { ArsivSonu } from "./aday";
import type { Gosterilmeyen } from "./ele";
import type { GrupImleri } from "./grupla";
import { ISTISNA_CUMLE_AZAMI } from "./istisna";
import type { KisaKonu } from "./suzgec";

/** `bas: null`: başlangıcı yok. `sonAltiAy`: yıl verilmedi, yeni kararların dönemi. */
export type Donem = { bas: string | null; bit: string; sonAltiAy?: boolean };

const YUKSEK_MAHKEMELER = ["Yargıtay", "Danıştay"] as const;
export type YuksekMahkeme = (typeof YUKSEK_MAHKEMELER)[number];

/** Bir aramadan gelen künyeler ve en eskisinin günü. `kesik`: kaynak yalnız en yeni 100'ü verir ve daha çoğunu bildirdi. `atlanan`: o 100'ün içinde künyesi okunamayanlar; daha eski değillerdir. */
export type Alinan = { kunye: number; enEski: string | null; kesik: boolean; atlanan: number };
/** Bir mahkemenin canlı künyeleri; kaçının metni arşivde bulundu, kaçı okunup sayılmadı, kaçı `canli` bölümünde listelendi. */
export type MahkemeKunyeleri = { kunye: number; arsivde: number; elenen: number; listelenen: number };

/** Maddeyi anan kararların sayımdaki listesi (`aday.ts` `listeAdaylari`) ve ondan okunanlar. */
export type ListeDurumu = {
  /** Soruda birden çok madde varsa sayımda kararı olanların adları (`6098 m.352`); tek maddede boş. */
  maddeler: readonly string[];
  /** Birden çok maddede, listesinden karar gelmeyenlerin adları: sayılan kararlarda anılmayanlar, listesi okunamayanlar, sayılan kararlarının hiçbirinin sonucu okunamayanlar (`maddeler`de de yazar). Tek maddede boş. */
  anilmayan: readonly string[];
  okunamayan: readonly string[];
  sonucsuz: readonly string[];
  /** Birlikte sorulan usul maddeleri: listeleri tutulmaz. */
  usul: readonly string[];
  /** Daire ya da yıl süzgeci uygulandı. */
  suzgecli: boolean;
  /** Yalnız Anayasa Mahkemesi ya da bir birimi soruldu. */
  yalnizAym: boolean;
  /** Süzgece uyan bütün kararlar; birden çok maddede toplamları. */
  toplam: number;
  /** Bunlardan seçim için kaydına bakılanlar. */
  bakilan: number;
  /** Listeden aday olan karar. */
  aday: number;
  /** Bunlardan künyesi canlı aramada da çıkan; `sogukEslesen`de de sayılır. */
  canlida: number;
  /** Bunlardan metni okunan. */
  okunan: number;
  /** Madde başına her türden ve kurullardan alınan en çok karar; listeden alınan en çok karar. */
  sinir: { turBasina: number; ust: number; toplam: number };
  /** En yeni kararlarının hepsine bakılamayan türler. */
  eksik: readonly SonucTuru[];
  /** `sinir.toplam` yüzünden listeden hiçbir kararı alınmayan türler. */
  disarida: readonly SonucTuru[];
  /** Sayımda hiç kararı olmayan mahkemelerin cümlesi. Dağılım istendiyse onun kapsamında yazar, burada yinelenmez. */
  sayilmayan: string | null;
  /** Listenin düşme nedeni; düşmediyse `null`. Maddelerin yalnız bir bölümü düşmüş olabilir (`okunamayan`). */
  dustu: string | null;
  /** Canlı kaynakta aranan ilk maddenin listesi yettiği için arşivin dönemi orada ayrıca aranmadı. */
  aramaYerine: boolean;
};

/** Cümleleri seçen durum. `GrupImleri` alanları hazır gelir: `grupImleri(grupla(…))`. */
export type KapsamDurumu = GrupImleri & {
  /** `kararlar` bölümü istendi. Yanlışsa karar aranmamıştır: öbür karar alanlarına bakılmaz. */
  kararlarIstendi: boolean;
  konuVar: boolean;
  /** Konu yok, yalnız madde verildi: kanunun adı ve madde numarası konu gibi arandı. */
  yalnizMadde: boolean;
  /** `daire` alanına daire değil mahkeme adı yazıldı (`Yargıtay`, `Danıştay`): bütün aramalar o mahkemeyle sınırlandı. */
  sorulanMahkeme: string | null;
  /** Sorulan mahkemenin ya da dairenin `karar_ara`daki alanı ve değeri (`alan: ["idare"]`); sorulmadıysa ya da daire tanınmadıysa `null`. */
  kararAraSuzgeci: string | null;
  /** Sayılan kararların mahkemeleri ve karar sayıları; sayılan karar yoksa boş. */
  mahkemeler: readonly (readonly [string, number])[];
  /** Sıcak arşivden gelen aday sayısı; süzgecin saymadıkları da içindedir. */
  sicakAday: number;
  /** Bunlardan süzgecin saymadığı. */
  sicakElenen: number;
  /** Sıcak arşiv aramasının düşme nedeni (`SicakSonucu.basarisiz`); düşmediyse `null`. `sicakAday` 0 değilse aramanın yalnız bir bölümü düşmüştür. */
  sicakDustu: string | null;
  /** Metni okunup süzgecin saymadığı karar sayısı, bütün kollardan (`suzgec.ts`). */
  elenen: number;
  /** Süzgeçten geçip konusunun yeri yüzünden yazılmayanlar (`ele.ts`); konu verilmediyse `null`. `sicakElenen`, `sogukElenen` ve `mahkemeKunyeleri` bunları da sayar. */
  gosterilmeyen: Gosterilmeyen | null;
  /** Karar okundu ama gruplar boş kaldı. `okunamayan`: konusu gerekçede geçip sonucu okunamayan Yargıtay dairesi kararları. `adim`: `sonrakiAdim`. */
  anaBos: { okunamayan: number; adim: string } | null;
  /** Konuda dışlanan sözcük (`-`) var. */
  dislamaVar: boolean;
  /** Konuda aranan tek sözcük ya da tek tırnaklı söz var. */
  tekSoz: boolean;
  /** Aranan sözlerden biri tırnaklı. */
  konuTirnakli: boolean;
  /** Konu en çok iki söz: kısaltmak önerilmez. */
  konuKisa: boolean;
  /** Konu uzunsa önerilecek kısa söz (`suzgec.ts` `kisaKonu`). */
  kisaKonu: string | null;
  /** Kaynağın YENİ aramada (tarih verilmediyse son 6 ay) bildirdiği toplam; vermediyse `null`. */
  canliToplam: number | null;
  canliDonem: Donem | null;
  /** YENİ aramada kaynağın bildirdiği kararların hepsinin künyesi gelmediyse gelenler. `arsivde`: o arama sorulan arşivin günlerine de baktı. */
  canliEksik: (Alinan & { arsivde: boolean }) | null;
  /** İki canlı aramadan gelen künye sayısı, tekil. */
  canliKunye: number;
  /** Yargıtay ve Danıştay birlikte arandıysa ikisinin canlı künyeleri; tek mahkeme sorulduysa `null`. */
  mahkemeKunyeleri: Readonly<Record<YuksekMahkeme, MahkemeKunyeleri>> | null;
  /** YENİ aramanın düşme nedeni (`CanliSonucu.basarisiz`); düşmediyse `null`. Doluysa `canliToplam` `null`dır. */
  canliDustu: string | null;
  /** Soğuk arşivin kapsadığı dönem ayrıca arandı ya da aranmalıydı. `false`: yeni arama o döneme de bakıyor ya da orada aranacak bir şey yok. */
  arsivAramasi: boolean;
  /** Arşiv döneminin araması sonuç vermediyse ya da hiç gidemediyse nedeni (`CanliSonucu.basarisiz`, `son_tarih_okunamadi`, `mahkeme_belirsiz`); öbür durumlarda `null`. */
  arsivAramasiDustu: string | null;
  /** O arama yapıldıysa baktığı mahkemeler ve dönem, kaynağın bildirdiği toplam ve gelen künyeler. */
  arsivDonemi: (Donem & Alinan & { mahkemeler: string; toplam: number }) | null;
  /** Yıl verilmediyse canlı kaynakta aranmayan dönem: iki aramanın (arşivin dönemi listeden geldiyse arşivin son günüyle yeni aramanın) arası; okunacak arşiv yoksa ya da son günü bilinmiyorsa son altı aydan öncesinin bütünü. */
  aranmayan: Donem | null;
  /** Danıştay arşivinin sınır günü: iki mahkeme birlikte sorulduysa ve o arşivin son bölümü aranmadıysa. */
  danistayArsivi: string | null;
  /** Sorulan mahkemenin arşivinde sınır gününden sonraki tek tük kararların günlerine eksiksiz bakılmadı. */
  kuyrukEksik: boolean;
  /** Soğuk arşivin iki mahkemedeki sonu: dolu olduğu son gün ve en yeni karar. `null`: `sonTarihDustu` doluysa okunamadı, boşsa arşivde o mahkemenin kararı yok. */
  sogukSonTarih: { yargitay: ArsivSonu | null; danistay: ArsivSonu | null };
  /** Bunların okunamama nedeni; okunduysa `null`. */
  sonTarihDustu: { yargitay: string | null; danistay: string | null };
  /** Soğuk arşivde bulunan canlı künye sayısı, iki aramanın toplamı. */
  sogukEslesen: number;
  /** Bunlardan süzgecin saymadığı; sıcak kopyası da olan karar `sicakElenen`de de sayılır. */
  sogukElenen: number;
  /** Canlı künyelerin soğuk arşivle eşlemesinin düşme nedeni; düşmediyse `null`. `sogukEslesen` 0 değilse eşlemenin yalnız bir bölümü düşmüştür, 0 ise «arşivde yok» demek değildir. */
  sogukDustu: string | null;
  /** `null`: konu verildi, sayım yok ya da usul maddesi: kararlar yalnız aramalardan gelir. */
  liste: ListeDurumu | null;
  /** Okunan dağılımda, sonucu okunan kararlarda görülmeyen bir tür sayıldı. */
  dagilimdaBaskaTur: boolean;
  /** `dagilim` bölümü istendi. Yanlışsa dağılım yalnız liste için okunmuş olabilir, yanıtta yoktur. */
  dagilimIstendi: boolean;
  /** Okuma sınırı ya da süre yüzünden metni okunmayan aday kaldı. */
  metinSiniri: boolean;
  /** İstisna bölümü istendi ve maddenin metnine bakıldı. */
  istisnaBakildi: boolean;
};

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
/** `2021-11-02` → `2 Kasım 2021`. */
export function tarihYaz(tarih: string): string {
  const [yil, ay, gun] = tarih.split("-");
  return `${Number(gun)} ${AYLAR[Number(ay) - 1]} ${yil}`;
}

/** Düşme nedenlerinin okunur karşılığı: kaynağın bütün sebepleri (`SEBEPLER`), bekçinin retleri ve bu aracın kendi nedenleri. */
const DUSME_NEDENLERI: ReadonlyMap<string, string> = new Map(Object.entries({
  zaman_asimi: "süre doldu",
  hiz_siniri: "kaynağın hız sınırı",
  // Bekçinin kendi reddi (`bekci-reddi.ts`): kaynak o anda sınır koymuş ya da süre dolmuş gibi yazılmaz.
  jeton_yok: "kaynağın ortak istek sınırı dolu",
  kuyruk_dolu: "kaynağın ortak istek sınırı dolu",
  istek_payi: "toplu çağrının istek payı doldu",
  kapi_hatasi: "kapının kendi hatası, kaynağın değil",
  istek_payi_bitti: "bu sorunun istek payı bitti",
  kaynak_aktif_degil: "kaynak kapalı",
  tarih_gelecekte: "istenen yıllar henüz gelmedi",
  tarih_araligi_bos: "tarih aralığı boş kaldı",
  daire_belirsiz: "daire adı tanınmadı",
  okuma_kotasi: "arşivin okuma kotası doldu",
  baglanti_kesildi: "bağlantı kesildi",
  tls: "kaynakla güvenli bağlantı kurulamadı",
  tr_isci_cevrimdisi: "istek kaynağa iletilemedi",
  insan_dogrulamasi: "kaynak insan doğrulaması istedi",
  izin_bekliyor: "kaynağın kullanımı için izin bekleniyor",
  indeks_yok: "kaynakta aranacak metin yok",
  ayristirma: "kaynağın yanıtı çözülemedi",
  ayristirma_kaymasi: "kaynağın yanıt biçimi değişmiş olabilir",
  pdf_donusturulemedi: "PDF'in yazısı okunamadı",
  belge_kimligi_yok: "kararın kaynaktaki belge numarası bilinmiyor",
  bekci_durumu_okunamadi: "kaynağın durumu okunamadı",
  sure_kalmadi: "süre kalmadı",
  son_tarih_okunamadi: "arşivin son karar tarihi okunamadı",
  mahkeme_belirsiz: "daire adından hangi mahkemenin arşivine bakılacağı anlaşılamadı",
}));
/** Nedenin yanıttaki sözü. Ham kod yazılmaz: tabloda olmayan kod «beklenmeyen hata»dır; kod olmayan söz («arşiv kapalı») olduğu gibi kalır. */
export function nedenYaz(kod: string): string {
  const http = /^http_([0-9]{3})$/.exec(kod);
  if (http !== null) return `kaynak HTTP ${http[1]} hatası verdi`;
  return DUSME_NEDENLERI.get(kod) ?? (/^[A-Za-z][A-Za-z0-9_]*$/.test(kod) ? "beklenmeyen hata" : kod);
}

const bekciReddetti = (kod: string | null): boolean => BEKCI_RETLERI.some((x) => x === kod);
/** İstek hiç gitmedi: arama «sonuç vermedi» değil «yapılamadı». */
const gitmedi = (kod: string): boolean => bekciReddetti(kod) || ["kapi_hatasi", "sure_kalmadi", "son_tarih_okunamadi", "mahkeme_belirsiz", "istek_payi_bitti", "kaynak_aktif_degil"].includes(kod);
/** «canlı arama yapılamadı (kaynağın ortak istek sınırı dolu)», «canlı arama sonuç vermedi (süre doldu)». */
export const aramaDususu = (arama: string, kod: string): string => `${arama} ${gitmedi(kod) ? "yapılamadı" : "sonuç vermedi"} (${nedenYaz(kod)})`;

/** Düşen canlı aramalar, küçük harfle başlayan sözlerle; ikisi aynı nedenle düştüyse tek söz. */
export function canliDususleri({ canliDustu, arsivAramasi, arsivAramasiDustu }: Pick<KapsamDurumu, "canliDustu" | "arsivAramasi" | "arsivAramasiDustu">): string[] {
  if (canliDustu !== null && (!arsivAramasi || arsivAramasiDustu === canliDustu)) return [aramaDususu("canlı arama", canliDustu)];
  return [
    ...(canliDustu === null ? [] : [aramaDususu("yeni kararların canlı araması", canliDustu)]),
    ...(arsivAramasiDustu === null ? [] : [aramaDususu("arşiv döneminin canlı araması", arsivAramasiDustu)]),
  ];
}

/** `2026-09-01`, `2027-03-01` → `1 Eylül 2026 – 1 Mart 2027 dönemi`, `son altı ay (1 Eylül 2026 – 1 Mart 2027)`; tek günse `1 Mart 2027 günü`. */
export function donemYaz({ bas, bit, sonAltiAy }: Donem): string {
  if (bas === null) return `${tarihYaz(bit)} tarihine kadarki dönem`;
  if (bas === bit) return `${tarihYaz(bit)} günü`;
  const gunler = `${tarihYaz(bas)} – ${tarihYaz(bit)}`;
  return sonAltiAy === true ? `son altı ay (${gunler})` : `${gunler} dönemi`;
}
const buyukBasla = (soz: string): string => soz.charAt(0).toLocaleUpperCase("tr") + soz.slice(1);

/** İki aracın da aldığı en eski gün. */
const EN_ESKI_GUN = "1900-01-01";
/** Bu araçta süreye ya da ortak istek sınırına takılan aramayı `karar_ara` yapabilir: jetonunu daha uzun bekler. Kaynağın kendi sınırında (`hiz_siniri`) o da düşer: bekçinin devresi en az 120 sn açıktır. */
export const kararAraYapabilir = (kod: string): boolean => bekciReddetti(kod) || ["zaman_asimi", "sure_kalmadi"].includes(kod);
/** Varsayılan 10 sonuç çoğu kez zaten gelmiş künyelerdir: 100 istenir. Bir jeton her zaman yetmez: kaynağın bildirdiği toplam 100'den azsa `karar_ara` konuda ikinci bir istek daha yapar (`konuAra`). */
export function kararAraOnerisi({ yalnizMadde, kararAraSuzgeci }: Pick<KapsamDurumu, "yalnizMadde" | "kararAraSuzgeci">, donem: Donem | null = null): string {
  const alanlar = [...(donem === null ? [] : [`tarih_bas: ${donem.bas ?? EN_ESKI_GUN}, tarih_bit: ${donem.bit}, boyut: 100`]), ...(kararAraSuzgeci === null ? [] : [kararAraSuzgeci])];
  return `karar_ara aracına ${yalnizMadde ? "kanunun adıyla madde numarasını" : "aynı konuyu"} ve tarih aralığını yazın${alanlar.length === 0 ? "" : ` (${alanlar.join(", ")})`}`;
}

/**
 * Gelen en eski künyeden daha eskilerin yolu. Kaynak hep en yeni künyeleri verir: en eskisinin yılını `yil_bit` ile yeniden sormak aynı künyeleri getirirdi. Önceki yıllar `yil_bit` ile, o yılın kalanı gün
 * alan `karar_ara` ile sorulur. `bas`: aramanın başladığı gün; ondan öncesi önerilmez.
 */
function eskilerinYolu(d: KapsamDurumu, enEski: string, bas: string | null): string {
  const ilkGun = bas ?? EN_ESKI_GUN;
  const yil = Number(enEski.slice(0, 4));
  const yilBasi = `${yil}-01-01`;
  const onceki = yil - 1 < Number(ilkGun.slice(0, 4)) ? "" : `${yil - 1} ve öncesi için yil_bit alanına ${yil - 1} yazın; `;
  return `${onceki}${tarihYaz(enEski)} ve öncesindeki ${yil} kararları için ${kararAraOnerisi(d, { bas: ilkGun > yilBasi ? ilkGun : yilBasi, bit: enEski })}.`;
}

/** Kararlar arşivden yalnız canlı aramanın künyeleriyle değil, maddenin listesinden de okundu. */
const listeden = ({ liste }: KapsamDurumu): boolean => (liste?.aday ?? 0) > 0;

/** Yanıtta olmayan bölüme yollanmaz: nasıl isteneceği yazar. */
const DAGILIM_ISTE = "bolumler alanına dagilim ekleyin";

/** Farklı sonuç görülmediyse nedeni. Birkaç tür varsa, yalnız `karma` varsa ya da hiç metin okunmadıysa cümle yoktur. «Bulunamadı» sözü, başka tür dağılımda sayıldıysa ya da listede bakılmamış olabilirse (okuma sınırı, okunamayan liste) söylenmez. */
function sonucCumlesi({ tekTur, sonucuOkunan, okunamayan, dagilimdaBaskaTur, dagilimIstendi, liste, gosterilmeyen, anaBos }: KapsamDurumu): string | null {
  const okunamayanlar = `(sonucu okunamayan karar: ${okunamayan})`;
  const gizli = gosterilmeyen !== null && gosterilmeyen.toplam > 0 ? ` Gösterilmeyen ${gosterilmeyen.toplam} kararın sonuçları: ${gosterilmeyen.sonuclar}.` : "";
  if (tekTur && (dagilimdaBaskaTur || (liste?.eksik.length ?? 0) > 0 || (liste?.dustu ?? null) !== null)) {
    const baskaTur = !dagilimdaBaskaTur ? "" : dagilimIstendi ? ", dağılımda başka sonuç türleri de sayıldı" : `. Arşiv sayımında başka sonuç türleri de var: görmek için ${DAGILIM_ISTE}`;
    return `Sonucu okunan ${sonucuOkunan} kararın hepsi aynı türde ${okunamayanlar}; bu yalnız okunan kararlar içindir${baskaTur}.${gizli}`;
  }
  // Sonucu okunup gösterilmeyen karar farklı olabilir; ilgisi ölçülmeyenler de konuda farklı sonuç olmadığını göstermez.
  if (tekTur && (gizli !== "" || anaBos !== null)) return `Gösterilen kararlardan sonucu okunan ${sonucuOkunan} tanesi aynı türde ${okunamayanlar}; bu, farklı sonuç olmadığını göstermez.${gizli}`;
  if (tekTur) return `Bu kapsamda farklı sonuç bulunamadı: sonucu okunan ${sonucuOkunan} kararın hepsi aynı türde ${okunamayanlar}.`;
  if (sonucuOkunan === 1) return `${gizli === "" ? "Yalnız 1 kararın" : "Gösterilenlerden yalnız 1 kararın"} sonucu okundu, sonuçlar karşılaştırılamadı ${okunamayanlar}.${gizli}`;
  if (sonucuOkunan === 0 && okunamayan > 0) return `Sayılan ${okunamayan} kararın hiçbirinin sonucu okunamadı; sonuçlar karşılaştırılamadı.${gizli}`;
  return gizli === "" ? null : gizli.trim();
}

/** Metni okunup süzgeçten geçen karar sayısı. */
const sayilan = (d: KapsamDurumu): number => d.sonucuOkunan + d.okunamayan + d.ilkDerece;

const kolDustu = (d: KapsamDurumu): boolean => [d.sicakDustu, d.sogukDustu, d.canliDustu, d.arsivAramasiDustu, d.liste?.dustu ?? null].some((neden) => neden !== null);

/** Arşivin bir bölümüne bakılmadı: künyesi gelmeyen ya da okuma sınırına takılan karar da orada olabilir. Arşivin dönemi ayrıca arandıysa ya da kararları listeden alındıysa yalnız yeni kararların aranamaması arşivi eksiltmez. */
const arsivEksik = (d: KapsamDurumu): boolean =>
  d.metinSiniri ||
  d.kuyrukEksik ||
  d.canliEksik?.arsivde === true ||
  (d.arsivDonemi !== null && (d.arsivDonemi.kesik || d.arsivDonemi.atlanan > 0)) ||
  (d.liste?.eksik.length ?? 0) > 0 ||
  [d.sicakDustu, d.sogukDustu, d.arsivAramasi ? d.arsivAramasiDustu : d.liste?.aramaYerine === true ? null : d.canliDustu, d.danistayArsivi, d.liste?.dustu ?? null].some((neden) => neden !== null);

/** Soğuk arşivde yalnız canlı aramanın künyeleri aranır: arşivin dönemine bakan arama düştüyse ve hiç künye gelmediyse oraya bakılamamıştır. */
const sogugaBakilamadi = (d: KapsamDurumu): boolean => d.canliKunye === 0 && (d.arsivAramasi ? d.arsivAramasiDustu : d.canliDustu) !== null;

const AYM = "Anayasa Mahkemesi";

/** Künyesi gelen kararların neden sayılamadığı. */
const okunmamaNedeni = (sogukDustu: string | null, { arsivde, elenen }: Pick<MahkemeKunyeleri, "arsivde" | "elenen">): string =>
  sogukDustu !== null
    ? `arşivdeki metinleriyle eşlenemedi (${nedenYaz(sogukDustu)})`
    : arsivde === 0
      ? "metinleri arşivde bulunamadı"
      : elenen > 0
        ? "metni okunanlar sayılmadı"
        : "metinleri okunamadı";

/** Yargıtay ve Danıştay kararının neden sayılamadığı. */
function yuksekYargiNedenleri(d: KapsamDurumu): string[] {
  const dusen = canliDususleri(d);
  const aranmayan = d.danistayArsivi === null || d.arsivDonemi === null ? [] : [`Danıştay arşivinin ${tarihYaz(d.arsivDonemi.bit)} tarihinden sonrası ayrıca aranmadı`];
  if (d.canliKunye === 0) return [...(dusen.length > 0 ? dusen : ["canlı arama ikisinden de karar getirmedi"]), ...aranmayan];
  return [...dusen, `canlı aramadan ${d.canliKunye} künye geldi ama ${okunmamaNedeni(d.sogukDustu, { arsivde: d.sogukEslesen, elenen: d.sogukElenen })}`, ...aranmayan];
}

/** Sayılan kararların mahkemeleri. Hepsi Anayasa Mahkemesi'ndense, yalnız o sorulmadıkça, öbür ikisinin neden olmadığı ve gerekirse ne zaman yeniden sorulacağı da yazar. */
function mahkemeCumlesi(d: KapsamDurumu): { cumle: string; basta: boolean } | null {
  const toplam = d.mahkemeler.reduce((n, [, sayi]) => n + sayi, 0);
  if (toplam === 0) return null;
  if (d.liste?.yalnizAym === true || d.mahkemeler.some(([ad]) => ad !== AYM)) return { cumle: `Sayılan ${toplam} karar: ${d.mahkemeler.map(([ad, sayi]) => `${ad} ${sayi}`).join(", ")}.`, basta: false };
  const yeniden = [d.canliDustu, d.arsivAramasiDustu].some(bekciReddetti) ? `; yaklaşık ${BEKLEME_AZAMI_MS / 1000} sn sonra yeniden sorun` : "";
  return { cumle: `Sayılan ${toplam} karar${toplam === 1 ? "" : "ın hepsi"} ${AYM}'nden; Yargıtay ve Danıştay kararı sayılamadı: ${yuksekYargiNedenleri(d).join("; ")}${yeniden}.`, basta: true };
}

/** İkisi birlikte arandı ve yalnız birinden karar sayıldı: öbürünün nedeni; o mahkemeyi ayrıca sormak yeni karar getirebilecekse yolu. Hiçbiri sayılmadıysa nedenini `mahkemeCumlesi` yazar. «Bildirmedi» sözü ancak bakılmayan dönem ve künyesi okunamayan karar kalmadıysa doğrudur. */
function eksikMahkemeCumlesi(d: KapsamDurumu): string | null {
  const eksikler = YUKSEK_MAHKEMELER.filter((ad) => !d.mahkemeler.some(([sayilan]) => sayilan === ad));
  const ad = eksikler[0];
  if (d.mahkemeKunyeleri === null || d.canliKunye === 0 || ad === undefined || eksikler.length > 1) return null;
  const gelen = d.mahkemeKunyeleri[ad];
  const aramalar = [d.arsivDonemi, d.canliEksik];
  const kesik = aramalar.some((a) => a?.kesik === true);
  const yol = `yalnız onlar için daire alanına ${ad} yazın`;
  /** Yalnız o mahkeme sorulunca 100 künyenin hepsi onundur, Danıştay'da arşivin dönemi de uzar. */
  const yeniKararGetirir = kesik || (ad === "Danıştay" && d.danistayArsivi !== null);
  if (gelen.kunye > 0) {
    const metniYok = d.sogukDustu === null && gelen.arsivde === 0;
    const okunmayanVar = d.sogukDustu === null && gelen.arsivde > gelen.elenen;
    /** `canli` bölümü iki mahkemenin yalnız en yeni künyelerini taşır: hepsi öbürününse `karar_getir` ile okunacak künye yoktur. */
    const listede = gelen.listelenen > 0;
    const yollar = [...(metniYok && listede ? ["canli bölümünde künyesi olanları karar_getir ile okuyun"] : []), ...((metniYok && !listede) || okunmayanVar || yeniKararGetirir ? [yol] : [])];
    return `Sayılan ${ad} kararı yok: ${[`canlı aramadan ${gelen.kunye} ${ad} künyesi geldi ama ${okunmamaNedeni(d.sogukDustu, gelen)}`, ...yollar].join("; ")}.`;
  }
  const atlanan = aramalar.reduce((n, a) => n + (a?.atlanan ?? 0), 0);
  const bakilmayan = [
    ...(kesik ? ["kaynaktan yalnız en yeni künyeler alındı, daha eskiler arasında olabilir"] : []),
    ...(atlanan === 0 ? [] : [atlananSozu(atlanan)]),
    ...(d.arsivAramasiDustu === null ? [] : ["soğuk arşivin kapsadığı dönem aranamadı"]),
    ...(d.aranmayan === null ? [] : [`${donemYaz(d.aranmayan)} ${d.liste?.aramaYerine === true ? "canlı kaynakta " : ""}aranmadı`]),
    ...(d.canliDustu === null ? [] : [`${d.canliDonem === null ? "yeni kararların dönemi" : donemYaz(d.canliDonem)} aranamadı`]),
    ...(yeniKararGetirir ? [yol] : []),
  ];
  return bakilmayan.length === 0 ? `Kaynak, aranan dönemlerde ${ad} kararı bildirmedi.` : `${ad} künyesi gelmedi: ${bakilmayan.join("; ")}.`;
}

/** «12 aday karar geldi, 5 tanesi sayılmadı»: gelen sayı elenenler düşülmeden yazılır. */
const sicakSayisi = ({ sicakAday, sicakElenen }: KapsamDurumu): string => `${sicakAday} aday karar geldi${sicakElenen === 0 ? "" : `, ${sicakElenen} tanesi sayılmadı`}`;

const sayiYaz = (n: number): string => n.toLocaleString("tr-TR");

/** `bu maddeyi anan` (ad verilmediyse), `6098 m.1 maddesini anan`, `6098 m.1 ve 6098 m.2 maddelerini anan`. */
const ananlar = (adlar: readonly string[]): string =>
  `${adlar.length === 0 ? "bu maddeyi" : adlar.length === 1 ? `${adlar[0]} maddesini` : `${adlar.slice(0, -1).join(", ")} ve ${adlar.at(-1)} maddelerini`} anan`;

/**
 * Maddeyi anan kararların listesi: kaç karar sayıldığı, kaçına bakıldığı, kaçının okunduğu. Yıllar atlanarak okunur: bakılanlar «en yeni M karar» değildir. Birden çok madde sorulduysa listesinden karar gelmeyen
 * madde adıyla ve nedeniyle yazar: öbürünün kararları onun yerine geçmez.
 */
function listeCumleleri({ liste, aranmayan, dagilimIstendi }: KapsamDurumu): string[] {
  if (liste === null) return [];
  const { maddeler, anilmayan, okunamayan, sonucsuz, usul, toplam, bakilan, aday, okunan, sinir, eksik, disarida, dustu } = liste;
  const cok = maddeler.length > 1;
  const suzgec = liste.suzgecli ? " ve süzgece uyan" : "";
  const sayilan = cok ? `kararlar ayrı ayrı sayılmış, toplamları ${sayiYaz(toplam)} (birden çoğunu anan karar her birinde sayılır)` : `${sayiYaz(toplam)} karar sayılmış`;
  const hepsiSonucsuz = bakilan === 0 && eksik.length === 0; // sonucu okunan karar olsaydı ya bakılır ya da türü eksik yazılırdı
  const secilen = hepsiSonucsuz
    ? "hiçbirinin sonucu okunamadığı için listeden karar alınmadı"
    : `her sonuç türünün en yenilerini bulmak için ${sayiYaz(bakilan)} tanesine bakıldı, ${cok ? "her maddede " : ""}her türden en çok ${sinir.turBasina} karar, ayrıca en çok ${sinir.ust} kurul kararı okundu (bu soruda ${okunan} karar${aday < sinir.toplam && disarida.length === 0 ? "" : `; listeden en çok ${sinir.toplam} karar alınır`})`;
  const disaridakiler = disarida.length === 0 ? "" : ` Bu sınır yüzünden hiç kararı alınmayan türler: ${disarida.join(", ")}.`;
  return [
    ...(toplam === 0 ? [] : [`Arşivde ${ananlar(maddeler)}${suzgec} ${sayilan}; ${secilen}.${disaridakiler}`]),
    ...(liste.sayilmayan === null || dagilimIstendi ? [] : [liste.sayilmayan]),
    ...(sonucsuz.length === 0 || hepsiSonucsuz ? [] : [`Hiçbirinin sonucu okunamadığı için ${ananlar(sonucsuz)}${suzgec} kararlar listeden alınmadı.`]),
    ...(anilmayan.length === 0 && (toplam > 0 || dustu !== null) ? [] : [`Sayılan arşiv kararları arasında ${ananlar(anilmayan)}${suzgec} karar bulunamadı; bu, karar olmadığını göstermez.`]),
    ...(eksik.length === 0 ? [] : [`Okuma sınırı yüzünden şu türlerin en yeni kararlarının hepsine bakılamadı: ${eksik.join(", ")}; bu türlerde karar olmadığı söylenemez.`]),
    ...(dustu === null ? [] : [`Karar listesi okunamadı (${nedenYaz(dustu)}): ${ananlar(okunamayan)} arşiv kararları eksik olabilir.`]),
    ...(usul.length === 0 ? [] : [`Usul maddesini anan kararların listesi tutulmaz (${usul.join(", ")}): onlar için yalnız aramalara bakıldı.`]),
    ...(aday > 0 ? [] : ["Madde listesinden karar gelmedi: bu yanıttaki kararlar yalnız aramalardan geldi."]),
    ...(liste.aramaYerine
      ? [`Arşivin kapsadığı dönem canlı kaynakta ayrıca aranmadı, arşivdeki madde listesi kullanıldı.${aranmayan === null ? "" : ` ${buyukBasla(donemYaz(aranmayan))} canlı kaynakta aranmadı: yil_bas ve yil_bit ile sorun.`}`]
      : []),
  ];
}

/** Eşlemenin süresi dolduysa soğuk D1 uyanıyor olabilir: sonraki sorunun eşlemesi yanıt bulur. Dolan okuma kotası ve D1 hatası için böyle denemez. */
const eslemeYenidenSorulur = ({ sogukDustu }: KapsamDurumu): boolean => sogukDustu === "zaman_asimi";

/** Arşivin iki kolu. İkisi birden düştüyse ve soğuktan karar gelmediyse tek cümledir. */
function arsivCumleleri(d: KapsamDurumu): string[] {
  if (d.sicakDustu === null || d.sogukDustu === null || d.sogukEslesen > 0 || listeden(d)) return [sicakCumlesi(d), sogukCumlesi(d)];
  const neden = [...new Set([d.sicakDustu, d.sogukDustu].map(nedenYaz))].join("; ");
  const yeniden = eslemeYenidenSorulur(d) ? " Birkaç saniye sonra yeniden sorun." : "";
  return d.sicakAday === 0
    ? [`Arşive bakılamadı: sıcak arşivde arama ve soğuk arşivde künye eşlemesi yapılamadı (${neden}); arşivdeki kararlar bu yanıtta yok.${yeniden}`]
    : [`Arşive eksik bakıldı: sıcak arşivdeki aramanın bir bölümü ve soğuk arşivde künye eşlemesi yapılamadı (${neden}); sıcak arşivden ${sicakSayisi(d)}.${yeniden}`];
}

function sogukCumlesi(d: KapsamDurumu): string {
  const kural = `Soğuk arşivin metninde arama yapılmaz: ${listeden(d) ? "madde listesindekiler dışında " : ""}oradan yalnız canlı aramada künyesi çıkan kararlar okunur`;
  const sayili = `${kural} (bu soruda ${d.sogukEslesen - (d.liste?.canlida ?? 0)} karar)`;
  if (d.sogukDustu === null) {
    return sogugaBakilamadi(d) ? `${kural}; canlı aramadan künye gelmediği için ${listeden(d) ? "o yolla" : "bu soruda"} soğuk arşive bakılamadı.` : `${sayili}.`;
  }
  const neden = nedenYaz(d.sogukDustu);
  const yeniden = eslemeYenidenSorulur(d) ? ": birkaç saniye sonra yeniden sorun" : "";
  return d.sogukEslesen === 0
    ? `${kural}; bu soruda künye eşlemesi yapılamadı (${neden}), o kararlar arşivde olabilir${yeniden}.`
    : `${sayili}; künyelerin bir bölümü eşlenemedi (${neden}), onlar arşivde olabilir${yeniden}.`;
}

function sicakCumlesi(d: KapsamDurumu): string {
  const { sicakAday, sicakDustu } = d;
  if (sicakDustu !== null && sicakAday === 0) return `Sıcak arşivde arama yapılamadı (${nedenYaz(sicakDustu)}); oradaki kararlar bu yanıtta yok.`;
  const geldi = `Arşivin metni aranabilen küçük bölümünden (sıcak arşiv) ${sicakSayisi(d)}`;
  return sicakDustu === null ? `${geldi}.` : `${geldi}; aramanın bir bölümü yapılamadı (${nedenYaz(sicakDustu)}), liste eksik olabilir.`;
}

/** `yalnız en yeni 100 künye alındı (4 Mart 2019 – 2 Kasım 2021 dönemi), daha eskilerine bakılmadı`: gelen künyelerin kapsadığı günler. */
const kesikSozu = ({ kunye, enEski }: Alinan, bit: string | undefined): string =>
  `yalnız en yeni ${kunye} künye alındı${enEski === null || bit === undefined ? "" : ` (${donemYaz({ bas: enEski, bit })})`}, daha eskilerine bakılmadı`;
const atlananSozu = (atlanan: number): string => `${atlanan} kararın künyesi okunamadı`;

/** Yeni aramada bildirilip künyesi gelmeyenler: 100 sınırının dışında kalanlar ve okunamayanlar. Daha eskilerin yolu, arama arşivin günlerine de baktıysa yazar. */
function canliEksikCumleleri(d: KapsamDurumu): string[] {
  const { canliEksik, canliDonem } = d;
  if (canliEksik === null) return [];
  const { kesik, atlanan, arsivde, enEski } = canliEksik;
  const soz = kesikSozu(canliEksik, canliDonem?.bit);
  return [
    ...(kesik ? [`${arsivde ? `Arşive eksik bakıldı: ${soz}` : buyukBasla(soz)}.`] : []),
    ...(kesik && arsivde && enEski !== null ? [eskilerinYolu(d, enEski, canliDonem?.bas ?? null)] : []),
    ...(atlanan === 0 ? [] : [`${atlananSozu(atlanan)}.`]),
  ];
}

/**
 * Süreyi aşan sınır günü okuması arkada biter ve saklanır, sonraki soru onu bulur (`aday.ts`: `sogukSonTarih`). Mahkemelerden biri başka nedenle okunamadıysa (dolan kota, D1 hatası) birkaç saniyede düzeleceği
 * söylenmez.
 */
const gunYenidenSorulur = ({ arsivAramasiDustu, sonTarihDustu }: KapsamDurumu): boolean =>
  arsivAramasiDustu === "son_tarih_okunamadi" && Object.values(sonTarihDustu).every((neden) => neden === null || neden === "zaman_asimi");

/** Canlı kaynaktaki bir ya da iki arama. Bildirilen toplam yeni aramanındır ve dönemiyle yazılır. */
function canliCumleleri(d: KapsamDurumu): string[] {
  const { canliToplam, canliDonem, canliDustu, arsivAramasi, arsivAramasiDustu } = d;
  const donem = canliDonem === null ? "bu arama" : donemYaz(canliDonem);
  const oneri = canliDustu !== null && kararAraYapabilir(canliDustu) ? kararAraOnerisi(d, canliDonem) : null;
  if (canliDustu !== null && (!arsivAramasi || arsivAramasiDustu === canliDustu))
    return [`${aramaDususu("Canlı arama", canliDustu)}; yeni kararlar${d.liste?.aramaYerine === true ? "" : " ve soğuk arşivdekiler"} eksik olabilir.${oneri === null ? "" : ` ${buyukBasla(donem)} için ${oneri}.`}`];
  const ilk =
    canliToplam !== null
      ? [`Canlı kaynak ${donem} için ${canliToplam} karar bildirdi; bu, kaynağın kendi toplamıdır, okunan karar sayısı değildir.`, ...canliEksikCumleleri(d)].join(" ")
      : canliDustu === null
        ? "Canlı arama toplam sayı vermedi."
        : `${aramaDususu("Yeni kararların canlı araması", canliDustu)}: ${donem} şimdi aranamadı, o dönemde karar olabilir${oneri === null ? "" : `; onlar için ${oneri}`}.`;
  if (!arsivAramasi) return [ilk];
  return [ilk, arsivAramasiDustu === null ? arsivAramasiCumlesi(d) : `${aramaDususu("Soğuk arşivin kapsadığı dönem için canlı arama", arsivAramasiDustu)}; o dönemin kararları eksik olabilir${gunYenidenSorulur(d) ? ": birkaç saniye sonra yeniden sorun" : ""}.`];
}

/** Kaynağın arşiv dönemi için bildirdiği toplam ve gelen künyeler. Hepsi gelmediyse «dönem arandı» sözü bütün arşive bakılmış gibi okunmasın. */
function alinanCumlesi(d: KapsamDurumu): string[] {
  if (d.arsivDonemi === null) return [];
  const { toplam, kunye, enEski, kesik, atlanan, bas, bit } = d.arsivDonemi;
  if (kesik) {
    const yol = enEski === null ? [] : [eskilerinYolu(d, enEski, bas)];
    return [`Arşive eksik bakıldı: kaynak ${toplam} karar bildirdi, ${kesikSozu(d.arsivDonemi, bit)}.`, ...yol, ...(atlanan === 0 ? [] : [`${atlananSozu(atlanan)}.`])];
  }
  const okunamadi = atlanan === 0 ? "" : `; ${atlananSozu(atlanan)}`;
  return [kunye === 0 ? "Kaynak karar bildirmedi." : `Kaynak ${toplam} karar bildirdi, ${kunye} künye alındı${enEski === null ? "" : ` (en eskisi ${tarihYaz(enEski)})`}${okunamadi}.`];
}

/** Hangi mahkemelerin hangi güne kadar arandığı, kaç künye geldiği, arada neyin aranmadığı ve onun nasıl sorulacağı. */
function arsivAramasiCumlesi(d: KapsamDurumu): string {
  const { arsivDonemi, aranmayan, danistayArsivi } = d;
  const sonrasi = d.sogukSonTarih.danistay?.sonrasi === 0 ? "yoktur" : "çok azdır"; // en yeni kararın gününü `arsivTarihiCumlesi` yazar
  const aranan = arsivDonemi === null ? "" : ` (${arsivDonemi.mahkemeler}, ${arsivDonemi.bas === null ? `${tarihYaz(arsivDonemi.bit)} tarihine kadar` : donemYaz(arsivDonemi)})`;
  return [
    `Soğuk arşivin kapsadığı dönem canlı kaynakta ayrıca arandı${aranan}.`,
    ...alinanCumlesi(d),
    ...(aranmayan === null ? [] : [`${donemYaz(aranmayan)} aranmadı: yil_bas ve yil_bit ile sorun.`]),
    ...(danistayArsivi === null ? [] : [`${tarihYaz(danistayArsivi)} tarihine kadarki Danıştay kararları için daire alanına Danıştay yazın; sonrası arşivde ${sonrasi}.`]),
  ].join(" ");
}

/** Arşivdeki en yeni kararlar. Sınır gününden sonrası seyrekse günü ve karar sayısı da yazar: yoksa arşiv en yeni karara kadar dolu sanılırdı. */
function arsivTarihiCumlesi({ sogukSonTarih: { yargitay, danistay }, sonTarihDustu }: KapsamDurumu): string {
  const yaz = (ad: string, son: ArsivSonu | null, dustu: string | null): string =>
    son !== null ? `en yeni ${ad} kararı ${tarihYaz(son.enYeni)} tarihlidir` : dustu !== null ? `en yeni ${ad} kararının tarihi okunamadı (${nedenYaz(dustu)})` : `yüklü ${ad} kararı yok`;
  const tarihler =
    yargitay !== null && danistay !== null
      ? `en yeni Yargıtay kararı ${tarihYaz(yargitay.enYeni)}, en yeni Danıştay kararı ${tarihYaz(danistay.enYeni)} tarihlidir`
      : `${yaz("Yargıtay", yargitay, sonTarihDustu.yargitay)}, ${yaz("Danıştay", danistay, sonTarihDustu.danistay)}`;
  const seyrek = ([["Yargıtay", yargitay], ["Danıştay", danistay]] as const).flatMap(([ad, son]) =>
    son === null || son.sonrasi === 0 ? [] : [`${ad} arşivinde ${tarihYaz(son.sinir)} tarihinden sonra yalnız ${son.sonrasi} karar vardır`],
  );
  const arsivBos = [yargitay, danistay, sonTarihDustu.yargitay, sonTarihDustu.danistay].every((x) => x === null);
  return `Soğuk arşivde ${tarihler}${seyrek.length === 0 ? "" : ` (${seyrek.join(", ")})`}; ${arsivBos ? "karar" : "daha yeni kararın"} metni yalnız sıcak arşivden ya da tek bir canlı istekle okunabilir.`;
}

/** Boşluk konunun yazımından geliyor olabilir: ne yazılacağı. Öneri aramayı daraltmaz: tırnak sözcükleri yan yana arattığı, eklenen her sözcük zorunlu olduğu için önerilmez. */
const yazimOnerisi = ({ konuVar, konuTirnakli, tekSoz, konuKisa, kisaKonu }: KapsamDurumu): string =>
  !konuVar
    ? "Yeniden denemek için konu alanına 2–4 sözcük yazın (örn. tahliye taahhüdü)."
    : konuTirnakli
      ? "Tırnaklı söz metinde yan yana aranır: tırnağı kaldırarak yeniden sorun."
      : tekSoz
        ? "Eş anlamlı aranmaz: yazımı denetleyin ya da başka sözcükle yeniden sorun."
        : konuKisa
          ? "Sözcüklerin hepsi zorunlu aranır, eş anlamlısı aranmaz: başka sözcükle yeniden sorun."
          : `Bütün sözcükler zorunlu arandığı için uzun ya da yazımı hatalı konu boş döner: konuyu en çok 2–4 sözcükle ya da başka sözcüklerle yeniden yazın (örn. ${kisaKonu ?? "tahliye taahhüdü"}).`;

/** Süzgecin kararı saymama nedeni. */
export const elemeNedeni = ({ yalnizMadde, dislamaVar, tekSoz }: Pick<KapsamDurumu, "yalnizMadde" | "dislamaVar" | "tekSoz">): string =>
  yalnizMadde
    ? "istenen madde metinde kendi kanunuyla birlikte okunamadı"
    : `${tekSoz ? "konu metinde geçmiyor" : "metinde konunun bütün sözcükleri bir arada geçmiyor"}${dislamaVar ? " ya da dışlanan sözcük geçiyor" : ""}`;

/** Boş kalan soru hangi sözle yeniden sorulur. `konu`: aranan sözcükler (dışlananlar ve tırnaklar olmadan), yalnız madde sorulduysa `null`. Kısa konuda sözü mevzuat verir: kanunun terimi kararda da geçer. */
export const konuYolu = (konu: string | null, konuKisa: boolean, oneri: KisaKonu | null): string =>
  konu === null
    ? "konu alanına 2–3 sözcük yazarak yeniden sorun"
    : konuKisa
      ? `mevzuat_ara ${JSON.stringify({ ifade: konu })} ile kanundaki sözü ve maddeyi bulup konu ya da maddeler alanıyla yeniden sorun`
      : oneri === null
        ? "konuyu gerekçede geçecek 2–3 sözcükle yeniden sorun"
        : `konunun bütün sözcükleri gerekçenin tek cümlesinde aranır; daha kısa konuyla yeniden sorun (örn. konu: ${JSON.stringify(oneri.konu)}${oneri.atilan.length === 0 ? "" : `; gelen kararda atılan sözcükleri ayrıca arayın: ${oneri.atilan.join(", ")}`})`;

/**
 * Ana liste boş kaldığında yapılacak olan. `kararAra`: `karar_ara` çağrısı; kaynak kendi sınırını koyduysa `null` (`karar_ara` da düşer). `gruplanmaz`: yalnız ilgisi ölçülmeyen bir mahkeme soruldu;
 * konuyu başka sözcükle yazmak orada bir şey değiştirmez. `sonucu_okunamadi`: kararlar var, sonuçları metinden okunmalı. `danistay`: okunanların çoğu Danıştay kararıdır; konuyu kısaltmak da listeyi doldurmaz.
 * `yol`: `konuYolu`.
 */
export function sonrakiAdim(kararAra: string | null, durum: "gruplanmaz" | "sonucu_okunamadi" | "danistay" | null, yol: string): string {
  if (durum === "sonucu_okunamadi" && kararAra !== null) return `sonraki adım: kararları bulmak için ${kararAra}, sonuçlarını karar_getir ile metinden okuyun`;
  if (durum === "danistay" && kararAra !== null) return `sonraki adım: okunan kararların çoğu Danıştay kararıdır, ana listeye girmez; ${kararAra} ile arayıp karar_getir ile metinlerini okuyun`;
  return `sonraki adım: ${durum === "gruplanmaz" ? "sorulan mahkemenin kararları ana listeye girmez, aynı konuyu mahkeme yazmadan sorun" : yol}${kararAra === null ? "" : ` ya da bütün künyeler için ${kararAra}`}`;
}

/** Gelen ama sayılmayan kararlar. Hepsi elendiyse konunun yazımı önerilir: kaynak da karar bulmamıştır ya da canlıdan gelenlerde konunun sözcükleri dağınıktır. */
function elenenCumlesi(d: KapsamDurumu): string | null {
  if (d.elenen === 0) return null;
  const hepsi = sayilan(d) === 0 && (d.gosterilmeyen?.toplam ?? 0) === 0;
  const canlidanElenen = d.konuVar && d.elenen > d.sicakElenen;
  const oneri = hepsi && !kolDustu(d) && (canlidanElenen || (d.canliToplam === 0 && d.canliKunye === 0));
  return `Metni okunan ${d.elenen} karar${hepsi ? "ın hiçbiri" : ""} sayılmadı: ${elemeNedeni(d)}.${oneri ? ` ${yazimOnerisi(d)}` : ""}`;
}

/** Arandı ve bulunamadı. Kollardan biri yanıt vermediyse yanlıştır: boşluk o zaman konunun yazımından gelmiyor olabilir. */
const adayYok = (d: KapsamDurumu): boolean => !kolDustu(d) && !listeden(d) && d.sicakAday === 0 && d.sogukEslesen === 0 && d.canliToplam === 0 && d.canliKunye === 0;

/** Arşivin bakılmayan yeri varsa boşluk yokluk sayılmaz: soğuk arşiv de canlı aramaya bağlıdır. */
function eksikCumlesi(d: KapsamDurumu): string | null {
  if (!arsivEksik(d)) return null;
  if (d.sicakAday + d.sogukEslesen === 0 && !listeden(d) && d.sicakDustu !== null && (d.sogukDustu !== null || sogugaBakilamadi(d))) return "Arşive bakılamadığı için bu yanıt, arşivde ilgili karar olmadığını göstermez.";
  const arsivden = d.sicakAday - d.sicakElenen + d.sogukEslesen - d.sogukElenen + (d.liste?.okunan ?? 0); // arşivden karar gösterildiyse «başka»; gösterilenlerin konuyla ilgili olduğu söylenmez
  return `Arşive eksik bakıldığı için bu yanıt, arşivde ${arsivden > 0 && sayilan(d) > 0 ? "başka" : "ilgili"} karar olmadığını göstermez.`;
}

/** Mahkeme ya da daire süzgecini ajan yazmadı, konudaki addan kuruldu (`konuyuSadelestir`). */
export const konuSuzgeciCumlesi = (ad: string): string => `Süzgeç konudan kuruldu: yalnız ${ad} kararlarına bakıldı.`;

/** OpenAIRE künyesi listelenince yazılır: lisansı (CC BY) kaynağın anılmasını ister. */
export const OPENAIRE_ATFI = "Künyelerin bir kısmı OpenAIRE Graph'tandır (CC BY)";

/** Payların kaynağı: docs/olcum/2026-12-26-konu-yeri-etiketi.md. */
const KONU_YERI_SOZU =
  "Gruplara yalnız konusu mahkemenin kendi gerekçesinde ya da hükmünde geçen Yargıtay dairesi kararları girer; konu_alintisi oradaki cümledir, baştan atlanan yer «…» ile görünür (konu_yeri degerlendirme: yan yana; belirsiz: aynı cümlede ama dağınık). Bu, konunun çözüldüğünü ya da hangi tarafın desteklendiğini göstermez. " +
  "Yanılabilir: 26 Aralık 2026 kör okumasında hukuk dairelerinin 60 degerlendirme etiketinin 2'si, ceza dairelerinin 20'sinin 2'si yanlıştı; karara dayanmadan önce karar_getir ile metnini okuyun.";
const KONU_YERI_OKUNMAYANLAR =
  "İlgisi ölçülmeyen kararlar gruplara girmez; toplam en çok 3 tanesi ust_kararlar ve olculmeyen_kararlar bölümlerindedir, nedenini konu_yeri_nedeni yazar: Danıştay kör okumada ölçütü tutmadı (20 etiketin 3'ü yanlıştı), genel kurullar ve başka mahkemeler ölçülmedi.";

/** Neye bakıldığı. */
export function kapsamCumleleri(d: KapsamDurumu): string[] {
  if (!d.kararlarIstendi) return ["Karar araması istenmedi: bu soruda karar aranmadı ve okunmadı."];
  const c: string[] = [];
  const mahkeme = mahkemeCumlesi(d);
  const sonuc = sonucCumlesi(d);
  if (mahkeme?.basta === true) c.push(mahkeme.cumle);
  if (d.anaBos !== null) c.push(`Ana liste (sonuc_gruplari) boş: konusu mahkemenin kendi gerekçesinde geçen ${d.anaBos.okunamayan > 0 ? `${d.anaBos.okunamayan} Yargıtay dairesi kararı var, hiçbirinin sonucu okunamadı` : "Yargıtay dairesi kararı bulunamadı"}. İlgisi ölçülmeyen kararlar onun yerini tutmaz. ${buyukBasla(d.anaBos.adim)}.`);
  if (sonuc !== null) c.push(sonuc);
  if (mahkeme?.basta === false) c.push(mahkeme.cumle);
  const eksikMahkeme = eksikMahkemeCumlesi(d);
  if (eksikMahkeme !== null) c.push(eksikMahkeme);
  if (d.sorulanMahkeme !== null) c.push(`Daire alanındaki «${d.sorulanMahkeme}» mahkeme adı sayıldı: yalnız ${d.sorulanMahkeme} kararları arandı, daire süzgeci uygulanmadı.`);
  if (adayYok(d)) c.push(`Aday karar çıkmadı. ${yazimOnerisi(d)}`);
  const elenen = elenenCumlesi(d);
  if (elenen !== null) c.push(elenen);
  const { soz = null, disinda = 0 } = d.gosterilmeyen ?? {};
  if (soz !== null) c.push(`${buyukBasla(soz)}. Gösterilmemesi ilgisiz demek değildir${disinda > 0 ? ": kısa onama, alt mahkemenin gerekçesini yinelemez" : ""}.`);
  if (d.yerVar) c.push(KONU_YERI_SOZU);
  if (d.nedenliVar) c.push(KONU_YERI_OKUNMAYANLAR);
  c.push(...listeCumleleri(d));
  if (d.yalnizMadde)
    c.push(
      listeden(d)
        ? "Konu verilmediği için canlı aramada ve sıcak arşivde kanunun adı ve madde numarası konu gibi arandı; maddeyi başka yazımla anan kararlar bu aramalardan gelmemiş olabilir."
        : "Konu verilmediği için kanunun adı ve madde numarası konu gibi arandı; maddeyi başka yazımla anan kararlar gelmemiş olabilir.",
    );
  c.push(...arsivCumleleri(d));
  c.push(arsivTarihiCumlesi(d));
  c.push(...canliCumleleri(d));
  c.push("Son iki ayın kararları kaynakta eksik yayımlanmış olabilir.");
  c.push(`Canlı arama yalnız Yargıtay ve Danıştay kararlarını kapsar; ${listeden(d) ? "Anayasa Mahkemesi kararları canlı aramada yoktur, yalnız arşivden gelir" : "Anayasa Mahkemesi kararları yalnız sıcak arşivden gelir"}.`);
  if (d.metinSiniri) c.push("Okuma sınırı ya da süre yüzünden adayların bir bölümünün metni okunmadı; onlar sayılara girmez.");
  if (d.ilkDerece > 0) c.push(`İlk derece kararları gruplara ve okunan karar sayısına girmez, ayrı sayılır (bu soruda ${d.ilkDerece} karar).`);
  return c;
}

/** Konu süzgeci ve eleme sözcüklere bakar (`suzgec.ts`, `bolum.ts`). Eleme yokken gösterilenlerin yarısı ilgisizdi (docs/olcum/2026-12-25-karsi-gorus-sinavi.md); elemeli hâlin sınavı ayrıca yazılır. */
const SOZCUKLE_SECILDI =
  "Kararlar metindeki sözcüklerle seçildi, ilgileri doğrulanmadı; aralarında konuyla ilgisiz olanlar bulunabilir: dayanak göstermeden önce karar_getir ile metni okuyun.";

/** Yanıttan çıkarılamayacak olan. En önemlisi baştadır: istemci uzun yanıtın sonunu kesebilir. */
export function soylenemeyenCumleleri(d: KapsamDurumu): string[] {
  const c: string[] = [];
  if (d.kararlarIstendi) {
    if (d.konuVar && d.gosterilen) c.push(SOZCUKLE_SECILDI);
    c.push("Bu kararların aynı hukuki soruyu çözdüğü doğrulanmadı; sonuç farkı olay farkından doğmuş olabilir.");
    c.push("Sayılar yalnız metni okunan kararlar içindir: bütün kararların oranı değildir, bir davanın nasıl sonuçlanacağını göstermez.");
    if ((d.liste?.okunan ?? 0) > 0) c.push(`Madde listesindeki kararlar her sonuç türünden en yeniler alınarak seçildi: gruplardaki karar sayıları türlerin payını göstermez; sayılar için ${d.dagilimIstendi ? "dagilim bölümüne bakın" : DAGILIM_ISTE}.`);
    if (d.turSayisi < 2) c.push("Yanıtta ikinci bir sonuç türü görünmemesi, farklı sonuçlu karar olmadığını göstermez.");
    const eksik = eksikCumlesi(d);
    if (eksik !== null) c.push(eksik);
    if (d.aranmayan !== null && !d.arsivAramasi) c.push(`Canlı kaynakta ${donemYaz(d.aranmayan)} aranmadığı için bu yanıt, o dönemde karar olmadığını göstermez.`);
    if (d.canliDustu !== null) c.push(`${d.canliDonem === null ? "Yeni kararlar" : buyukBasla(donemYaz(d.canliDonem))} canlı kaynakta aranamadığı için bu yanıt, o dönemde yeni karar olmadığını göstermez.`);
    if (d.kesikOzet) c.push("Özeti kesik («; …») kararlarda ikinci bir hüküm gizli olabilir; metni okuyun.");
    if (d.karmaVar) c.push("Sonuç türü «karma» birden çok farklı sonucu anlatır (örn. kısmen onama ve kısmen bozma, bozup davayı bitirme, kısmen iptal); hangisi olduğunu hüküm özetinden okuyun, özet yetmezse metni okuyun.");
  } else c.push("Karar aranmadığı için bu yanıt, farklı sonuçlu karar olup olmadığını göstermez.");
  if (d.istisnaBakildi) c.push(`Maddenin istisnaları yalnız belirli sözlerle («ancak», «şu kadar ki», «saklıdır», «uygulanmaz», «hariç», «dışında») aranır ve madde başına en çok ${ISTISNA_CUMLE_AZAMI} cümle yazılır; burada yazmayan istisna olabilir, maddenin tam metnini okuyun.`);
  return c;
}
