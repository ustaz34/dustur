// `kaynak_saglik` (Task 17): kaynakların sağlık özeti. Kaynaklara İSTEK ATMAZ (yalnız bekçilerin `durum()` değerini okur).
//
// --- Görünüm (`kaynak` alanı) -----------------------------------------------------------------------------------------------------
//   yazılmazsa   yalnız sorunlu kaynaklar (`saglik` `saglikli` değil) ve kanıtsızlar (`kanarya_yok`, `kanarya_eski`), ardından arşiv ögesi. Etkin olmayan kaynak (`aktif_degil`) sorunlu sayılmaz.
//                İkisinin de sayısı nottadır: listede olmayan kaynak sessizce kaybolmaz. `kaynaklar_durumu` da yalnız dönen ögeleri taşır. Arşiv kapalı ve hepsi sağlıklıysa liste boştur
//                (`sonuc_yok`: `Zarf` içeriksiz `sonuc_var` kabul etmez), not yine söyler.
//   "hepsi"      bütün liste (aşağıda anlatılan zarf, `sorgu` boş).
//   <kaynak>     yalnız o kaynak; yalnız onun kovasına sorulur, arşiv okunmaz (`sicak_parca` sayımı D1 kotası harcar). `"arsiv"`: yalnız arşiv ögesi, bekçiye sorulmaz (arşiv kapalıysa `kaynak_aktif_degil`: «bu kurulumda arşiv yok»).
//   Tanınmayan ad girdi hatasıdır; ileti geçerli adları sayar.
//
// Her manifest için bir `SaglikSonucu` (`tip: "saglik"`) döner: `{kaynak, saglik, son_kanarya, canli_toplam, payda_notu}`. Arşiv AÇIKSA (`arsivAl`) bunların ARDINA bir ÖGE daha eklenir:
// `kaynak: "arsiv"` (Görev 13; manifest kaynağı değildir: arşivin iç durumu, `arsiv` alanı; ayrıntı `arsiv/saglik.ts`). Arşiv kapalıysa öge, uyarısı ve notları hiç yoktur.
//
// --- Sağlık değeri (öncelik sırasıyla; ilk uyan kazanır) ---------------------------------------------------------------------------
//   aktif_degil         manifest `durum !== "aktif"` (bekçiye sorulmaz; `son_kanarya`/`canli_toplam` null).
//   tr_isci_cevrimdisi  kovanın bekçi durumu okunamadı (RPC reddi, bütçe, biçimsiz yanıt; federasyonun `bekci_rpc` eşlemesiyle aynı: kaynağa bekçi
//                       üzerinden ulaşılamıyor; kaynak çağrıları kapı içinde yapıldığından bugün bu değerin asıl nedeni budur). Zarfta bu kaynak
//                       `erisilemedi/tr_isci_cevrimdisi`, nota `bekci_durumu_okunamadi: …` yazılır.
//   devre_acik          `durum().devre === "acik"` (kovanın devre kesicisi şu an açık). `son_engel_zamani` tek başına YETMEZ: devre kapanmış olabilir.
//                       Açan sebep ve süre `sorgu_yorumu.notlar`a yazılır.
//   tr_isci_cevrimdisi  son kanarya `erisilemedi` ve sebebi `tr_isci_cevrimdisi` (eski işçi hattının sebebi: kaynak çağrıları artık kapı içinde yapıldığından
//                       yeni kanaryalarda üretilmez, sözleşmede geriye uyum için kalır; devreyi açmaz).
//   bozuk               son kanarya `bozuk` (eşiğin altı, 0 öğe, ayrıştırma kayması uyarısı ya da künye alanı kaybı: `kanarya-sonucu.ts`; nedeni `son_kanarya.neden`dedir) YA DA `erisilemedi` ama başka bir sebeple (`ayristirma`, `zaman_asimi`, `http_5xx`, `tls`,
//                       `hiz_siniri`, engel …: kaynağa ulaşılamadı ya da ulaşılan yanıt işe yaramadı). Brief yalnız `bozuk` kanaryayı sayar; `erisilemedi`yi
//                       `saglikli` göstermek dürüst olmazdı ve sağlık enum'unda başka kova yok (onaylı sapma). Böyle bir kaynak bir sonraki günlük kanaryaya
//                       kadar (24 saate kadar) `bozuk` kalır; cron'da yeniden sınanır. Ayrıntı `son_kanarya.durum/sebep`tedir.
//   saglikli            diğer her durum: son kanarya `saglikli`, ya da HENÜZ kanarya yok (yeni aktif kaynak, ilk cron'dan önce).
//
// --- Kanıtsız sağlık (düzeltme turu 1) ----------------------------------------------------------------------------------------------
// Sağlık enum'u değişmez ("bilinmiyor" değeri plan değişikliğidir). Sağlığın kanıtı yoksa `saglik` değeri aynı kalır ama zarfa iki CAVEAT uyarısı konur
// (`zarf.ts` `CAVEAT_UYARILARI`: ipucu `ajanIpucu`dan en az `proceed_with_caveat` çıkar; ipucu ayrıca yamalanmaz):
//   kanarya_yok         bekçi durumu okunmuş AKTİF kaynağın `son_kanarya`sı yok (ilk cron'dan önce ya da kayıt silinmiş). Nota `kanarya_yok: <kaynaklar>`.
//   kanarya_eski        son kanaryanın `zaman`ı şimdiden `KANARYA_ESKI_MS` (36 saat) eski, ya da okunamıyor. Nota `kanarya_eski: <kaynaklar>`.
// Uyarı kodu asıl kanıttır; nottaki serbest metin yalnız hangi kaynakların etkilendiğini söyler. `aktif_degil` ve bekçi durumu okunamayan kaynaklarda bu
// uyarılar yoktur (kanarya beklenmiyor / bilinmiyor; okunamayan kaynak zaten `kaynaklar_durumu`nda `erisilemedi`).
//
// KANARYANIN KAPSAMI. Kanarya kaynağın tek işlemini sınar (manifest `kanarya.islem`): listesi gelen kaynağın belge metni okunamıyor olabilir. Listelerde tek genel not (`KANARYA_KAPSAM_NOTU`), tek
// kaynakta sınanan işlemin adı. Belge metnini ayrı tur dener (`metin-kanaryasi.ts`); sonucu «Belge metni: …» satırındadır ve `saglik` değerini değiştirmez.
//
// `canli_toplam`: son kanaryanın `toplam` değeri (kanarya yok ya da `erisilemedi` ise null). `son_kanarya`: kaynağın son `KanaryaSonucu`'dur (günde bir kez
// koşar; `zaman` alanı yaşını söyler): sağlık bu yüzden bir ANLIK ölçüm değil, son kanaryanın ve o anki devrenin özetidir.
//
// --- Zarf --------------------------------------------------------------------------------------------------------------------------
// `durum: sonuc_var` (en az bir manifest varsa; yoksa `sonuc_yok`). `kaynaklar_durumu`: sağlık BİLGİSİ alınabildiyse `tamam` (kaynak sağlıksız olsa da: araç
// görevini yaptı), bekçi durumu okunamayan kaynak `erisilemedi/tr_isci_cevrimdisi` (ipucu `proceed_with_caveat`). `kapsam_notu` null; `sorgu_yorumu.notlar`ın
// ilk satırı sabit kapsam dışı notudur (`KAPSAM_DISI_NOTU`); özet görünümde ondan önce arıza kaydının satırları gelir (`ariza.ts`). Manifest kaynaklarının sonuçları kaynak adına göre sıralıdır; arşiv ögesi (varsa) bu sıralamaya KATILMAZ, her zaman SONDADIR.
//
// `kapali.yaml` kaynakları (spec §5.8.2: bilinçli dışarıda bırakılanlar) LİSTELENMEZ: bunlar sorgulanabilir kaynak değildir (manifest/kanarya yok); sağlık
// enum'unda "kapalı" değeri de yoktur ve onları `aktif_degil` saymak yanıltıcı olurdu. Kapalı kaynak gerektiren sorular `kapsam_notu: kaynak_kapali` ile yanıtlanır.
//
// Bekçi durumları kova başına BİR kez sorulur (yalnız aktif kaynağı olan kovalar) ve ortak 50 sn bütçesine tabidir (`durumAl`).

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { arizalariOku, OKUMA_SINIRI_MS, sinirli } from "../ariza";
import type { BekciDurumu } from "../bekci";
import { arsivSagligiOku, ARSIV_HATA_UYARISI, ARSIV_PAYDA_NOTU, type ArsivSaglikOkumasi } from "../arsiv/saglik";
import { arsivAl, durumAl, GirdiHatasi, girdiDogrula, saatAl, yeniButce, type FederasyonBaglami, type FederasyonManifesti } from "../federasyon";
import type { KanaryaSonucu } from "../kanarya-sonucu";
import { gunSirasi, METIN_ANAHTARI, METIN_TAZE_GUN, metinKaydiCoz, metinVerilirMi, type MetinDurumu, type MetinKaydi } from "../metin-kaydi";
import { istanbulZamani, SaglikSonucu, type Sonuc } from "../tipler";
import type { Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { aktifDegilZarfi, aracKaydet, benzersiz, guvenli, zarfKur, zarfSonucu, type KaynakDurumuGirdisi } from "./ortak";

/** `kaynak_saglik` zarfının `sorgu_yorumu.notlar` alanına SABİT yazılan kapsam dışı notu (spec §5.7.1). */
export const KAPSAM_DISI_NOTU = "İstinaf ceza (BAM ceza), BİM ve tüketici hakem heyeti kararları için kamuya açık kaynak yok.";

/** Birden çok kaynağın sağlığında bir kez: sınanan işlem bütün manifestlerde arama ya da listedir (sınanır). */
export const KANARYA_KAPSAM_NOTU = "Kanarya yalnız arama ya da listeyi sınar: «saglikli», belge metninin de okunduğunu göstermez.";

const METIN_SOZU: Readonly<Record<MetinDurumu, string>> = { iyi: "okundu", dustu: "okunamadı", olculmedi: "ölçülemedi" };

/** Belge metni kanaryasının satırı (`metin-kanaryasi.ts`). `tek`: yalnız o kaynağın son denemesi. */
async function metinNotlari(kv: KVNamespace | undefined, etkinler: readonly [string, SaglikManifesti][], tek: boolean, simdi: number): Promise<string[]> {
  if (etkinler.length === 0) return [];
  const verilenler = etkinler.filter(([ad, m]) => metinVerilirMi(ad, m)).map(([ad]) => ad);
  if (tek && verilenler.length === 0) return ["Belge metni: yalnız künye verilir, denenmez."];
  // undefined: okunamadı.
  const kayit = await sinirli<MetinKaydi | undefined>(async () => metinKaydiCoz(kv === undefined ? null : await kv.get(METIN_ANAHTARI)), OKUMA_SINIRI_MS, undefined);
  if (kayit === undefined) return ["Belge metni: deneme kaydı okunamadı."];
  const bugun = gunSirasi(istanbulZamani(simdi).slice(0, 10));
  // Düşen ayrıca yazılır. Öbürlerinde `gun` son ölçümün (hiç yoksa ilk denemenin) günüdür.
  const olculemeyen = (ad: string): number => {
    const son = kayit[ad];
    const gun = son === undefined || son.durum === "dustu" ? 0 : bugun - gunSirasi(son.gun);
    return gun > METIN_TAZE_GUN ? gun : 0;
  };
  if (tek) {
    const son = kayit[verilenler[0]!];
    const gun = olculemeyen(verilenler[0]!);
    if (gun > 0) return [`Belge metni ${gun} gündür ölçülemedi${son!.durum === "iyi" ? ` (son okuma ${son!.gun})` : ""}.`];
    return [son === undefined ? "Belge metni: henüz denenmedi." : `Belge metni: ${son.gun} denemesinde ${METIN_SOZU[son.durum]}.`];
  }
  const okunan = verilenler.filter((ad) => kayit[ad]?.durum === "iyi" && bugun - gunSirasi(kayit[ad].gun) < METIN_TAZE_GUN);
  const dusen = verilenler.filter((ad) => kayit[ad]?.durum === "dustu");
  return [
    `Belge metni: son ${METIN_TAZE_GUN} günde ${okunan.length}/${verilenler.length} kaynakta okundu; yalnız künye olduğu için denenmeyen: ${etkinler.length - verilenler.length}${dusen.length === 0 ? "" : `; okunamayan: ${dusen.join(", ")}`}${verilenler.flatMap((ad) => (olculemeyen(ad) === 0 ? [] : [`; ${ad} belge metni ${olculemeyen(ad)} gündür ölçülemedi`])).join("")}.`,
  ];
}

const HEPSI = "hepsi";
const ARSIV = "arsiv";

export const KaynakSaglikGirdisi = z.strictObject({
  kaynak: z
    .string()
    .max(64)
    .optional()
    .describe('Yazılmazsa yalnız sorunlu ya da kanıtsız kaynaklar ve arşiv döner. "hepsi": bütün kaynaklar. Bir kaynağın adı (örn. "aym", "arsiv"): yalnız o.'),
});
export type KaynakSaglikGirdisi = z.infer<typeof KaynakSaglikGirdisi>;

/** Sağlığın manifestlerden okuduğu alanlar. Üretilen `Manifestler` ve test manifestleri bunu sağlar. */
export type SaglikManifesti = FederasyonManifesti & { readonly payda_notu?: string | null; readonly kanarya?: { readonly islem: string }; readonly genel_adaptor?: { readonly metin?: unknown } | null };
export type SaglikManifestleri = { readonly kaynaklar: Readonly<Record<string, SaglikManifesti>> };
/** `AracBaglami` ve `FederasyonBaglami`'ndan atanabilir; yalnız manifest tipi `payda_notu`nu da ister. */
export type SaglikBaglami = Omit<FederasyonBaglami, "manifestler"> & { manifestler: SaglikManifestleri };

/** Son kanarya bundan eskiyse sağlık kanıtsızdır (`kanarya_eski`). Kanarya günde bir koşar; bir atlanan tur (24 sa) + pay. */
export const KANARYA_ESKI_MS = 36 * 3600 * 1000;

const KANARYA_DURUMLARI: ReadonlySet<unknown> = new Set(["saglikli", "bozuk", "erisilemedi"]);

type Saglik = SaglikSonucu["saglik"];

/** Boş listede not yok. */
const adliNot = (ad: string, liste: readonly string[]): string[] => (liste.length === 0 ? [] : [`${ad}: ${liste.join(", ")}`]);
type Degerlendirme = { saglik: Saglik; kanarya: KanaryaSonucu | null; durumOkunamadi?: true; kanaryaYok?: true; kanaryaEski?: true; devre?: { sebep: string; kadar: string } };

const kodNoktasi = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Bekçi kaydındaki kaynağın son kanaryası; yoksa null, biçimsizse `gecersiz`. */
function kanaryaOku(durum: BekciDurumu, kaynak: string): { kanarya: KanaryaSonucu | null; gecersiz: boolean } {
  const kayitlar: unknown = durum.son_kanarya;
  if (typeof kayitlar !== "object" || kayitlar === null || !Object.hasOwn(kayitlar, kaynak)) return { kanarya: null, gecersiz: false };
  const ham = (kayitlar as Record<string, unknown>)[kaynak];
  if (typeof ham !== "object" || ham === null || !KANARYA_DURUMLARI.has((ham as { durum?: unknown }).durum)) return { kanarya: null, gecersiz: true };
  return { kanarya: ham as KanaryaSonucu, gecersiz: false };
}

/**
 * Bekçi `durum()` yanıtı beklenen biçimde mi? `devre` `kapali|acik`, `son_kanarya` bir nesne (dizi değil). Değilse okunamaz sayılır (federasyonun
 * `bekci_cevap_semasi` mantığının aynası: biçimsiz yanıttan sağlık çıkarılmaz).
 */
function durumGecerli(ham: BekciDurumu | null): BekciDurumu | null {
  if (ham === null) return null;
  const d = ham as { devre?: unknown; son_kanarya?: unknown };
  const kanaryalarGecerli = typeof d.son_kanarya === "object" && d.son_kanarya !== null && !Array.isArray(d.son_kanarya);
  return (d.devre === "kapali" || d.devre === "acik") && kanaryalarGecerli ? ham : null;
}

/** Son kanarya `KANARYA_ESKI_MS`ten eski mi? Zamanı okunamıyorsa eski sayılır (tazeliği kanıtlanamaz); gelecekteki damga eski değildir. */
function kanaryaEskiMi(kanarya: KanaryaSonucu, simdi: number): boolean {
  const zaman = Date.parse(kanarya.zaman);
  return !Number.isFinite(zaman) || simdi - zaman > KANARYA_ESKI_MS;
}

function degerlendir(m: SaglikManifesti, kaynak: string, durum: BekciDurumu | null, simdi: number): Degerlendirme {
  if (m.durum !== "aktif") return { saglik: "aktif_degil", kanarya: null };
  if (durum === null) return { saglik: "tr_isci_cevrimdisi", kanarya: null, durumOkunamadi: true };

  const { kanarya, gecersiz } = kanaryaOku(durum, kaynak);
  // Kanıt bayrakları sağlık değerinden bağımsızdır (devre açık ya da bozuk olsa da kanarya yoksa/eskiyse bilinmesi gerekir).
  const kanit = kanarya === null ? (gecersiz ? {} : { kanaryaYok: true as const }) : kanaryaEskiMi(kanarya, simdi) ? { kanaryaEski: true as const } : {};
  if (durum.devre === "acik") {
    return { saglik: "devre_acik", kanarya, ...kanit, devre: { sebep: durum.acan_sebep ?? "bilinmiyor", kadar: durum.acik_kadar ?? "bilinmiyor" } };
  }
  if (kanarya?.durum === "erisilemedi" && kanarya.sebep === "tr_isci_cevrimdisi") return { saglik: "tr_isci_cevrimdisi", kanarya, ...kanit };
  if (gecersiz || kanarya?.durum === "bozuk" || kanarya?.durum === "erisilemedi") return { saglik: "bozuk", kanarya, ...kanit };
  return { saglik: "saglikli", kanarya, ...kanit };
}

const canliToplam = (k: KanaryaSonucu | null): number | null => (k !== null && Number.isInteger(k.toplam) && (k.toplam as number) >= 0 ? (k.toplam as number) : null);

/** Zarfı kurar. Tanınmayan alan ve tanınmayan kaynak adı `GirdiHatasi`dır. Görünümler: dosya başı. */
export async function kaynakSaglikZarfi(ctx: SaglikBaglami, girdi: unknown): Promise<Zarf> {
  const istenen = girdiDogrula(KaynakSaglikGirdisi, girdi).kaynak;
  const tumGirisler = Object.entries(ctx.manifestler.kaynaklar).sort(([a], [b]) => kodNoktasi(a, b));
  const arsivBaglami = arsivAl(ctx);
  const kisa = istenen === undefined;
  const tek = kisa || istenen === HEPSI ? null : istenen;
  const adlar = [...(arsivBaglami === null ? [] : [ARSIV]), ...tumGirisler.map(([kaynak]) => kaynak)];
  if (tek === ARSIV && arsivBaglami === null) {
    return aktifDegilZarfi({ kaynak: ARSIV, sorgu: { kaynak: ARSIV }, notlar: ["Bu kurulumda arşiv yok."], simdi: saatAl(ctx).simdi() });
  }
  if (tek !== null && !adlar.includes(tek)) throw new GirdiHatasi([`kaynak: tanınmayan ad; geçerli değerler: ${[HEPSI, ...adlar].join(", ")}`]);
  const girisler = tek === null ? tumGirisler : tumGirisler.filter(([kaynak]) => kaynak === tek);
  const simdi = saatAl(ctx).simdi();

  // Arşiv bölümü (Görev 13): arşiv KAPALIYSA (`arsivAl` null) hiçbir şey eklenmez. Açıksa iç durum okunur (kaynağa hiç gidilmez) ve bekçi durumlarıyla eşzamanlı yürür; hatası fırlatmaz.
  const ab = tek === null || tek === ARSIV ? arsivBaglami : null;
  const arsivSozu: Promise<ArsivSaglikOkumasi> | null = ab === null ? null : arsivSagligiOku(ab);

  // Bekçi durumları: aktif kaynağı olan her kova için bir kez, eşzamanlı; ortak 50 sn bütçesi.
  const kovalar = benzersiz(girisler.filter(([, m]) => m.durum === "aktif").map(([, m]) => m.kova));
  const durumlar = new Map<string, BekciDurumu | null>();
  if (kovalar.length > 0) {
    const butce = yeniButce(ctx);
    try {
      await Promise.all(kovalar.map(async (kova) => void durumlar.set(kova, durumGecerli(await durumAl(ctx, butce, kova)))));
    } finally {
      butce.birak();
    }
  }

  const sonuclar: Sonuc[] = [];
  const kaynaklarDurumu: KaynakDurumuGirdisi[] = [];
  const okunamayan: string[] = [];
  const kanaryasiz: string[] = [];
  const eskiKanaryalar: string[] = [];
  const devreNotlari: string[] = [];
  let saglikliSayisi = 0;
  for (const [kaynak, m] of girisler) {
    const d = degerlendir(m, kaynak, m.durum === "aktif" ? (durumlar.get(m.kova) ?? null) : null, simdi);
    const kanitliSaglikli = d.saglik === "saglikli" && d.kanaryaYok !== true && d.kanaryaEski !== true;
    if (kanitliSaglikli) saglikliSayisi++;
    if (kisa && (kanitliSaglikli || d.saglik === "aktif_degil")) continue;
    const toplam = canliToplam(d.kanarya);
    sonuclar.push(
      SaglikSonucu.parse({
        tip: "saglik",
        kaynak,
        saglik: d.saglik,
        son_kanarya: d.kanarya === null ? null : { ...d.kanarya },
        canli_toplam: toplam,
        payda_notu: m.payda_notu ?? null,
      }),
    );
    kaynaklarDurumu.push(d.durumOkunamadi === true ? { kaynak, durum: "erisilemedi", sebep: "tr_isci_cevrimdisi", toplam: null } : { kaynak, durum: "tamam", sebep: null, toplam });
    if (d.durumOkunamadi === true) okunamayan.push(kaynak);
    if (d.kanaryaYok === true) kanaryasiz.push(kaynak);
    if (d.kanaryaEski === true) eskiKanaryalar.push(kaynak);
    if (d.devre !== undefined) devreNotlari.push(`devre_acik.${kaynak}: sebep=${d.devre.sebep}, acik_kadar=${d.devre.kadar}`);
  }

  // Arşiv ögesi manifest kaynaklarının ARDINA eklenir (kaynak sırası ve `sonuclar[0]` bozulmaz). `saglik`: `saglikli` ya da `bozuk` (D1 okuması düştü); kanarya/kanıtsızlık uyarıları arşive uygulanmaz.
  const arsiv = arsivSozu === null ? null : await arsivSozu;
  if (arsiv !== null) {
    sonuclar.push(SaglikSonucu.parse({ tip: "saglik", kaynak: ARSIV, saglik: arsiv.saglik, son_kanarya: null, canli_toplam: null, payda_notu: ARSIV_PAYDA_NOTU, arsiv: arsiv.arsiv }));
    kaynaklarDurumu.push(arsiv.saglik === "saglikli" ? { kaynak: ARSIV, durum: "tamam", sebep: null, toplam: null } : { kaynak: ARSIV, durum: "erisilemedi", sebep: arsiv.sebep ?? "baglanti_kesildi", toplam: null });
  }

  // Özet görünümün ilk notları arıza kaydıdır (tasarım 2026-12-29 §2).
  const ariza = kisa ? await arizalariOku(ctx.env.KUNYE_KV, simdi) : undefined;
  const arizaNotlari =
    ariza === undefined
      ? []
      : ariza === null
        ? ["Arıza kaydı okunamadı."]
        : ariza.arizalar.map((a) => `${a.tur === "ariza" ? "Arıza" : "Hatırlatma"} (ilk gün ${a.ilk_gun}): ${a.ne}. ${a.ne_yapmali}`);

  const tekManifest = tek === null ? undefined : girisler[0]?.[1];
  const etkinler = girisler.filter(([, m]) => m.durum === "aktif");
  const etkinSayisi = etkinler.length;
  const metinSatiri = await metinNotlari(ctx.env.KUNYE_KV, etkinler, tek !== null, simdi);
  const kisaNotlari = !kisa
    ? []
    : [
        `${etkinSayisi} etkin kaynağın ${saglikliSayisi} tanesi sağlıklı; hepsi için kaynak="${HEPSI}"`,
        ...(etkinSayisi === girisler.length ? [] : [`etkin olmayan kaynak: ${girisler.length - etkinSayisi} (sorunlu sayılmaz)`]),
      ];

  return zarfKur({
    durumBilgisi: true, // boş liste: sorunlu kaynak yok
    ihtiyat: arsiv?.ihtiyat === true,
    durum: sonuclar.length > 0 ? "sonuc_var" : "sonuc_yok",
    // Sağlık kanıtsızsa caveat uyarısı (zarf.ts CAVEAT_UYARILARI): `agent_action_hint` `zarfKur` içinde `ajanIpucu`dan çıkar, ayrıca yamalanmaz.
    // Arşiv: `kota_yuzde_80:<kalem>` ve `nobet_guncel_degil` caveat değildir (nöbet `ihtiyat` taşır); öbür arşiv uyarıları caveat'tır. Düşen D1 okuması `arsiv_kolu_hata/beklenmeyen` (caveat) ve `kaynaklar_durumu`nda `erisilemedi` verir.
    uyari: [
      ...(kanaryasiz.length === 0 ? [] : ["kanarya_yok"]),
      ...(eskiKanaryalar.length === 0 ? [] : ["kanarya_eski"]),
      ...(arsiv === null ? [] : [...(arsiv.saglik === "bozuk" ? [ARSIV_HATA_UYARISI] : []), ...arsiv.uyarilar]),
    ],
    kaynaklarDurumu,
    sorgu: tek === null ? {} : { kaynak: tek },
    notlar: [
      ...arizaNotlari,
      KAPSAM_DISI_NOTU,
      ...kisaNotlari,
      ...(etkinSayisi === 0 ? [] : tekManifest === undefined ? [KANARYA_KAPSAM_NOTU] : [`Kanarya yalnız «${tekManifest.kanarya?.islem}» işlemini sınar.`]),
      ...metinSatiri,
      ...devreNotlari,
      ...adliNot("bekci_durumu_okunamadi", okunamayan),
      ...adliNot("kanarya_yok", kanaryasiz),
      ...adliNot("kanarya_eski", eskiKanaryalar),
      ...(arsiv === null ? [] : arsiv.notlar),
    ],
    toplam: sonuclar.length,
    sonuclar,
    simdi,
  });
}

export const kaynakSaglik = guvenli("kaynak_saglik", async (girdi: unknown, ctx: SaglikBaglami): Promise<CallToolResult> => zarfSonucu(await kaynakSaglikZarfi(ctx, girdi)));

/** Açıklama en çok 2.048 karakterdir, kritik bilgi ilk 500'dedir (test/araclar-listesi.test.ts). `arsiv` alanının alt alanları burada sayılmaz: `arsiv/saglik.ts` (dosya başı, `ARSIV_PAYDA_NOTU`). */
export const KAYNAK_SAGLIK_TANIMI = {
  title: "Kaynak sağlığı",
  description:
    "Kaynakların sağlık özetini döner; kaynaklara istek atmaz. Sağlıksız bir kaynaktan gelen boş sonuç 'yok' demek değildir. " +
    "Sağlık anlık ölçüm değildir: günde bir kez kaynağın tek işlemini sınayan kanaryanın ve devre kesicinin son durumudur; yaşı son_kanarya.zaman, bozukluğun nedeni son_kanarya.neden. " +
    "canli_toplam kanaryanın bildirdiği kayıt sayısı, payda_notu kaynağın kapsamıdır. " +
    "Aktif bir kaynakta son_kanarya yoksa (null) kanarya_yok, 36 saatten eskiyse ya da zamanı okunamıyorsa kanarya_eski uyarısı eklenir: sağlık kanıtsızdır ve zarf proceed_with_caveat döner. " +
    "son_kanarya null iken uyarı eklenmeyen kaynak: aktif_degil olan (kanarya beklenmez), bekçi durumu okunamayan (tr_isci_cevrimdisi, zarfta erisilemedi, ipucu yine proceed_with_caveat), " +
    "kanarya kaydı biçimsiz olan (bozuk; devre açıksa devre_acik). " +
    "Arşiv açıksa son öge kaynak=arsiv'dir: arşivin iç durumu (sayıların anlamı payda_notu'nda; null = kayıt yok ya da okunamadı; okunamadıysa nedeni notlarda), saglik=bozuk ise arşiv okunamamıştır. " +
    "Düşen gece işi ve dolan kota uyarı olur. " +
    "Tavanının %80'ine ulaşan her kota kalemi için kota_yuzde_80:<kalem> uyarısı eklenir (d1_yazilan_satir'da ölçü, toplu yüklemenin bilerek durduğu sınırdan sonra kalan gündelik paydır; operasyon bilgisidir, caveat değildir).",
  sema: KaynakSaglikGirdisi,
} as const;

export function kaynakSaglikAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "kaynak_saglik", KAYNAK_SAGLIK_TANIMI, (girdi) => kaynakSaglik(girdi, ctx));
}
