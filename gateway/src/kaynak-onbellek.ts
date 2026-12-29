// Kaynak yanıtı önbelleği (Tur 5 Ö): aynı gün okunmuş mevzuat Bedesten'den yeniden istenmez. Neden (canlı ölçüm, 2026-12-23): az önce okunmuş kanunun ikinci maddesi de 5–10 sn sürüyordu, dokuz ayrı
// kanunluk `kunye_dogrula` 50 sn'ye sığmıyor ve ikinci çağrıda baştan başlıyordu.
//
// Yer tek çağrı katmanıdır (`federasyon.ts: tekCagri`). Depo `KUNYE_KV`dir, ad alanı `y<sürüm>:`; öbür ad alanları `kunye-onbellek.ts`tedir.
//   y4:<cagriAnahtari özeti> → yanıtın kendisi (JSON), metaveri `{ y: <alınma anı, unix saniye> }`
//   Bu kurumlarda özete manifestteki `genel_adaptor` ayarı da girer (`federasyon.ts: onbellekAnahtari`): ayar değişince eski yanıt okunmaz, sürüm artırmak gerekmez.
// İstek (sorgu metni, numara) anahtarda ve günlükte görünmez. Ömür 12 saattir; okurken alınma anı ayrıca denetlenir.
//
// KURAL: önbellekteki yanıt yalnız içinde DURAN şeye kanıttır. Aranan (kanun, madde, gerekçe kaydı) orada yoksa sonuç söylenmez, önbellekten gelen parçalar aynı istekte bir kez canlıdan alınır
// (`canlidan`): kanun arada değişmiş olabilir. Bunu kullanan araç yapar (`mevzuatGetirZarfi`, `kunye-dogrula.ts: kanunDogrula`). "Mülga" da yokluktur (yürürlükte kaydı kalmamış): o da canlıdan söylenir.
// KV'nin yayılma gecikmesi bu yüzden zararsızdır: geç görünen kayıt fazladan bir canlı istektir, eski kayıt alınma anını taşır.
// Yönetmelik ve tebliğin mevzuat.gov.tr metni de saklanır (Tur 26; `guncel-metin.ts`): kovası Resmî Gazete ile ortaktır ve engelde yarım saat kapanır, aynı yönetmeliğin on maddesi siteye bir istek olmalıdır. Kanunun
// oradaki yedek metni saklanmaz.
// Liste okunan kurumlar (Tur 13 ve 17, `kurumlar.ts: LISTE_KURUMLARI`): okunan liste sayfası ve belge metni de aynı süreyle durur (uzun bülten sayfa sayfa okunur). Kuralları ayrıdır (`saklananIstekMi`, `saklanabilirMi`); KVKK saklanmaz.
// Bunlarda alınma anını kimlik zinciri kendisi yazar (`federasyon.ts: kurumMetniGetir`).
// Resmî veri kaynakları (Tur 18, manifestte `veri` bloğu): listenin sayfası ve belge aynı kurallarla durur, metin araması durmaz; özete `veri` bloğu da girer.
// Bilinen sınır: kayıt alındıktan sonra kaldırılan ya da metni değişen madde, yürürlükten kalkan kanun ve aynı numarayı alan ikinci kanun en çok 12 saat eski hâliyle görünür; yanıt alınma anını yazar.
//
// Dolu bir liste de eksik olabilir (kaynak az önce engelledi, kanaryası bozuk, sayfa kesik). Böyle bir liste saklanmaz: okuyan onu tam sanırdı (numarayı taşıyan ikinci kanunu görmez, `eslesme_belirsiz` düşmezdi).
// Saklanan liste, canlı yolun kesin saydığıdır (`kunye-dogrula.ts: parcaKesinMi`; koşullar: `saklanabilirMi` ve `federasyon.ts: tekCagri`). Kesinliği alındığı ana aittir: sonraki engel onu eksiltmez.
//
// Sürüm (`YANIT_SURUMU`): aynı kaynak yanıtından BAŞKA içerik çıkaran her değişiklik artırır: `adaptorler/bedesten-mevzuat.ts`, `mevzuat-gov.ts` (`metinGetir`), `bedesten-ortak.ts` (`belgeCoz`), HTML → metin ve PDF → metin dönüşümü (`kaynak/html.ts`, `kaynak/pdf.ts`) ve
// `tipler.ts`teki `Belge`, `MevzuatKunye`, `MaddeDugumu` alanları; liste okunan kurumlarda `adaptorler/liste-belge.ts` ile kurumun kendi dosyası (`reklam.ts` … `yuksekogretim.ts`), `kaynak/genelge.ts`, bülteni bölen ve kişi adını eleyen işlevler (`kaynak/{kapali-sozluk,karar-suzgeci,karar-sayilari,tihek-karari,reklam-bulteni,spk-bulteni,rekabet-karari}.ts`),
// `kaynak/bulten.ts`, belge okuma (`kaynak/{docx,belge-metni}.ts`), damga ve numara gizleme (`kaynak/gizlilik.ts`), kimliği ve `tr://` adresini üreten `kurumlar.ts` ve `KurumBelgesi`, `ResmiVeri` alanları. Artırılmazsa düzeltme 12 saate kadar eski metinle görünmez. Beş işlemin ve üç kurumun örnek çıktısını test kilitler (`kaynak-onbellek.test.ts`: `YANIT_SURUMU`).

import { maddeBasliklari } from "./araclar/madde-ayikla";
import type { Env } from "./env";
import type { TekSonuc } from "./federasyon";
import { GOVDE_RESIM_UYARISI } from "./govde-resim";
import { guncelTutulmuyorMu } from "./guncel-metin";
import { listeKurumuMu } from "./kurumlar";
import { listeBilgisiMi } from "./liste-bilgisi";
import { istanbulZamani, type AramaSonucu, type Belge, type Sonuc } from "./tipler";

export const YANIT_SURUMU = 8;
export const YANIT_OMRU_SN = 12 * 3600;
/**
 * Bundan uzun kayıt yazılmaz. En kötü hâlde (karakter başına 3 bayt) 12 MiB eder: KV değer sınırının (25 MiB) altında. ÖLÇÜLDÜ (1.182 metin, 2026-12-23): en büyüğü 6102, 0,92 MiB; 5510 0,66, 213 0,51, 193 0,33;
 * ortalama 30 KB.
 */
export const YANIT_AZAMI_KARAKTER = 4 * 1024 * 1024;
/** KV okuması en çok bu kadar beklenir, sonra canlıya gidilir. */
export const YANIT_OKUMA_MS = 1_000;

/**
 * Bir aracın bir isteği boyunca önbellek (`FederasyonBaglami.yanitOnbellegi`). Bağlamda yoksa önbellek ne okunur ne yazılır: yanıtın alınma anını söylemeyen araç onu açmaz.
 */
export type YanitOnbellegi = {
  /** `false`: hiçbir parça önbellekten okunmaz (canlı yanıt yine yazılır). */
  readonly oku: boolean;
  /** Önbellekten gelen parçaların en eskisinin alınma anı (ms); hiçbiri gelmediyse `null`. */
  enEski: number | null;
  /**
   * İsteğin bütün geçişlerinde ortak. `kvKapali`: KV hata verdi ya da süresinde yanıtlamadı, bir daha beklenmez. `canli`: canlıdan gelen yanıtlar (hata da), canlı geçişte yeniden istenmez.
   * `yanitsizlar`: süresinde yanıt vermeyen isteğe bağlı kaynaklar, aynı istekte bir daha sorulmaz (`araclar/mevzuat.ts` `govMetniIste`).
   */
  readonly istek: { kvKapali: boolean; canli: Map<string, TekSonuc>; yanitsizlar: Set<string> };
};

/** `ust`: aynı isteğin öbür bölümü (`kunye_dogrula`da her kanun ayrı bölümdür); KV'nin yavaşlığı bir kez beklenir. */
export const yanitOnbellegi = (ust?: YanitOnbellegi): YanitOnbellegi => ({ oku: true, enEski: null, istek: ust?.istek ?? { kvKapali: false, canli: new Map(), yanitsizlar: new Set() } });
/** İkinci geçiş: önbellekten gelen parçalar canlıdan alınır, canlıdan gelmiş olanlar yeniden istenmez. */
export const canlidan = (onceki: YanitOnbellegi): YanitOnbellegi => ({ ...onceki, oku: false, enEski: null });

/** Yalnız kaynağın verdiği kimlikle istenen mevzuat okumaları. */
const KIMLIKLE_OKUNANLAR: ReadonlySet<string> = new Set(["mevzuat_metni", "madde_agaci", "madde_getir", "gerekce_getir"]);
/** `mevzuat_ara` yalnız bu alanlarla (numarayla) istenmişse saklanır; ad ya da içerik araması saklanmaz. */
const NUMARA_ARAMASI: ReadonlySet<string> = new Set(["mevzuat_no", "turler", "sayfa", "boyut"]);
/** Üç kurumda `ara` yalnız bu alanlarla (listenin bir sayfası) istenmişse saklanır; metin, başlık ya da numara araması saklanmaz. */
const LISTE_SAYFASI: ReadonlySet<string> = new Set(["yil", "sayfa", "bolum"]);
/** Üç kurumun listesini eksik göstermeyen uyarılar: sayfa listenin bir parçasıdır; aynı numarayı taşıyan satırların hepsi listededir. */
const LISTE_UYARILARI: ReadonlySet<string> = new Set(["sonuc_tavani_kesildi", "eslesme_belirsiz"]);

/** Notlarda alınma anı (İstanbul): `23.12.2026 05:41 tarihinde alındı`. */
export function alinmaYaz(ms: number): string {
  const zaman = istanbulZamani(ms);
  return `${zaman.slice(0, 10).split("-").reverse().join(".")} ${zaman.slice(11, 16)} tarihinde alındı`;
}

/** `veriKaynagi`: manifestinde `veri` bloğu var (`resmi-veri/kaynaklar.ts`). */
export function saklananIstekMi(kaynak: string, islem: string, govde: Readonly<Record<string, unknown>>, veriKaynagi = false): boolean {
  if (veriKaynagi) return islem === "getir" || (islem === "ara" && govde["metin"] === undefined);
  if (listeKurumuMu(kaynak)) return islem === "getir" || (islem === "ara" && Object.keys(govde).every((alan) => LISTE_SAYFASI.has(alan)));
  if (kaynak === "mevzuat_gov") return islem === "metin" && guncelTutulmuyorMu({ tur: String(govde["tur"]) });
  if (kaynak !== "bedesten") return false;
  if (islem === "mevzuat_ara") return typeof govde["mevzuat_no"] === "string" && Object.keys(govde).every((alan) => NUMARA_ARAMASI.has(alan));
  return KIMLIKLE_OKUNANLAR.has(islem);
}

/** Yanıtın sağlığını değil içeriğini anlatan uyarılar: canlıdan gelse de aynıları düşer. Bunların dışındaki her uyarı (bilinmeyen de) yanıtı saklanmaz yapar. */
const ICERIK_UYARILARI: ReadonlySet<string> = new Set(["tertip_bilinmiyor", "tr_uri_uretilemedi"]);

/** Belgenin kendisinden gelen uyarılar: bir sayfası resim olabilir; kendi numarası okunamadı. */
const BELGE_UYARILARI: ReadonlySet<string> = new Set([GOVDE_RESIM_UYARISI, "kimlik_dogrulanamadi"]);

/** Tebliğin maddesi olmayabilir: mevzuat.gov.tr'nin maddesiz sayfası bundan uzunsa metindir ve saklanır, kısaysa engel ya da hata sayfası olabilir ve her seferinde yeniden istenir. */
const MADDESIZ_METIN_ESIGI = 5_000;

const numaraliDugumVar = (ogeler: readonly Sonuc[]): boolean => ogeler.some((o) => o.tip === "madde_dugumu" && (o.madde_no !== null || numaraliDugumVar(o.cocuklar)));

/**
 * Dolu ve sağlıklı yanıt mı? Yazarken de okurken de sorulur: boş, kesik ya da biçimi kaymış yanıt önbellekten asla gelmez. Metni boş belge buraya gelmez (`tekCagri` onu hata sayar). Madde başlığı olmayan mevzuat metni
 * bozuk gelmiş olabilir, saklanmaz: gerçekten başlıksız olan her seferinde canlıdan istenir (mevzuat.gov.tr'de uzunsa saklanır: `MADDESIZ_METIN_ESIGI`). ÖLÇÜLDÜ: başlık taraması 0,95 milyon karakterde 6–13 ms.
 * Liste okunan kurumlarda belge uyarısızsa ya da yalnız `BELGE_UYARILARI`nı taşıyorsa saklanır: o uyarı belgenin kendisindendir, yeniden indirmek sonucu değiştirmez, metinle birlikte durur (saklanmasaydı yarım kalan
 * konu taraması yinelenince hep aynı bültenden başlar, uzun belgenin her sayfası yeniden indirilirdi). Liste bir sayfadır, `toplam`ı ögelerinden büyük olabilir ve yalnız `LISTE_UYARILARI`nı ve `liste-bilgisi.ts`in bilgilerini taşıyabilir.
 * Resmî veri kaynağında (`veriKaynagi`) kurallar aynıdır.
 */
export function saklanabilirMi(kaynak: string, islem: string, veri: AramaSonucu | Belge, veriKaynagi = false): boolean {
  if (veriKaynagi || listeKurumuMu(kaynak)) return "metin" in veri ? veri.uyarilar.every((u) => BELGE_UYARILARI.has(u)) : veri.ogeler.length > 0 && veri.uyarilar.every((u) => LISTE_UYARILARI.has(u) || listeBilgisiMi(u));
  if (!veri.uyarilar.every((u) => ICERIK_UYARILARI.has(u))) return false;
  if ("metin" in veri) return (islem !== "mevzuat_metni" && islem !== "metin") || maddeBasliklari(veri.metin)?.length !== 0 || (islem === "metin" && veri.metin.length >= MADDESIZ_METIN_ESIGI);
  return veri.toplam === veri.ogeler.length && (islem === "madde_agaci" ? numaraliDugumVar(veri.ogeler) : veri.ogeler.length > 0);
}

type YanitKV = Pick<Env, "KUNYE_KV">;
const kvAnahtari = (ozet: string): string => `y${YANIT_SURUMU}:${ozet}`;

/** Saklı yanıt ve alınma anı (ms); yoksa, 12 saatten eskiyse ya da zamanı gelecekteyse `null`. İçeriğini çağıran doğrular. KV hatası ve JSON olmayan kayıt fırlatır. */
export async function yanitOku(env: YanitKV, ozet: string, simdi: number): Promise<{ veri: unknown; alinma: number } | null> {
  const { value, metadata } = await env.KUNYE_KV.getWithMetadata<{ y?: unknown }>(kvAnahtari(ozet));
  const y = metadata?.y;
  if (value === null || typeof y !== "number") return null;
  const yas = simdi / 1000 - y;
  if (yas < 0 || yas > YANIT_OMRU_SN) return null;
  return { veri: JSON.parse(value) as unknown, alinma: y * 1000 };
}

/** Yanıtı yazar; çok büyükse yazmaz. Ham bayt saklanmaz (özeti kalır): önbellekten gelen belge ham arşive de gitmez. KV hatası yayılır. */
export async function yanitYaz(env: YanitKV, ozet: string, veri: AramaSonucu | Belge, alinma: number): Promise<void> {
  const deger = JSON.stringify("metin" in veri ? { ...veri, ham_b64: null } : veri);
  if (deger.length > YANIT_AZAMI_KARAKTER) return;
  await env.KUNYE_KV.put(kvAnahtari(ozet), deger, { expirationTtl: YANIT_OMRU_SN, metadata: { y: Math.floor(alinma / 1000) } });
}
