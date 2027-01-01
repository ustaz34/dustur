// `kurum_karari_ara` ve `kurum_karari_getir` (Task 11).
//
// Bağlı kurumlar: `kvkk` (Kişisel Verileri Koruma Kurulu karar özetleri; aşağıdaki "KVKK"), `reklam`, `rekabet`, `spk` (`kurum-belge.ts`) ve `LISTE_KURUMLARI`nın öbürleri (`kurum-liste.ts`). Araç açıklamaları
// ikinci dilimden yalnız manifestte `aktif` olanı anar. `kurum` alanında tam ad ve harf farkı da kabul edilir (`kurum-takma-adlari.ts`, kapalı tablo): araç kısa adla çalışır, `sorgu` yazılanı taşır, eşleme notta söylenir. Kurum `aktif` değilse ya da başka bir kurumsa araçlar yalnız kaynağın durumunu bildirir:
// - `kurum`, `manifestler.kapali` içinde `kimlik` eşleşmesiyse (harf ve Türkçe harf farkı `kurumAdiniCoz`ca giderilmiş adla)
//   `kaynak_erisilemedi(<kaydın sebebi>)` + `kapsam_notu: "kaynak_kapali"`; kaynağın adı, gerekçesi ve resmî
//   sayfası şemanın izin verdiği tek serbest metin yerine, `sorgu_yorumu.notlar`a `anahtar: değer` satırı olarak yazılır.
// - Hiç tanınmayan ad girdi hatasıdır (kaynak sorunu sayılmaz; bağlı kurumların adları yazar). Bilinen ama bağlı olmayan kurum `kaynak_erisilemedi(kaynak_aktif_degil)`. Uyuşmazlık Mahkemesi kurul değildir: kurum diye sorulursa ve kaynağı etkinse not `karar_ara`ya, etkin bir resmî veri kaynağı (`hcch`) sorulursa `resmi_veri`ye gönderir.
//
// --- KVKK -------------------------------------------------------------------------------------------------------------
// `kurum_karari_ara`: girdi alanları `kvkk` adaptörüne eşlenir (`sorgu`, `tarih_baslangic`→`tarih_bas`, `tarih_bitis`→`tarih_bit`, `sayfa`). Site sayfa başına 10 karar verir:
// `sayfa_boyutu` YOK SAYILIR (`filtre_yok_sayildi` + not). Liste karar tarihi sırasında DEĞİLDİR; sonuçlar yalnız getirilen sayfa içinde sıralıdır (sabit not): sorgu yoksa tarihe göre, varsa konusunda
// (`daire`) sorgudaki sözcüklerden en çoğu geçen önce, eşitlikte tarihe göre (`ilgiyeGoreSirala`).
// Tarih süzgeci sitede yoktur, yalnız getirilen sayfada uygulanır (`istemci_tarafi_suzme`; boş dönerse kaynakta yokluk kanıtı değildir, federasyon kuralı).
// Kısa sözle yeniden arama: site sözcükleri yalnız bitişik ve yazıldığı sırayla arar (ölçüldü, 23 Aralık 2026: `kamera` en az 21, `işyeri` en az 31 karar, `kamera işyeri` 0). Çok sözcüklü sorgu 1. sayfada boş
// dönerse yerine en çok iki kısa söz aranır (`kisaSozler`, `kisaSozleAra`); kanunun ve kurumun adı ile madde göndermesi her kararda geçtiğinden aranmaz. Site bunlardan birine sonuç verdiyse sayfa okunabiliyordur: `ayristirma_kaymasi_olasi` düşer, `sorgu_dar_olabilir` yazılır; ne arandığı
// ve `toplam`ın hangi sözün olduğu nottadır. Vermediyse ilk isteğin yanıtı olduğu gibi döner. Sonraki sayfalarda ek istek yoktur (durum saklanmaz, 1. sayfada hangi sözün bulduğu bilinmez): not kısa sözü yazdırır.
// `kurum_karari_getir`: `karar_id` = `tr://kurul/kvkk/<yıl>-<no>`, künye kimliği (`kvkk:<yıl>-<no>`), karar numarası (`2024/2196`) ya da karar sayfası adresi. KVKK özeti kısadır: derinlik yazılmadıysa metin
// TAM döner (`karar_getir`den farkı budur), `sorgu` varsa yalnız ilgili bölümler. Derinlik alanı verilmeyen çağrının yanıtı bu alanlar eklenmeden öncekiyle aynıdır (`kvkk_yanitlari_bayt_bayt_ayni`).
//
// Araç kendi girdisini strict zod şemasıyla doğrular (`girdiDogrula`, Türkçe, değer yansıtmaz): geçersiz girdi `isError` araç sonucudur, istisna
// fırlatılmaz. Kayıt `aracKaydet` iledir (düzeltme turu 1, I1; öbür araçlarla aynı yol): istemciye giden JSON Schema `additionalProperties:false` ve
// `required` taşır, bilinmeyen alan (yanlış yazılmış süzgeç adı) SDK tarafından sessizce SİLİNMEZ, `Geçersiz girdi: bilinmeyen alan: …` diye reddedilir.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { abonelikNotu } from "../abonelik-notu";
import { dislananlarsiz } from "../arama-ifadesi";
import { normalMetin } from "../arsiv/normal";
import { bekciReddiNotu } from "../bekci-reddi";
import { arkaPlanda, girdiDogrula, GirdiHatasi, kvkkKarariGetir, parcalariCalistir, saatAl, yeniButce, type ParcaSonuclari } from "../federasyon";
import { uyusmazlikEtkinMi } from "../karar-sabitleri";
import { kunyeKaydet } from "../kunye-onbellek";
import { KVKK_KURUL, kvkkKararKimligiCoz, kvkkKararNoMetni, kvkkKimligi, metindekiKvkkKarari } from "../kurul-kvkk";
import { ILK_DILIM } from "../kurum-getir";
import { kurumAdiniCoz, tabloKurumuMu } from "../kurum-takma-adlari";
import { BELGE_SINIFLARI, LISTE_KURUMLARI, listeAyari, sayistayIlamNosu, type ListeBelgeAyari, type ListeKurumu } from "../kurumlar";
import type { Manifestler } from "../manifestler";
import { veriKaynaklari } from "../resmi-veri/kaynaklar";
import { istanbulZamani, sebepGecerliMi, Tarih, type KaynakSonucu, type Sebep, type Sonuc } from "../tipler";
import { ajanIpucu, zarflariBirlestir, Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { atifSaglayici } from "./karar";
import { durakMi, konuTerimleri, sozcukTerimleri } from "./konu-terimleri";
import { kurumBelgeAra, kurumBelgeGetirZarfi, listeKurumuAktifMi, type KonuKapsami } from "./kurum-belge";
import { SAYFA_ISTEGI_PAYI_MS, turNotu, type KisaSozYolu } from "./kurum-liste";
import { listeyiSigdir, metniSigdir } from "../yanit-boyu";
import { aracHatasi, aracKaydet, belgeGorunumu, benzersiz, DerinlikAlanlari, guvenli, TAM_METIN_IPUCU, zarfSonucu, type AracTanimi } from "./ortak";

// --- girdi şemaları -------------------------------------------------------------------

/** Açıklaması manifesttendir (`kurumAciklamasi`). */
const Kurum = z.string().min(1).max(64).regex(/\S/, "kurum boş olamaz");

const GIRDI_ALANLARI = {
  sorgu: z.string().max(500).optional().describe("Aranacak söz: kararda bitişik geçen 1–3 sözcük (örn. kamera kaydı, açık rıza); birkaç konuyu yan yana yazmayın. kvkk dışında belge numarası da olur (örn. 374, 26-32/939-397, 2026/92). En çok 500 karakter."),
  tur: z.enum(BELGE_SINIFLARI).optional().describe("Belgenin türü; tcmb ve bddk dışında her kurum tek tür taşır, başkası istenirse süzgeç uygulanmaz ve notlar kurumun ne taşıdığını yazar. teblig ve rehber yalnız tcmb ve bddk'dedir."),
  tarih_baslangic: Tarih.optional().describe("Karar tarihi alt sınırı, YYYY-AA-GG."),
  tarih_bitis: Tarih.optional().describe("Karar tarihi üst sınırı, YYYY-AA-GG."),
  sayfa: z.number().int().min(1).max(1000).optional().describe("Sayfa numarası (1'den başlar)."),
  sayfa_boyutu: z.number().int().min(1).max(50).optional().describe("Sayfa başına sonuç (en çok 50); yalnız reklam'ın sorgusuz listesinde uygulanır."),
};

export const KurumKarariAraGirdisi = z.strictObject({ kurum: Kurum, ...GIRDI_ALANLARI });
export type KurumKarariAraGirdisi = z.infer<typeof KurumKarariAraGirdisi>;

export const KurumKarariGetirGirdisi = z.strictObject({
  kurum: Kurum,
  karar_id: z.string().min(1).max(256).optional().describe("Kararın ya da bültenin kimliği, numarası ya da tr:// adresi (en çok 256 karakter); kurum_karari_ara sonucundaki kimliği aynen yazın."),
  ...DerinlikAlanlari,
});
export type KurumKarariGetirGirdisi = z.infer<typeof KurumKarariGetirGirdisi>;

// --- zarf kurma -----------------------------------------------------------------------

/** Manifestte bazı kayıtlarda `resmi_sayfa` bilerek `null`'dır (örn. ilan.gov.tr: yalnız sitenin adı söylenir). */
type KapaliKayit = { kimlik: string; sebep: string; ad?: string | null; gerekce?: string | null; resmi_sayfa?: string | null };

function doluMu(deger: string | null | undefined): deger is string {
  return typeof deger === "string" && deger.trim().length > 0;
}

/** Değeri olmayan (yok, `null` ya da boş) alanlar için satır üretilmez; `null`/`undefined` metni asla yazılmaz. */
export function kapaliNotlari(kayit: KapaliKayit): string[] {
  const notlar: string[] = [];
  if (doluMu(kayit.ad)) notlar.push(`kaynak_adi: ${kayit.ad}`);
  if (doluMu(kayit.gerekce)) notlar.push(`gerekce: ${kayit.gerekce}`);
  if (doluMu(kayit.resmi_sayfa)) notlar.push(`resmi_sayfa: ${kayit.resmi_sayfa}`);
  return notlar;
}

/** `kaynak_erisilemedi` zarfı: `sonuclar` ve `belgeler` her zaman boştur. */
function erisilemediZarfi(args: {
  kaynak: string;
  sebep: Sebep;
  sorgu: Record<string, unknown>;
  notlar: string[];
  kapsamNotu: "kaynak_kapali" | null;
}) {
  return Zarf.safeParse({
    durum: "kaynak_erisilemedi",
    sebep: args.sebep,
    uyari: [],
    kaynak: args.kaynak,
    kaynaklar_durumu: [{ kaynak: args.kaynak, durum: "erisilemedi", sebep: args.sebep, toplam: null }],
    sorgu: args.sorgu,
    sorgu_yorumu: { terimler: null, maddeler: null, notlar: args.notlar },
    toplam: null,
    kapsam_notu: args.kapsamNotu,
    sonuclar: [],
    belgeler: [],
    agent_action_hint: "proceed_with_caveat",
    olcum_zamani: istanbulZamani(),
  });
}

const UYUSMAZLIK_NOTU = 'uyusmazlik: Uyuşmazlık Mahkemesi bir kurul değildir; kararları için karar_ara, mahkeme_duzeyi: ["uyusmazlik"]';

/** Kurul olmayan ama başka araçla okunan kaynak: not o aracı gösterir. */
function baskaAracNotu(kurum: string, m: Manifestler): string | null {
  if (kurum === "uyusmazlik" && uyusmazlikEtkinMi(m)) return UYUSMAZLIK_NOTU;
  return veriKaynaklari(m).includes(kurum) ? `${kurum}: kurum değil, resmî veri kaynağıdır; resmi_veri aracıyla isteyin, kaynak: "${kurum}"` : null;
}

/** Tanınmayan kurum adında (`RTÜK`, `yök`) okur bağlı kurumların adını görsün: yanıt yalnız «bağlı değil» derse kurumu hiç yok sanır. */
function bagliKurumlarNotu(m: Manifestler): string[] {
  const adlar = [...(kvkkAktifMi(KVKK_KURUL, m) ? [KVKK_KURUL] : []), ...etkinKurumlar(m).map(({ kurum }) => kurum)];
  return adlar.length === 0 ? [] : [`bağlı kurumlar: ${adlar.join(", ")}; kurum alanına birini aynen yazın`];
}

/** Bağlı olmayan kurumun durumu; zarf kurulamıyorsa (bozuk manifest kaydı) araç hatasının iletisi. */
function kurumDurumu(girdi: { kurum: string }, sorgu: Record<string, unknown>, manifestler: Manifestler): Zarf | string {
  const kayit: KapaliKayit | undefined = manifestler.kapali.find((k) => k.kimlik === girdi.kurum);

  if (kayit === undefined) {
    const yonlendirme = baskaAracNotu(girdi.kurum, manifestler);
    // Hiç tanınmayan ad «kaynağa erişilemedi» değildir: kaynak sorunu sanılmasın, ad düzeltilsin.
    if (yonlendirme === null && !tabloKurumuMu(girdi.kurum) && !Object.hasOwn(manifestler.kaynaklar, girdi.kurum) && !(LISTE_KURUMLARI as readonly string[]).includes(girdi.kurum)) {
      throw new GirdiHatasi([`kurum: tanınmayan ad; ${bagliKurumlarNotu(manifestler)[0] ?? "bağlı kurum yok"}`]);
    }
    const zarf = erisilemediZarfi({ kaynak: girdi.kurum, sebep: "kaynak_aktif_degil", sorgu, notlar: yonlendirme === null ? bagliKurumlarNotu(manifestler) : [yonlendirme], kapsamNotu: null });
    return zarf.success ? zarf.data : "Zarf üretilemedi.";
  }

  // Manifest üretimde şemaya karşı doğrulanır; yine de bozuk bir sebep sessizce başka sebebe çevrilmez.
  if (!sebepGecerliMi(kayit.sebep)) return `Manifest kaydı geçersiz: ${kayit.kimlik} için bilinmeyen sebep.`;

  const zarf = erisilemediZarfi({
    kaynak: kayit.kimlik,
    sebep: kayit.sebep,
    sorgu,
    notlar: kapaliNotlari(kayit),
    kapsamNotu: "kaynak_kapali",
  });
  return zarf.success ? zarf.data : "Zarf üretilemedi.";
}

// --- KVKK -------------------------------------------------------------------------------------------------------------

/** `kvkk` adaptörünün sınırları (`kaynak/adaptorler/kvkk.ts`: `SAYFA_EN_COK`, `SORGU_AZAMI_KARAKTER`; site sayfa başına 10 karar verir). */
export const KVKK_SAYFA_EN_COK = 200;
export const KVKK_SORGU_AZAMI_KARAKTER = 200;
export const KVKK_SAYFA_BOYUTU = 10;

export const KVKK_SIRA_NOTU = "kvkk: liste karar tarihi sırasında değildir; sonuçlar yalnız getirilen sayfa içinde karar tarihine göre azalan sıralıdır";
export const KVKK_ILGI_SIRASI_NOTU =
  "kvkk: sıralama yalnız getirilen kararlar içindedir (sitenin listesi tarih sırasında değildir): konusunda (daire alanı) sorgudaki sözcüklerden en çoğu geçen karar önce, eşitlikte yeni tarihli önce";
export const KVKK_SAYFA_BOYUTU_NOTU = `sayfa_boyutu yok sayıldı: kvkk sayfa başına ${KVKK_SAYFA_BOYUTU} karar verir`;
export const KVKK_TARIH_NOTU = "kvkk: sitede tarih süzgeci yoktur; tarih_baslangic/tarih_bitis yalnız getirilen sayfadaki sonuçlara uygulandı (diğer sayfalarda eşleşen karar olabilir)";
export const KVKK_TOPLAM_NOTU = "kvkk: toplam yalnız alt sınırdır (sonraki sayfalar sayılmadı); gerçek karar sayısı daha fazladır";
export const KVKK_ARAMA_NOTU =
  "kvkk: site sözcükleri bitişik ve yazıldığı sırayla arar (büyük/küçük harf fark etmez, sözcüğün başı yeter); sonuç gelmemesi kararın olmadığını kanıtlamaz";

/** Site ya da aradaki köprü yanıt vermedi (`kaynak/kopru.ts`): ajan bunu «karar yok» okumasın, bekleyip bir kez daha denesin. */
export const KVKK_YANITSIZ_NOTU =
  "kvkk: yanıt alınamadı; bu «karar yok» demek değildir. Bağlantı ilk çağrıda uyanır ve kullanılmazsa iki dakikada yeniden uyur: bir dakika içinde bir kez daha deneyin. Kanun'un metni bundan etkilenmez: mevzuat_getir(mevzuat_no: 6698)";
const yanitsizKaldi = (sebep: Sebep | null | undefined): boolean => sebep === "zaman_asimi" || sebep === "tr_isci_cevrimdisi";

/** `tur` süzgecinin karşılaştırıldığı sınıf ve notta yazan ad (`ListeBelgeAyari`nın iki alanı). */
const KVKK_TURU = { sinif: "karar", tanim: "Kişisel Verileri Koruma Kurulu" } as const;

/** `kurum`, manifestte `aktif` olan KVKK kaynağına mı işaret ediyor? (Değilse eski davranış: kapalı kaynak/`kaynak_aktif_degil`.) */
export function kvkkAktifMi(kurum: string, manifestler: Manifestler): boolean {
  if (kurum !== KVKK_KURUL || !Object.hasOwn(manifestler.kaynaklar, KVKK_KURUL)) return false;
  return (manifestler.kaynaklar as Record<string, { durum: string }>)[KVKK_KURUL]?.durum === "aktif";
}

// Kısa söz

/** Çok sözcüklü sorgu boş dönünce atılabilecek ek istek sayısı (kova 5 sn'de 1 istek verir). */
export const EK_ISTEK_AZAMI = 2;
/** Bir kısa söz en çok bu kadar sözcüktür: uzadıkça bitişik geçme olasılığı düşer. */
const SOZ_AZAMI_SOZCUK = 3;

/** `normal`: `normalMetin` biçimi. `ayrik`: önceki sözcükle arasında noktalama var. `atilir`: aranacak söze girmez, sorguyu orada böler. */
type Sozcuk = { yazim: string; normal: string; ayrik: boolean; atilir: boolean };
/** `e-posta`, `KVKK'nın`, `2024/1899` ve Kanun'un terimleri (`ilgili kişi`, `üçüncü kişi`, `üçüncü taraf`, `veri sorumlusu`, `veri işleyen`, `idari para cezası`) tek sözcüktür (`kişi` tek başına `kişisel`i, yani her kararı getirir). */
const SOZCUK_RE = /(?:[iİ]lg[iİ]l[iİ]|üçüncü)\s+k[iİ]ş[iİ](?!sel)\p{L}*|üçüncü\s+taraf\p{L}*|ver[iİ]\s+(?:sorumlusu|[iİ]şleyen)\p{L}*|[iİ]dar[iİ]\s+para\s+ceza\p{L}*|\p{N}+(?:[./-]\p{N}+)+|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/giu;

/** Ad çekimi (`kararlarında`, `kurulunun`, `verisi`); `kurulum`, `kararlı` ve `kanuni` başka sözcüktür. */
const CEKIM = "(?:l[ae]r)?(?:[sy]?[ıiuüae])?(?:n?[ıiuüae]n?|n?[dt][ae]n?|n?c[ae])?";
/** Her karar özetinde geçer; site sözcük başından aradığı için başları da (`kişi`, `hakkı`, `kan`) her kararı getirir. */
const HER_KARARDA = ["hakkında", "kişisel", "verileri", "koruma", "kurulunun", "tarihli", "sayılı", "kararı", "özeti", "kanunun", "ilgili", "işlenmesi", "maddesinin", "tarafından"];
/** Bütün kararlarda geçer: her başlık «… hakkında Kişisel Verileri Koruma Kurulunun … tarihli ve … sayılı Karar Özeti»dir. Tek harf de (`(f) bendi`) bir şey ayırt etmez. */
const AYIRT_ETMEYEN_RE = new RegExp(`^(?:kvkk?|6698|kişisel|sayılı|tarihli|(?:karar|kurul|kanun(?!i$)|özet)${CEKIM}|\\p{L})$`, "u");
/** Kanun'un her kararda geçen terimleri: ancak aranacak başka konu yoksa aranır. */
const TERIM_RE = /^(?:ilgili kişi|veri sorumlusu)\p{L}*$/u;
/** Süre ve miktar sayısı madde numarası değildir (`72 saat`). */
const SAYI = `\\p{N}{1,3}(?:[./-]\\p{N}{1,3})*(?![^ ])(?! (?:saat|gün|iş gün|hafta|ay|yıl|yaş|kişi|bin|milyon|tl)(?:l[ıiuü]k)?${CEKIM}(?![^ ]))(?: [ıiuü]?nc[ıiuü](?![^ ]))?`;
const KANUN = `(?:kvkk?|6698|kanun${CEKIM})`;
/**
 * Sözcük dizisinde (tek boşlukla ayrılmış `normal` biçimler) bir şey ayırt etmeyen kalıplar: kanunun ve kurumun adı ile `kişisel verilerin işlenmesi [şartları]`; madde göndermesi (`madde 12`, `md 12`, `5 maddesinin`,
 * `5/2`, kanun adından sonra `KVKK 12`); yıl; `hukuka aykırı`. Tek başına `veri güvenliği`, `kamu kurumu`, `yerleşim koruması` bunlara girmez.
 */
const KALIP_RE = new RegExp(
  "(?<![^ ])(?:" +
    [
      `kişisel veri${CEKIM}(?: (?:koruma|korunma${CEKIM}|işlen?me${CEKIM}(?: şart${CEKIM})?)(?![^ ]))?(?: kurum${CEKIM})?`,
      `(?:kvkk?|koruma) kurum${CEKIM}`,
      `(?:(?:${SAYI}|birinci|ikinci|üçüncü|dördüncü|beşinci) )?(?:(?:madde|fıkra|ben[dt])${CEKIM}|md|mad|m)(?![^ ])(?: ${SAYI})*`,
      "(?:m|madde_)\\p{N}+",
      `(?<=(?<![^ ])${KANUN} )${SAYI}`,
      "\\p{N}{1,2}(?:[./]\\p{N}{1,2})+",
      `(?:19|20)\\p{N}{2}(?: yıl${CEKIM})?`,
      "(?:hukuka )?aykırı",
    ].join("|") +
    ")(?![^ ])",
  "gu",
);

/** Liste kurumlarında tek sözcük sayılan bağlı sözler: «işe» tek başına her şeyi getirir. KVKK'ya uygulanmaz. */
const SITE_SOZCUK_RE = new RegExp(`işe\\s+(?:al[ıi]m|al[ıi]nma|başvuru|iade)\\p{L}*|${SOZCUK_RE.source}`, "giu");

function sozcuklereAyir(sorgu: string, sozcukRe = SOZCUK_RE): Sozcuk[] {
  const metin = sorgu.normalize("NFC");
  let son = 0;
  const sozcukler = [...metin.matchAll(sozcukRe)].map((m): Sozcuk => {
    const ayrik = /\S/.test(metin.slice(son, m.index));
    son = m.index + m[0].length;
    const s = { yazim: m[0].replace(/\s+/g, " "), normal: normalMetin(m[0]) };
    return { ...s, ayrik, atilir: durakMi(s) || AYIRT_ETMEYEN_RE.test(s.normal) || TERIM_RE.test(s.normal) };
  });
  const dizi = sozcukler.map((s) => (s.normal.includes(" ") ? s.yazim.replace(/ /g, "_") : s.normal)).join(" ");
  const sira = (konum: number): number => dizi.slice(0, konum).split(" ").length - 1;
  for (const m of dizi.matchAll(KALIP_RE)) for (const s of sozcukler.slice(sira(m.index), sira(m.index + m[0].length) + 1)) s.atilir = true;
  return sozcukler;
}

/** Bunların ardındaki ad başka bir kavramdır (`açık rıza`, `gizli kamera`); tek başlarına aranmazlar. */
const ONAD =
  "açık|özel|yurt|meşru|eski|yeni|ayrı|aynı|sosyal|yüz|idari|hukuki|akıllı|canlı|gizli|kapalı|kayıtlı|sesli|toplu|yazılı|gerekçeli|görüntülü|hatalı|imzalı|kameralı|reçeteli|rızalı|sözleşmeli|süreli|şifreli|geçici";
/** Ardındaki ada bağlı sözcükler ve sayı (`72 saat`): bunlardan sonra bölünmez, iyelik ekli de sayılmazlar. Liste kapalıdır: `-i` ekine bakan kalıp `taksi`, `nakli`, `haczi`yi de sıfat sayıyordu. */
const ARDINA_BAGLI_RE = new RegExp(`^(?:${ONAD}|adli|askeri|cezai|dini|fiili|kanuni|maddi|mali|manevi|medeni|milli|resmi|siyasi|tıbbi|ticari|kredi|biyometrik|genetik|elektronik|dijital|mobil|çevrimiçi|finansal|otomatik|psikolojik|uzaktan|\\p{N}+)$`, "u");
/**
 * İyelik ekiyle bitiyor gibi mi (`kaydı`, `ihlali`). Dışarıda: kendisi dar ünlüyle biten yaygın adlar, `-cı` (`öğrenci`) ve ünsüzden sonra `-lı` (`emekli`, `uyruklu`: sıfat da ad da olabilir, ardından bölmek
 * yasak değildir). Bu iki kalıba benzeyen iyelikli adlar (`borcu`, `sonucu`; `nakli`, `aslı`) kapalı listeyle ayrılır.
 */
const EKSIZ_RE = /^(?:veri|işyeri|müşteri|bilgi|mesai|başvuru|davalı|kamu|kapı|komşu|konu|sayı|sızıntı|sigortalı|soru|şüpheli|tapu|tedavi|toplantı|vergi|yazı|yetkili)$|kişi$|(?<!^(?:ama|bor|gü|ihtiya|ila|inan|sonu|su|süre))[cç][ıiuü]$|^(?!(?:ak|as|kat|nak|nes|oğ|şek)l[ıiuü]$).*[^aeıioöuü]l[ıiuü]$/u;
const iyelikli = (normal: string): boolean => /[ıiuü]$/u.test(normal) && !EKSIZ_RE.test(normal) && !ARDINA_BAGLI_RE.test(normal);
/** Tamlayan eki düşer (`kaydının`, `numarasının`): iyelikli sözcük çekimlenince de önündeki addan ayrılmaz. */
const yalin = (normal: string): string => normal.replace(/(?<=[ıiuü])n[ıiuü]n$/u, "");

/** Bir sözün içinde kalabilir (`veri ihlali`, `açık rıza`, `kamu kurumu`, `test sonucu`, `72 saat`) ama tek başına aranmaz: hemen her kararda geçer. */
const YALNIZ_ARANMAZ_RE = new RegExp(`^(?:(?:veri|kurum|işlen?me|sonu[cç]|ama[cç]|bilgi|inceleme|şikayet)${CEKIM}|emsal|örnek|amaçlı|${ONAD}|hukuka|teknik|\\p{N}+)$`, "u");
const ayirtEder = ({ normal, atilir }: Sozcuk): boolean => !atilir && !YALNIZ_ARANMAZ_RE.test(normal) && !HER_KARARDA.some((s) => s.startsWith(normal));

/** Atılan sözcük ve noktalama sorguyu bitişik öbeklere böler; ayırt eden sözcüğü olmayan öbek düşer. */
function obeklereAyir(sozcukler: readonly Sozcuk[]): Sozcuk[][] {
  const obekler: Sozcuk[][] = [[]];
  for (const s of sozcukler) {
    if (s.atilir || s.ayrik) obekler.push([]);
    if (!s.atilir) obekler.at(-1)!.push(s);
  }
  return obekler.filter((o) => o.some(ayirtEder));
}

/**
 * Öbeği iki bitişik parçaya böler (iki sözcüklü öbek sözcüklerine ayrılır); ayırt eden sözcüğü olmayan parça düşer. Ortadan böler; ama tamlama iyelik ekiyle bittiğinden (`kamera kaydı`, `veri ihlali bildirimi`)
 * ekli sözcükten sonrası bir sözcük daha yakın, öncesi bir sözcük daha uzak sayılır. Eşitlikte öndeki yer.
 */
function ikiyeBol(obek: readonly Sozcuk[]): Sozcuk[][] {
  const orta = Math.ceil(obek.length / 2);
  const puan = (k: number): number => Math.abs(k - orta) + Number(iyelikli(yalin(obek[k]!.normal))) - Number(iyelikli(obek[k - 1]!.normal));
  const yer = obek.length < 3 ? undefined : [...obek.keys()].filter((k) => k > 0 && !ARDINA_BAGLI_RE.test(obek[k - 1]!.normal)).sort((a, b) => puan(a) - puan(b))[0];
  return (yer === undefined ? obek.map((s) => [s]) : [obek.slice(0, yer), obek.slice(yer)]).filter((p) => p.some(ayirtEder));
}
/** Üç sözcükten uzun sözün yalnız son parçası (asıl ad sondadır: `işyerinde çalışanların kamera kaydı`). */
const kisalt = (soz: Sozcuk[]): Sozcuk[] => (soz.length > SOZ_AZAMI_SOZCUK ? kisalt(ikiyeBol(soz).at(-1)!) : soz);

/**
 * Boş dönen çok sözcüklü sorgunun yerine sırayla aranacak sözler (`kisaSozleAra` ilk ikisini arar): birden çok öbek varsa öbekler, tek öbek varsa iki parçası. Tek söz kaldıysa (`kamera kaydı kararı`) onu parçaları
 * izler. Tek sözcüklü sorguda boştur; sözcükler atılmadan önce sayılır, yoksa `kvkk kamera`da `kamera` aranmazdı.
 */
export function kisaSozler(sorgu: string, sozcukRe = SOZCUK_RE): string[] {
  const sozcukler = sozcuklereAyir(sorgu, sozcukRe);
  if (sozcukler.length < 2) return [];
  const obekler = obeklereAyir(sozcukler);
  const sozler = (obekler.length === 1 && obekler[0]!.length > 2 ? ikiyeBol(obekler[0]!) : obekler).map(kisalt);
  if (sozler.length === 1) sozler.push(...ikiyeBol(sozler[0]!));
  if (sozler.length === 0) sozler.push(...sozcukler.filter((s) => TERIM_RE.test(s.normal)).map((s) => [s]));
  const tekil = new Map(sozler.map((p) => [p.map((s) => s.normal).join(" "), p.map((s) => s.yazim).join(" ")]));
  return [...tekil.values()].filter((soz) => soz !== sorgu.trim().replace(/\s+/g, " "));
}

type TamamParca = Extract<KaynakSonucu, { tamam: true }>;
/** Site söze hiç sonuç vermedi. Tarih süzgecinin boşalttığı sayfa böyle değildir: onda `toplam` doludur. */
const siteBos = (p: KaynakSonucu): boolean => p.tamam && p.ogeler.length === 0 && p.toplam === 0;
const tavanli = (p: TamamParca): boolean => p.uyarilar.includes("sonuc_tavani_kesildi");

type BulunanSoz = { soz: string; parca: TamamParca };
/**
 * `durumlar`: notta her sözün yanında yazan sonuç. `son`: sonuç veren son çağrının kova durumu. `ret`: ek isteği bekçi geri çevirdiyse ne zaman yeniden deneneceği (`bekciReddiNotu`). `sureYetmedi`: bir söz istek
 * hakkı varken süre kalmadığı için aranmadı.
 */
type KisaArama<S> = { bulunan: BulunanSoz[]; durumlar: string[]; son: S | null; ret: string | null; sureYetmedi: boolean };

/** Sözleri sırayla arar: en çok `EK_ISTEK_AZAMI` istek, süre yettikçe; kaynak hata verirse durur. Sonuç veren sözün içindeki daha kısa söz ayrıca aranmaz. */
async function kisaSozleAra<S extends { parcalar: KaynakSonucu[] }>(kaynak: string, sozler: readonly string[], ara: (soz: string) => Promise<S>, sureVar: () => boolean): Promise<KisaArama<S>> {
  const k: KisaArama<S> = { bulunan: [], durumlar: [], son: null, ret: null, sureYetmedi: false };
  let kalan = EK_ISTEK_AZAMI;
  for (const soz of sozler) {
    if (k.bulunan.some((b) => ` ${b.soz} `.includes(` ${soz} `))) continue;
    if (kalan === 0 || !sureVar()) {
      k.sureYetmedi ||= kalan > 0;
      k.durumlar.push(`«${soz}» (aranmadı)`);
      continue;
    }
    kalan -= 1;
    const s = await ara(soz);
    const parca = s.parcalar[0]!;
    if (!parca.tamam) {
      kalan = 0;
      k.sureYetmedi = parca.sebep === "zaman_asimi";
      k.ret = bekciReddiNotu(kaynak, parca);
      k.durumlar.push(`«${soz}» (aranamadı: ${parca.sebep})`);
    } else if (siteBos(parca)) {
      k.durumlar.push(`«${soz}» (sonuç yok)`);
    } else {
      k.bulunan.push({ soz, parca });
      k.durumlar.push(`«${soz}» (${tavanli(parca) ? "en az " : ""}${parca.toplam} karar)`);
      k.son = s;
    }
  }
  return k;
}

/** Sonuç veren sözlerin tek parçası: ikisinde de çıkan sayfa bir kez durur (anahtar karar numarası değil sayfadır: iki sayfa aynı numarayı taşıyabilir), `toplam` ikisinin toplamıdır (`kisaSozNotu` söyler). */
function parcalariBirlestir(kaynak: string, bulunan: readonly BulunanSoz[]): TamamParca {
  const parcalar = bulunan.map((b) => b.parca);
  const ogeler = new Map(parcalar.flatMap((p) => p.ogeler).map((o) => ["resmi_link" in o ? o.resmi_link : o, o]));
  return { kaynak, tamam: true, ogeler: [...ogeler.values()], toplam: parcalar.reduce((t, p) => t + p.toplam, 0), uyarilar: benzersiz(parcalar.flatMap((p) => p.uyarilar)) };
}

const secenekler = (sozler: readonly string[]): string => sozler.map((s) => `«${s}»`).join(" ya da ");

/** `toplamVar`: zarfta `toplam` dolu (tarih süzgeci bütün kararları elediyse boştur). */
function kisaSozNotu(kaynak: string, sorgu: string, { bulunan, durumlar }: KisaArama<unknown>, toplamVar: boolean, devamVar = tavanli): string {
  const bas = `${kaynak}: «${sorgu}» sonuç vermedi`;
  if (bulunan.length === 0) return `${bas}${durumlar.length === 0 ? "" : `; kısa sözle arama: ${durumlar.join(", ")}`}. Daha kısa sözle yeniden arayın: kararda bitişik geçen 1–3 sözcük (örn. kamera kaydı)`;
  const kimin = bulunan.length === 1 ? `«${bulunan[0]!.soz}» sözünündür` : "bu sözlerin toplamıdır (ikisinde de çıkan karar iki kez sayılır)";
  const devami = bulunan.filter((b) => devamVar(b.parca)).map((b) => b.soz);
  return [
    `${bas}, yerine kısa söz arandı: ${durumlar.join(", ")}`,
    ...(toplamVar ? [`toplam ${kimin}, «${sorgu}» için karar sayısı değildir`] : []),
    ...(devami.length === 0 ? [] : [`Sonraki sayfa için sorguya yalnız ${secenekler(devami)} yazın`]),
  ].join(". ");
}

// İlgi sırası

/**
 * Konusunda (`daire`) sorgudaki sözcüklerden en çoğu geçen karar önce, eşitlikte yeni tarihli önce (tarihsiz sonda); hiçbir karar düşmez. Ayırt etmeyen sözcükler (`kişisel veri`) yalnız eşitlikte sayılır: hemen her
 * konuda geçerler, `kişisel veri kamera` arayanın önüne kamerasız kararı koyarlardı. Bağlaç sayılmaz.
 */
function ilgiyeGoreSirala(ogeler: readonly Sonuc[], sorgu: string): Sonuc[] {
  const tekil = new Map(sozcuklereAyir(sorgu).filter((s) => !durakMi(s)).map((s) => [s.normal, s]));
  // Terimler karar başına değil çağrı başına bir kez hesaplanır. `e-posta` ve `ilgili kişi`nin bütün parçaları konuda geçmelidir (`e-ticaret`, `e-posta` değildir).
  const sozcukler = [...tekil.values()].map((s) => ({ ayirt: ayirtEder(s), parcalar: s.normal.split(" ").map(sozcukTerimleri) }));
  const puanli = ogeler.map((oge) => {
    const karar = oge.tip === "karar" ? oge : null;
    const konu = konuTerimleri(karar?.daire ?? "");
    const gecen = sozcukler.filter((s) => s.parcalar.every((terimler) => terimler.some((t) => konu.has(t))));
    return { oge, ayirtEden: gecen.filter((s) => s.ayirt).length, hepsi: gecen.length, tarih: karar?.karar_tarihi ?? "" };
  });
  return puanli.sort((a, b) => b.ayirtEden - a.ayirtEden || b.hepsi - a.hepsi || (a.tarih < b.tarih ? 1 : a.tarih > b.tarih ? -1 : 0)).map((p) => p.oge);
}

// --- bitişik arayan liste kurumları ------------------------------------------------------------------------------------

/** Sitesi sözü bitişik aradığı ölçülen liste kurumları (canlı, 29 Aralık 2026). Ölçülmeyen (rekabet) eklenmez. */
const BITISIK_ARAYAN: ReadonlySet<string> = new Set(["rtuk", "tihek", "tbb", "sayistay"]);
const SAYFASIZ: ReadonlySet<string> = new Set(["rtuk"]);
// Aşağıdakiler `normalMetin` biçimindeki tek sözcüğe bakar. `cezaevi` ve «işe alım» genel değildir.
/** Her kurumda tek başına konu olmayan sözcük. */
const GENEL_SOZCUK_RE = new RegExp(`^(?:işe|nedeniyle|yasak|yasağ[ıi]${CEKIM}|(?:ihlal|haber|yay[ıi]n|karar|ceza|başvuru|şikayet|süre|düzeltme|koşul|ilke|yükümlülü[kğ])${CEKIM}|cezas[ıi]${CEKIM})$`, "u");
/** Yardımcı eylem (`etmemesi`, `bırakma`): sözün içinde kalır (`takip etmeme`), tek başına aranmaz. */
const YARDIMCI_EYLEM_RE = /^(?:etme|bırakma|yapma|olma|verme|kullanma)\p{L}*$/u;
/** Kurumun kendi konusunu anlatan, hemen her kararında geçen sözcükler. */
const KURUM_GENEL_RE: Readonly<Record<string, RegExp>> = {
  sayistay: new RegExp(`^(?:(?:sayıştay|belediye|ödeme|fazla|kamu|zarar|mevzuat|sorumlu|sorumlulu[kğ]|memur|ilam)${CEKIM})$`, "u"),
  tihek: new RegExp(`^(?:(?:ayr[ıi]mc[ıi]l[ıi][kğ]|eşitli[kğ]|muamele|insan|hak|hakk|tihek)${CEKIM})$`, "u"),
  rtuk: new RegExp(`^(?:(?:kanal|program|televizyon|radyo|rtük)${CEKIM})$`, "u"),
  tbb: new RegExp(`^(?:(?:avukat|avukatl[ıi][kğ]|disiplin|baro|dosya|müvekkil|dava|icra|tbb)${CEKIM})$`, "u"),
};
const kurumGeneliMi = (kurum: string, sozcuk: string): boolean => KURUM_GENEL_RE[kurum]?.test(sozcuk) === true;
const genelMi = (kurum: string, sozcuk: string): boolean => GENEL_SOZCUK_RE.test(sozcuk) || YARDIMCI_EYLEM_RE.test(sozcuk) || kurumGeneliMi(kurum, sozcuk);
/** Bütünü genel olan söz («yayın ihlali») aranmaz; hiç konu sözü kalmazsa ilk aramanın yanıtı durur. */
const genelSozMu = (kurum: string, soz: string): boolean => {
  const normal = normalMetin(soz);
  return normal !== "işe alım" && normal.split(" ").every((s) => genelMi(kurum, s));
};

/** İkiliye de tek söze de girmeyen bağlayıcı, tarih sözü ve ortaç (`olduğu`, `edilen`, `yapılmadığına`). */
const BAGLAYICI_RE = /^(?:olan|olarak|için|nedeniyle|nedenleri|sebebiyle|gerekçesiyle|temelinde|gibi|ile|üzere|dair|ilişkin|göre|dolayı|kadar|yönelik|içeren|içinde|edilen|yapılan|verilen|tarihli|sayılı|yılında|hariç|almadan|\p{L}+[dt][ıiuü][ğg][ıiuü]\p{L}*)$/u;
const ZAMAN_RE = /^(?:süre\p{L}*|zaman\p{L}*|uzun|sonra|önce|gün\p{L}{0,3}|ay|yıl\p{L}{0,3}|kez)$/u;
/** Olumsuz eylem adı (`etmeme`, `vermemesi`, `açmama`): TBB'nin konusu çoğu kez ad ve bu eylemdir. */
const OLUMSUZ_EYLEM_RE = /(?:mama|meme)(?:s[ıi]\p{L}{0,3}|y[ae]|l[ıi]k)?$/u;
const OLUMLU_EYLEM_RE = /^(?:etme|verme)\p{L}*$/u;
/** Tek başına konu göstermeyen sıfat (ikili de onunla bitmez: `cezaevinde kötü`) ve çekimli eylem. */
const SIFAT_RE = new RegExp(`^(?:${ONAD}|kötü|kötüye|karşı|eşit|genel|fazla)$`, "u");
const CEKIMLI_EYLEM_RE = /(?:m[ae]d[ıi]|m[ıi]yor|m[ıi]ş)$/u;
/** Yalın olmayan (yönelme, bulunma, ayrılma, tamlayan) ad: yalın olan önce denenir. */
const CEKIMLI_RE = /^(?!.*m[ae]d[ae]n$).*(?:[ae]|[dt][ae]n?|n[ıiuü]n)$/u;

/** Edilgen ya da mastar eylem adı (`ödenmesi`, `aşılmasına`, `yayınlamak`) tek başına konu göstermez, pek çok kararı getirir. */
const EYLEM_ADI_RE = /(?:[ıiuü]l|n)m[ae]s[ıi](?:n[ae]|n[ıi]n|n[dt][ae]n?|yl[ae])?$|\p{L}{2}m[ae]k$/u;

type SiteSozcugu = Sozcuk & { dislandi: boolean };
const aranamaz = (s: SiteSozcugu): boolean => s.atilir || s.dislandi || /\p{N}/u.test(s.normal) || BAGLAYICI_RE.test(s.normal);

/** İkilinin sırası: olumsuz eylem, sonra «etme/verme», sonra ötekiler; süre sözlü ikili sondadır. */
function ikiliSirasi(normal: string): number {
  const sozcukler = normal.split(" ");
  if (sozcukler.some((s) => ZAMAN_RE.test(s))) return 3;
  const son = sozcukler.at(-1)!;
  return OLUMSUZ_EYLEM_RE.test(son) ? 0 : OLUMLU_EYLEM_RE.test(son) ? 1 : 2;
}

/**
 * İki yuva, sırayla denenir: (1) sorguda yan yana duran en iyi iki sözcük (kurumun genel sözcüğü içinde kalabilir: `kötü muamele`), (2) her zaman ayırt eden tek sözcük, varsa (`engelli`); yoksa yuva boş kalır. Tek başına genel,
 * sayı, dışlanan söz ve bağlayıcı yedek olmaz. İkili yoksa iki yuvayı tek sözler doldurur. Kişi adı ayırt edilemez; yalnız `Av. Ad Soyad` atılır.
 */
function siteSozleri(kurum: string, sorgu: string): string[] {
  if (!BITISIK_ARAYAN.has(kurum) || (kurum === "sayistay" && sayistayIlamNosu(sorgu) !== null)) return [];
  const duz = sorgu.replace(/(?<![\p{L}])Av\.\s*(?:\p{Lu}[\p{L}]*\s*){1,2}/gu, ", ").replace(/[\p{L}]+\s+hariç(?![\p{L}])/giu, ", ");
  const kalan = new Set(sozcuklereAyir(dislananlarsiz(duz), SITE_SOZCUK_RE).map((s) => s.normal));
  const sozcukler = sozcuklereAyir(duz, SITE_SOZCUK_RE).map((s): SiteSozcugu => ({ ...s, dislandi: !kalan.has(s.normal) }));
  if (sozcuklereAyir(sorgu, SITE_SOZCUK_RE).length < 2) return [];
  const sorguNormal = normalMetin(sorgu);
  const uygun = (soz: string): boolean => normalMetin(soz) !== sorguNormal && !genelSozMu(kurum, soz);

  // «işe alınmama» gibi bağlı söz kendi başına ikilidir.
  const bagli = sozcukler.filter((s) => s.normal.includes(" ") && !aranamaz(s)); // «2026/907» de böyle görünür: `aranamaz` eler
  const yanYana = sozcukler
    .slice(1)
    .map((b, i) => [sozcukler[i]!, b] as const)
    .filter(([a, b]) => !aranamaz(a) && !aranamaz(b) && !b.ayrik && !a.normal.includes(" ") && !b.normal.includes(" ") && !SIFAT_RE.test(b.normal));
  const genelSayisi = (normal: string): number => normal.split(" ").filter((s) => genelMi(kurum, s)).length;
  // TBB'de «avukat reklam» yerine «reklam yasağı».
  const baslayan = (normal: string): number => Number(kurum === "tbb" && kurumGeneliMi(kurum, normal.split(" ")[0]!));
  const ikili = [...bagli.map((s) => s.yazim), ...yanYana.map(([a, b]) => `${a.yazim} ${b.yazim}`)]
    .filter(uygun)
    .map((soz) => ({ soz, normal: normalMetin(soz) }))
    .sort((x, y) => ikiliSirasi(x.normal) - ikiliSirasi(y.normal) || genelSayisi(x.normal) - genelSayisi(y.normal) || baslayan(x.normal) - baslayan(y.normal))[0];

  const birincide = new Set(ikili?.normal.split(" "));
  const tekler = sozcukler
    .filter((s) => !aranamaz(s) && ayirtEder(s) && !s.normal.includes(" ") && s.normal.length > 2 && !ZAMAN_RE.test(s.normal) && !SIFAT_RE.test(s.normal) && !CEKIMLI_EYLEM_RE.test(s.normal) && !EYLEM_ADI_RE.test(s.normal) && uygun(s.yazim))
    .sort((a, b) => Number(birincide.has(a.normal)) - Number(birincide.has(b.normal)) || Number(CEKIMLI_RE.test(a.normal)) - Number(CEKIMLI_RE.test(b.normal)) || b.normal.length - a.normal.length);

  return [...(ikili === undefined ? [] : [ikili.soz]), ...tekler.map((s) => s.yazim)].slice(0, EK_ISTEK_AZAMI);
}
/** `toplu_sorgu`nun ayıracağı ek istek (yalnız 1. sayfa). */
export const siteKisaSozIstegi = (kurum: string, { sorgu = "", sayfa = 1 }: { sorgu?: string | undefined; sayfa?: number | undefined }): number =>
  sayfa === 1 ? Math.min(EK_ISTEK_AZAMI, siteSozleri(kurum, sorgu.trim()).length) : 0;

/** İki söz de sonuç verdiyse ajan ikinci grubun geniş sözün olduğunu bilsin. */
const siraNotu = (kurum: string, bulunan: readonly BulunanSoz[]): string[] =>
  bulunan.length < 2 ? [] : [`${kurum}: önce «${bulunan[0]!.soz}» sözünün kararları, ardından «${bulunan[1]!.soz}» sözününkiler listelenir (geniş söz: konuyla ilgisi daha zayıf olabilir)`];

function siteKisaSozYolu(kurum: string, sayfaSatiri: number): KisaSozYolu | undefined {
  if (!BITISIK_ARAYAN.has(kurum)) return undefined;
  return async ({ sorgu, sayfa, ara, sureVar }) => {
    const sozler = siteSozleri(kurum, sorgu);
    if (sozler.length === 0) return null;
    if (sayfa > 1) return { secilen: null, sureYetmedi: false, notlar: [`${kurum}: kısa sözle arama yalnız 1. sayfada yapılır; oradaki kararlar kısa sözle bulunduysa sonraki sayfa için sorguya o sözü yazın: ${secenekler(sozler)}`] };
    const kisa = await kisaSozleAra(kurum, sozler, ara, sureVar);
    const ret = kisa.ret === null ? [] : [kisa.ret];
    if (kisa.son === null) return { secilen: null, sureYetmedi: kisa.sureYetmedi, notlar: [...(kisa.durumlar.length === 0 ? [] : [`${kurum}: kısa sözle de bulunmadı: ${kisa.durumlar.join(", ")}`]), ...ret] };
    const parca = parcalariBirlestir(kurum, kisa.bulunan);
    const sayfasiz = SAYFASIZ.has(kurum); // formunun sayfası yok: «sonraki sayfa» denmez
    const sayfaliDevam = (p: TamamParca): boolean => !sayfasiz && (tavanli(p) || p.toplam > sayfaSatiri);
    const kesik = sayfasiz && kisa.bulunan.some((b) => tavanli(b.parca));
    return {
      // Yuva sırası korunur (ilk sözün kararları önde, her grup sitenin sırasında): geniş sözün yenileri isabetli kararı gömmesin.
      secilen: { parca, sorgu: kisa.bulunan.map((b) => b.soz).join(" "), son: kisa.son },
      sureYetmedi: kisa.sureYetmedi,
      notlar: [],
      // `toplamVar` ancak süzgeçten sonra bilinir.
      bulunanNotlari: (toplamVar) => [kisaSozNotu(kurum, sorgu, kisa, toplamVar, sayfaliDevam), ...siraNotu(kurum, kisa.bulunan), ...(kesik ? [`${kurum}: her sözün yalnız ilk ${sayfaSatiri} sonucu verilir`] : []), ...ret],
    };
  };
}

/** `sureYetmedi`: ek arama süre kalmadığı için yapılmadı ya da yanıtsız kaldı. Zarfta yalnız notu vardır («(aranmadı)»); `toplu_sorgu` işi buradan eksik sayar, tekli aracın yanıtı değişmez. `kapsam`: konu yalnız kurum bültenlerinde aranıyorsa. */
export type KurumKarariAraDetayi = { zarf: Zarf; sureYetmedi: boolean; kapsam?: KonuKapsami };

async function kvkkAra(baglam: AracBaglami, g: KurumKarariAraGirdisi): Promise<KurumKarariAraDetayi> {
  const sorgu = g.sorgu === undefined ? "" : g.sorgu.trim();
  const sorunlar: string[] = [];
  if (g.sayfa !== undefined && g.sayfa > KVKK_SAYFA_EN_COK) sorunlar.push(`sayfa: kvkk için en çok ${KVKK_SAYFA_EN_COK} olabilir`);
  if ([...sorgu].length > KVKK_SORGU_AZAMI_KARAKTER) sorunlar.push(`sorgu: kvkk için en çok ${KVKK_SORGU_AZAMI_KARAKTER} karakter olabilir`);
  if (g.tarih_baslangic !== undefined && g.tarih_bitis !== undefined && g.tarih_baslangic > g.tarih_bitis) sorunlar.push("tarih_baslangic: tarih_bitis'ten sonra olamaz");
  if (sorunlar.length > 0) throw new GirdiHatasi(sorunlar);

  const parametreler: Record<string, unknown> = {
    ...(sorgu === "" ? {} : { sorgu }),
    ...(g.tarih_baslangic === undefined ? {} : { tarih_bas: g.tarih_baslangic }),
    ...(g.tarih_bitis === undefined ? {} : { tarih_bit: g.tarih_bitis }),
    ...(g.sayfa === undefined ? {} : { sayfa: g.sayfa }),
  };
  const notlar = [sorgu === "" ? KVKK_SIRA_NOTU : KVKK_ILGI_SIRASI_NOTU];
  const uyarilar: string[] = [];
  if (g.sayfa_boyutu !== undefined) {
    uyarilar.push("filtre_yok_sayildi");
    notlar.push(KVKK_SAYFA_BOYUTU_NOTU);
  }
  if (g.tarih_baslangic !== undefined || g.tarih_bitis !== undefined) notlar.push(KVKK_TARIH_NOTU);
  if (sorgu !== "") notlar.push(KVKK_ARAMA_NOTU);
  const uygulanmayanTur = turNotu(KVKK_KURUL, KVKK_TURU, g.tur);
  if (uygulanmayanTur !== null) {
    uyarilar.push("filtre_yok_sayildi");
    notlar.push(uygulanmayanTur);
  }

  const butce = yeniButce(baglam);
  try {
    const ara = (ek: Record<string, unknown>): Promise<ParcaSonuclari> => parcalariCalistir(baglam, [{ kaynak: KVKK_KURUL, islem: "ara", parametreler: { ...parametreler, ...ek } }], butce);
    let s = await ara({});
    let parca = s.parcalar[0]!;
    const sozler = kisaSozler(sorgu);
    let kisa: KisaArama<ParcaSonuclari> | null = null;
    if ((g.sayfa ?? 1) > 1) {
      if (sozler.length > 0 && !parca.tamam && parca.ayrinti === "sayfa_toplamin_otesinde") {
        notlar.unshift(`kvkk: kısa sözle arama yalnız 1. sayfada yapılır; oradaki kararlar kısa sözle bulunduysa sonraki sayfa için sorguya o sözü yazın: ${secenekler(sozler)}`);
      }
    } else if (siteBos(parca) && sozcuklereAyir(sorgu).length > 1) {
      kisa = await kisaSozleAra(KVKK_KURUL, sozler, (soz) => ara({ sorgu: soz }), () => butce.bitis - saatAl(baglam).simdi() >= SAYFA_ISTEGI_PAYI_MS);
      if (kisa.son !== null) {
        s = kisa.son;
        parca = parcalariBirlestir(KVKK_KURUL, kisa.bulunan);
        uyarilar.push("sorgu_dar_olabilir");
      }
    }
    const ogeler = parca.tamam ? ilgiyeGoreSirala(parca.ogeler, sorgu) : [];
    const aranan = metindekiKvkkKarari(sorgu);
    if (!parca.tamam && yanitsizKaldi(parca.sebep)) notlar.push(KVKK_YANITSIZ_NOTU);
    // `sonuc_tavani_kesildi`: ortadaki sayfada `toplam` kesin değil alt sınırdır (adaptör son sayfada kesin sayar); not olmadan sayı kesin sanılırdı. Kısa sözlerin sayısını kendi notu söyler.
    if (kisa !== null) notlar.unshift(kisaSozNotu(KVKK_KURUL, sorgu, kisa, ogeler.length > 0), ...(kisa.ret === null ? [] : [kisa.ret]));
    else if (parca.tamam && tavanli(parca)) notlar.push(KVKK_TOPLAM_NOTU);
    if (aranan !== null && !ogeler.some((o) => o.tip === "karar" && o.kimlik === kvkkKimligi(aranan))) {
      const no = kvkkKararNoMetni(aranan);
      notlar.unshift(`kvkk: ${no} karar numarasıysa arama değil kurum_karari_getir kullanın (karar_id: ${no})${parca.tamam ? "; gelen listede bu numara görünmüyor" : ""}`);
    }
    const zarf = zarflariBirlestir([parca.tamam ? { ...parca, ogeler } : parca], s.engeller, s.bozukKanaryalar, { simdi: saatAl(baglam).simdi(), sorgu: { ...g }, notlar, uyarilar: benzersiz(uyarilar), kapsamNotu: null });
    if (ogeler.length > 0) await arkaPlanda(baglam, () => kunyeKaydet(baglam.env, ogeler), "onbellek_hatasi");
    return { zarf, sureYetmedi: kisa?.sureYetmedi === true };
  } finally {
    butce.birak();
  }
}

async function kvkkGetirZarfi(baglam: AracBaglami, g: KurumKarariGetirGirdisi): Promise<Zarf> {
  if (g.karar_id === undefined) throw new GirdiHatasi(["karar_id: kvkk için zorunlu (tr://kurul/kvkk/2024-2196, kvkk:2024-2196, 2024/2196 ya da karar sayfası adresi)"]);
  const hedef = kvkkKararKimligiCoz(g.karar_id);
  if (hedef === null) {
    throw new GirdiHatasi(["karar_id: biçim tanınmadı; tr://kurul/kvkk/<yıl>-<no>, kvkk:<yıl>-<no>, <yıl>/<no> ya da https://www.kvkk.gov.tr/Icerik/<sayfa_no>/<ad> olmalı"]);
  }
  const depth = g.depth ?? ((g.sorgu ?? "").trim() === "" ? "full" : "extract");
  const derinlikli = [g.depth, g.sorgu, g.max_tokens, g.devam_imleci].some((alan) => alan !== undefined);
  const sorgu: Record<string, unknown> = { ...g, ...(derinlikli ? { depth } : {}) };
  const { zarf, belge } = await kvkkKarariGetir(baglam, hedef, sorgu);
  if (zarf.durum !== "sonuc_var" || belge === undefined) {
    const yanitsiz = zarf.kaynaklar_durumu.some((d) => d.kaynak === KVKK_KURUL && yanitsizKaldi(d.sebep));
    return Zarf.parse({ ...zarf, sorgu, ...(yanitsiz ? { sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: [...zarf.sorgu_yorumu.notlar, KVKK_YANITSIZ_NOTU] } } : {}) });
  }
  const atif = atifSaglayici(belge);
  const cikti = belgeGorunumu(belge, "ana", { depth, sorgu: g.sorgu, max_tokens: g.max_tokens, devam_imleci: g.devam_imleci, atiflar: atif.saglayici });
  const { gorunum, uyarilar, notlar: ozutNotlari, iskelet } = cikti;
  const uyari = benzersiz([...zarf.uyari, ...uyarilar]);
  const sonuc = Zarf.parse({
    ...zarf,
    sorgu,
    uyari,
    sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: benzersiz([...zarf.sorgu_yorumu.notlar, ...ozutNotlari, ...(iskelet ? [TAM_METIN_IPUCU] : []), ...atif.notlar]) },
    belgeler: [gorunum],
    agent_action_hint: ajanIpucu({ durum: zarf.durum, uyari, kaynaklar_durumu: zarf.kaynaklar_durumu, kapsam_notu: zarf.kapsam_notu }),
  });
  return metniSigdir(sonuc, [cikti], undefined, { sorgu: depth !== "extract" });
}

// --- kurum adı -------------------------------------------------------------------------------------------------------

/** Girdideki kurum adı kısa adına çevrilir; `zarfaYaz` yanıtta çağıranın yazdığını geri koyar ve eşlemeyi nota yazar. Ad zaten kısa adsa ikisi de dokunmaz. */
function kurumEsle<T extends { kurum: string }>(girdi: T, m: Manifestler): { g: T; zarfaYaz: (z: Zarf) => Zarf } {
  const kurum = kurumAdiniCoz(girdi.kurum, m);
  if (kurum === girdi.kurum) return { g: girdi, zarfaYaz: (z) => z };
  return {
    g: { ...girdi, kurum },
    zarfaYaz: (z) => ({ ...z, sorgu: { ...z.sorgu, kurum: girdi.kurum }, sorgu_yorumu: { ...z.sorgu_yorumu, notlar: [...z.sorgu_yorumu.notlar, `kurum: «${girdi.kurum.trim()}» → ${kurum}`] } }),
  };
}

// --- araçlar --------------------------------------------------------------------------------------------------------

const durumSonucu = (z: Zarf | string): CallToolResult => (typeof z === "string" ? aracHatasi(z) : zarfSonucu(z));

/** Arama ya da (yalnız bozuk manifest kaydında) araç hatasının iletisi. Geçersiz girdi `GirdiHatasi` fırlatır. */
async function kurumAra(baglam: AracBaglami, girdi: unknown): Promise<KurumKarariAraDetayi | string> {
  const { g, zarfaYaz } = kurumEsle(girdiDogrula(KurumKarariAraGirdisi, girdi), baglam.manifestler);
  const ara = async (): Promise<KurumKarariAraDetayi | string> => {
    if (kvkkAktifMi(g.kurum, baglam.manifestler)) return kvkkAra(baglam, g);
    if (listeKurumuAktifMi(g.kurum, baglam.manifestler)) return kurumBelgeAra(baglam, g, g.kurum, siteKisaSozYolu(g.kurum, listeAyari(g.kurum, baglam.manifestler)!.sayfa_satiri ?? Infinity));
    const z = kurumDurumu(g, g, baglam.manifestler);
    return typeof z === "string" ? z : { zarf: z, sureYetmedi: false };
  };
  const s = await ara();
  return typeof s === "string" ? s : { ...s, zarf: zarfaYaz(s.zarf) };
}

/** `kurum_karari_ara`, kapalı ve bağlı olmayan kurum dâhil (`toplu_sorgu` çağırır). Geçersiz girdi `GirdiHatasi`, bozuk manifest kaydı `Error` fırlatır. */
export async function kurumKarariAraDetay(ctx: AracBaglami, girdi: unknown): Promise<KurumKarariAraDetayi> {
  const s = await kurumAra(ctx, girdi);
  if (typeof s === "string") throw new Error(s);
  return s;
}

/** `kurumKarariAraDetay`ın zarfı. */
export const kurumKarariAraZarfi = async (ctx: AracBaglami, girdi: unknown): Promise<Zarf> => (await kurumKarariAraDetay(ctx, girdi)).zarf;

/** Abonelik notu ikinci sıradadır: uzun yanıtın sonunda kaybolmasın, sonucun kendi notunun önüne de geçmesin. Sonraki sayfada yinelenmez; kaynak yanıt vermediyse iş bitmemiştir. `toplu_sorgu` notu kendi zarfına yazar, buradan geçmez. */
function abonelikNotuyla(z: Zarf, baglam: AracBaglami): Zarf {
  const not = abonelikNotu(baglam.env);
  if (not.length === 0 || z.durum === "kaynak_erisilemedi" || Number(z.sorgu["sayfa"] ?? 1) > 1) return z;
  const { notlar } = z.sorgu_yorumu;
  return { ...z, sorgu_yorumu: { ...z.sorgu_yorumu, notlar: [...notlar.slice(0, 1), ...not, ...notlar.slice(1)] } };
}

export const kurumKarariAra = guvenli("kurum_karari_ara", async (girdi: unknown, baglam: AracBaglami): Promise<CallToolResult> => {
  const s = await kurumAra(baglam, girdi);
  return durumSonucu(typeof s === "string" ? s : listeyiSigdir(abonelikNotuyla(s.zarf, baglam), () => "aramayı daraltın (sorgu, tarih) ya da reklam listesinde sayfa_boyutu'nu küçültün"));
});

export const kurumKarariGetir = guvenli("kurum_karari_getir", async (girdi: unknown, baglam: AracBaglami): Promise<CallToolResult> => {
  const { g, zarfaYaz } = kurumEsle(girdiDogrula(KurumKarariGetirGirdisi, girdi), baglam.manifestler);
  if (kvkkAktifMi(g.kurum, baglam.manifestler)) return zarfSonucu(zarfaYaz(await kvkkGetirZarfi(baglam, g)));
  if (listeKurumuAktifMi(g.kurum, baglam.manifestler)) return zarfSonucu(zarfaYaz(await kurumBelgeGetirZarfi(baglam, g, g.kurum)));
  const z = kurumDurumu(g, g, baglam.manifestler);
  return durumSonucu(typeof z === "string" ? z : zarfaYaz(z));
});

// --- açıklamalar -----------------------------------------------------------------------------------------------------

type EtkinKurum = { kurum: ListeKurumu; ayar: ListeBelgeAyari };
const etkinKurumlar = (m: Manifestler): EtkinKurum[] => LISTE_KURUMLARI.flatMap((kurum) => (listeKurumuAktifMi(kurum, m) ? [{ kurum, ayar: listeAyari(kurum, m)! }] : []));

/** Tanımı aynı olan kurumlar tek ayraçtadır: `a, b (belediye yönetmelikleri)`. Sıra ilk geçişindir. */
export const tanimlaGrupla = (kurumlar: readonly { kurum: string; tanim: string }[]): string[] =>
  benzersiz(kurumlar.map((k) => k.tanim)).map((tanim) => `${kurumlar.filter((k) => k.tanim === tanim).map((k) => k.kurum).join(", ")} (${tanim})`);

/** Açıklamaların ilk cümlesine yalnız o sınıfı taşıyan kurum etkinse giren sözler: aramada ve getirmede. */
const SINIF_SOZLERI = [["yonetmelik", ", belediye yönetmeliklerinde", ", belediye yönetmeliğini"], ["genel_emir", ", valilik genel emirlerinde", ", valilik genel emrini"]] as const;
/** Belediye ya da valilik mi? Adı kendini söyler, taşıdığı tür de aracın ilk cümlesindedir. */
const ilKaynagiMi = ({ ayar }: EtkinKurum): boolean => SINIF_SOZLERI.some(([sinif]) => sinif === ayar.sinif);
export const KURUM_ACIKLAMASI_AZAMI = 1_200;
/** `kvkk` liste kurumu değildir: tanımı burada yazılır. */
const KVKK_TANIMLI = "kvkk (kişisel veri, veri ihlali)";
/** `kurum` alanının açıklaması: `kvkk` ve etkin liste kurumları. İl kaynaklarının tanımı yazılmaz: türleri aracın ilk cümlesindedir. Uzunluk sınırı (`KURUM_ACIKLAMASI_AZAMI`)
 * kendi koyduğumuzdur: her istemciye yüklenen metni küçük tutar; adı bilmeyen ajanın konudan kurum bulmasına yetecek kadardır. */
export function kurumAciklamasi(m: Manifestler): string {
  const kurumlar = etkinKurumlar(m);
  const tanimli = kurumlar.filter((k) => !ilKaynagiMi(k)).map(({ kurum, ayar }) => ({ kurum, tanim: ayar.tanim }));
  return `Kurum: ${[KVKK_TANIMLI, ...tanimlaGrupla(tanimli), ...kurumlar.filter(ilKaynagiMi).map(({ kurum }) => kurum)].join(", ")}. Tam ad da olur.`;
}
const sinifSozleri = (m: Manifestler, sira: 1 | 2): string => SINIF_SOZLERI.map((s) => (etkinKurumlar(m).some(({ ayar }) => ayar.sinif === s[0]) ? s[sira] : "")).join("");

/** İlk dilimin açıklaması kurum kurum yazılmıştır; öbürlerininki manifestten kurulur. */
const ikinciDilim = (m: Manifestler): EtkinKurum[] => etkinKurumlar(m).filter(({ kurum }) => !ILK_DILIM.has(kurum));
/** Bulunma ekiyle: `rtuk ve tbb'de`, `rtuk, tbb ve tihek'te`. */
const BULUNMA_EKI: Readonly<Partial<Record<ListeKurumu, string>>> = { rtuk: "'te", tbb: "'de", tihek: "'te", btk: "'da", sayistay: "'da" };

function konuKurali(m: Manifestler): string {
  const siteli = ikinciDilim(m).filter(({ ayar }) => ayar.arama !== null).map(({ kurum }) => kurum);
  const listeli = ikinciDilim(m).some(({ ayar }) => ayar.arama === null);
  const listeliSoz = "kurumların sitesi aramasızdır: sözcükler yalnız belge başlıklarında aranır. ";
  if (siteli.length === 0) return listeli ? `Öbür ${listeliSoz}` : "";
  return `${siteli.join(", ").replace(/, (?=[^,]*$)/, " ve ")}${BULUNMA_EKI[siteli.at(-1)!] ?? " için"} sorgu sitenin aramasına gider${listeli ? `; öbür ${listeliSoz}` : ". "}`;
}

function metinKurali(m: Manifestler): string {
  const kurumlar = ikinciDilim(m);
  if (kurumlar.length === 0) return "Metni okunamayan belgede de yalnız künye ve resmî bağlantı döner. ";
  const metinsiz = kurumlar.filter(({ ayar }) => ayar.metin === "yok").map(({ kurum }) => kurum);
  const metinli = metinsiz.length < kurumlar.length ? "Öbür kurumlarda metin tam döner, sorgu yazılırsa yalnız ilgili bölümler. " : "";
  return `${metinli}${metinsiz.length === 0 ? "Metni" : `Metni verilmeyen (${metinsiz.join(", ")}) ya da`} okunamayan belgede yalnız künye ve resmî bağlantı döner. `;
}

// Açıklamalar Reklam Kurulu metninin verilip verilmediğini manifestten okur (`genel_adaptor.metin`): kapalıyken konu aranır ya da metin gelir denmez.
const reklamMetniKapali = (m: Manifestler): boolean => listeAyari("reklam", m)?.metin === "yok";
const spkMetniKapali = (m: Manifestler): boolean => listeAyari("spk", m)?.metin === "yok";
/** Metni verilmeyen bültenler, cümle başındaki hâliyle. */
const metinsizBultenler = (m: Manifestler): string => (spkMetniKapali(m) ? "reklam ve spk bülteninin" : "reklam bülteninin");
const SPK_ARA_SOZU = "spk'de konu aranmaz, bülten listesi döner; bir bültenin içinde aramak için numarasını ve konuyu kurum_karari_getir'e verin. ";
const SPK_GETIR_SOZU = "spk bülteninde sorgu yoksa içindekiler, varsa eşleşen kararlar, depth=full ile bütün bülten döner: kişi ve şirket adı gizlidir, kişi listelerinin, Yaptırımlar bölümündeki ve yaptırım sözü geçen kararlardaki tabloların satırları verilmez. ";

/** Açıklamadaki özne: etkin olan bitişik arayanlar. */
const bitisikSiteler = (m: Manifestler): string => {
  const adlar = ["kvkk", ...etkinKurumlar(m).map(({ kurum }) => kurum).filter((k) => BITISIK_ARAYAN.has(k))];
  return adlar.length === 1 ? "kvkk sitesi" : `${adlar.join(", ").replace(/, (?=[^,]*$)/, " ve ")} siteleri`;
};

const araTanimi = (m: Manifestler): AracTanimi => ({
  title: "Kurum kararı ara",
  description:
    `Kurul kararlarında, bakanlık genelgelerinde${sinifSozleri(m, 1)} ve tarifelerde arar; ` +
    `kurumlar kurum alanında yazar. ${bitisikSiteler(m)} sözcükleri bitişik ve yazıldığı sırayla arar: ` +
    "sorgu'ya bitişik geçen 1–3 sözcük yazın. Karar konusu daire alanındadır; en uygunu önce gelir. Çok sözcüklü sorgu boş dönerse 1. sayfada en çok iki kısa sözle " +
    "yeniden aranır (sorgu_dar_olabilir). Boş sonuç karar olmadığını kanıtlamaz. " +
    (reklamMetniKapali(m)
      ? `${metinsizBultenler(m)} metni verilmez: konu aranmaz, bülten listesi ve resmî bağlantı döner. `
      : "reklam'da site araması yoktur: konu en yeni üç bültenin metninde aranır (sayfa: 2 sonraki üç); hangilerine bakıldığını notlar yazar, yanıtınızda söyleyin. " +
        "reklam bülteni onlarca karar taşır: eşleşenlerin başlıkları eslesen_bolumler alanındadır. Yalnız kararların gerekçesi aranır: taraf, şirket, marka ve reklam sözü gizlidir, onlarla aramanın boş dönmesi karar olmadığını göstermez. " +
        (spkMetniKapali(m) ? "spk'nin bülten metni verilmez: konu aranmaz, bülten listesi ve resmî bağlantı döner. " : "")) +
    (spkMetniKapali(m) ? "" : SPK_ARA_SOZU) +
    "rekabet'te sorgu sitenin kendi aramasına gider. kvkk dışında sorgu bir belge numarasıysa o belge aranır. " +
    konuKurali(m) +
    (listeKurumuAktifMi("sayistay", m) ? "sayistay karar numarasıyla aranmaz: «İlam No: 409» ya da konu yazın. " : "") +
    "sorgu verilmezse son kararların ya da bültenlerin listesi döner. kvkk ve rekabet sayfa başına 10 karar verir, listeleri tarih sırasında değildir: tarih süzgeci yalnız getirilen sayfada uygulanır. " +
    "Başka kurum kapalı kaynaklar arasındaysa kaynak_erisilemedi(<sebep>) ve kapsam_notu=kaynak_kapali " +
    "(adı, gerekçesi ve resmî sayfası sorgu_yorumu.notlar içinde), değilse kaynak_erisilemedi(kaynak_aktif_degil) döner.",
  sema: KurumKarariAraGirdisi,
  alanAciklamalari: { kurum: kurumAciklamasi(m) },
});

const getirTanimi = (m: Manifestler): AracTanimi => ({
  title: "Kurum kararını getir",
  description:
    `Bir kurul kararını, bültenini, genelgesini${sinifSozleri(m, 2)} ya da tarifesini getirir. ` +
    "karar_id: kurum_karari_ara sonucundaki kimlik ya da tr_uri; numara da olur (kvkk 2024/2196, reklam 374, " +
    "rekabet 26-32/939-397, spk 2026/92). kvkk'de metin tam döner, sorgu yazılırsa yalnız ilgili bölümler. " +
    (reklamMetniKapali(m)
      ? `${metinsizBultenler(m)} metni verilmez: künye ve resmî bağlantı döner. `
      : "reklam bülteni onlarca karar taşır, yalnız gerekçeleri verilir (taraf ve reklam metni yok; […] gizlenen söz, [alıntı] reklamdan alıntı): sorgu yoksa içindekiler (dosya numaraları), sorgu varsa sözcüklerinin hepsi geçen kararların gerekçesi, depth=full bütün bülten döner. " + (spkMetniKapali(m) ? "spk'nin bülten metni verilmez: künye ve resmî bağlantı döner. " : "")) +
    (spkMetniKapali(m) ? "" : SPK_GETIR_SOZU) +
    "rekabet kararı karar_getir gibi açılır: sorgu yoksa künye ve özet, sorgu varsa ilgili bölümler, depth=full tam metin. " +
    metinKurali(m) +
    "Başka kurum kapalı kaynaklar arasındaysa kaynak_erisilemedi(<sebep>) ve " +
    "kapsam_notu=kaynak_kapali, değilse kaynak_erisilemedi(kaynak_aktif_degil) döner.",
  sema: KurumKarariGetirGirdisi,
  alanAciklamalari: {
    kurum: kurumAciklamasi(m),
    depth: !spkMetniKapali(m)
      ? `Okuma derinliği; genellikle yazmaya gerek yoktur. skeleton: künye ve özet, ${reklamMetniKapali(m) ? "" : "reklam ve "}spk bülteninde içindekiler. extract: sorguyla ilgili bölümler, bültende eşleşen kararlar. full: metnin tamamı.`
      : reklamMetniKapali(m)
      ? "Okuma derinliği; genellikle yazmaya gerek yoktur. skeleton: künye ve özet. extract: sorguyla ilgili bölümler. full: metnin tamamı."
      : "Okuma derinliği; genellikle yazmaya gerek yoktur. skeleton: künye ve özet, reklam bülteninde içindekiler. extract: sorguyla ilgili bölümler, reklam bülteninde eşleşen kararların gerekçesi. full: metnin tamamı.",
    sorgu: 'Belgenin içinde aranacak konu ya da dosya numarası, örn. "gıda takviyesi" (en çok 250 karakter).',
    devam_imleci: "Önceki yanıttaki devam_imleci değeri (aynı karar_id, depth ve sorgu ile verilmeli).",
  },
});

export function kurumKarariAraclariniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "kurum_karari_ara", araTanimi(ctx.manifestler), (girdi) => kurumKarariAra(girdi, ctx));
  aracKaydet(server, "kurum_karari_getir", getirTanimi(ctx.manifestler), (girdi) => kurumKarariGetir(girdi, ctx));
}
