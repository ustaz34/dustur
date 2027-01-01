// `resmi_gazete_ara` (Task 15) ve Resmî Gazete kalem metni (`tr://rg/...` kaynağı).
//
// --- resmi_gazete_ara ---------------------------------------------------------------------------------------------------------
// Girdi: `{tarih}` ya da `{tarih_bas, tarih_bit}` (ikisi birden ya da hiçbiri geçersiz; `YYYY-AA-GG`, takvimde var olan gün). Aralık uçlar dahil en çok 14 gündür;
// 1920-01-01'den önceki ve İstanbul'da bugünden sonraki günler girdi hatasıdır (kaynağa gitmeden: adaptör de reddederdi). `mukerrer` yalnız tek günle verilir
// (fihristin `mukerrer_sayi_var:<n>` uyarısının işaret ettiği mükerrer sayının fihristi).
//
// Mükerrer sayılar (Tur 31): `mukerrer` yazılmadıysa günlerin andığı sayıların fihristleri de aynı çağrıda okunur ve kalemleri o günün parçasına katılır (`kaynaklar_durumu` gün başına bir kayıttır). Önce istenen günlerin
// hepsi, sonra mükerrerler (yeni günden eskiye); aynı bütçe, sıralılık ve art arda hata kuralı. `mukerrer_sayi_var:<n>` yalnız okunamayan ya da sınır yüzünden sorulmayan sayı için kalır, notta günüyle yazar.
//
// Gün başına BİR `fihrist` çağrısı yapılır ve çağrılar SIRAYLA gönderilir (bir önceki dönmeden sonrakisi gitmez). Gerekçe: `cumhurbaskanligi` kovası 1 istek / 3 sn
// hızındadır ve bekçi kuyruğu en çok 10 çağrı bekletir; 14 çağrıyı birden göndermek `hiz_siniri/kuyruk_dolu` üretirdi. Ortak 50 sn bütçesi (`yeniButce`) dolunca
// kalan günler için bekçiye HİÇ gidilmez: parçaları `zaman_asimi/arac_butcesi` olur (dürüst eksik gün) ve `sorgu_yorumu.notlar`a `eksik_gunler: <gün> (<sebep>) …`
// yazılır. Art arda iki gün kaynak hatası verirse (404 ve «yalnız mükerrer» günü hariç) kalan günler sorulmaz (`<sebep>/sorulmadi`, `sorulmayan_gunler` notu). Gelen günlerin kalemleri yine döner (`sonuc_var` + `proceed_with_caveat`); hiçbir gün gelmediyse `kaynak_erisilemedi`.
// Birleştirme `zarflariBirlestir` iledir.
// Sayfası bulunamayan günün (404) nedeni bilinmez: not bunu söyler (`gunNotu`). Sayfası açılıp kalemi okunamayan gün ayrı nottadır (`kalemsizNotu`). Fihristinde okunamayan bağlantı olan gün
// (`okunamayan_satir`) sayısı, en çok beş dosya adı ve resmî sayfanın adresiyle notta yazar; öyle bir günün hiç kalemi yoksa «sonuç yok» denmez (`kalemsizSayfa`), mükerrer uyarıları kalır.
//
// Arşiv (Görev 12b, spec §6): canlı kaynağın DÜŞTÜĞÜ gün için (`parcaKarari` hata) o günün arşivdeki fihrist kalemleri döner (`arsivRgFihristi`; mükerrer süzgeci korunur). Canlı çalışan güne arşivden
// HİÇ bakılmaz. Geçmiş günün fihristi değişmez: `bayat_veri` YOKTUR; bugünün fihristi gün içinde büyüyebilir: `bayat_veri` eklenir. Arşivden dolan gün `eksik_gunler`den düşer; arşivde de olmayan gün
// eksik kalır (yokluk kanıtı değil). Arşiv hatası canlıyı bozmaz (`arsiv_kolu_hata/…`). Arşive içerik RG kalem okumasından gelir (read-through: `hamYazVeKuyrukla`, yalnız kaynak AKTİFken).
//
// --- kalem metni -------------------------------------------------------------------------------------------------------------------
// `rgKalemZarfi`: günün fihristi alınır, `sira` (ve `mukerrer`) ile eşleşen kalemin `url`i `kalem_getir`e verilir; metin `derinlikUygula` ile indirilir. İki yerden
// çağrılır: `mevzuat_getir(tr_uri: tr://rg/...)` ve `tr://rg/...` kaynak şablonu (RG kalem metni için ayrı bir MCP aracı yoktur: araç sayısı sabittir).
//
// Fihrist `parcaKarari` ile (zarflariBirlestir kuralı) değerlendirilir; "sıra bulunamadı" (`sonuc_yok`) YALNIZ fihrist sağlıklı ve tamamsa söylenir:
//   - öğe yok + engel/bozuk kanarya/tavan/`toplam > 0` → kaynak_erisilemedi (parcaKarari);
//   - sıra yok + fihristte okunamayan bağlantı var (`okunamayan_satir`) → kaynak_erisilemedi(indeks_yok) + eslesme_belirsiz: kalem okunamamış olabilir, not dosya adlarını ve resmî sayfayı gösterir;
//   - öğe var ama sıra yok + `sonuc_tavani_kesildi` ya da `toplam` > öğe sayısı ya da bozuk kanarya (liste eksik olabilir) → kaynak_erisilemedi(indeks_yok) + eslesme_belirsiz;
//   - `mukerrer_sayi_var:<n>` uyarısı var ve adreste mükerrer yoksa (kalem bir mükerrer sayıda olabilir) → sonuc_yok kalır ama eslesme_belirsiz + not eklenir (okunamayan bağlantı varken de).
// `max_tokens`a sığmayan metin bölüm bölüm okunur (imleç kullanılmaz; `devam_imleci` hep null'dır): kanonik adres ilk bölümü,
// `…/b<k>` (k ≥ 2) k. bölümü verir. Sıradaki bölümün adresi notta ve künyede (`sonraki_bolum`) yazar; son bölüm değilse `boyut_kirpildi` uyarısı da vardır. Bölüm sınırı metinden hesaplanır
// (`rgBolumBaslari`), saklanmaz. Her bölüm okuması fihristi ve kalemi yeniden ister. Arşive yalnız kanonik okuma yazar: bölüm adresi arşivde kimlik değildir.
// Kalemin PDF'inde gövde resimse (Karar 12142) okunan satırlar yine verilir: `govde_resim_olabilir`, künyede `tamlik: "kismi"` ve resmi_link'e yönlendiren not (`govde-resim.ts`).

import { alanCumlesiEkle } from "../girdi-donustur";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { arsivRgFihristi, RG_ARSIV_NOTU } from "../arsiv/mevzuat-kolu";
import { arkaPlanda, arsivAl, girdiDogrula, GirdiHatasi, hamYazilabilir, kunyeBulGuvenli, parcalariCalistir, saatAl, tekCagri, yeniButce, type FederasyonBaglami } from "../federasyon";
import { hamYazVeKuyrukla } from "../arsiv/kuyruk";
import { rgSayfasiYaz } from "../arsiv/rg-dizini";
import { belgeTamligi, GOVDE_RESIM_NOTU, govdeEksikMi } from "../govde-resim";
import type { ResimParcasi } from "../kaynak/govde-resmi";
import { resimModulu } from "../resim-yukle";
import { fihristUrl, METINSIZ_PDF_METNI, MUKERRER_UYARI_ONEKI } from "../kaynak/adaptorler/resmi-gazete";
import { kunyeKaydet } from "../kunye-onbellek";
import { vekilCiftiOrtasi } from "../metin-kesimi";
import { istanbulZamani, Tarih, type Belge, type KaynakSonucu, type RGKalemi, type Sebep } from "../tipler";
import { rgUri } from "../tr-uri";
import { engelYakin, zarflariBirlestir, type ArsivKolu, type BelgeGorunumu, type Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { listeSayfasi, metniSigdir } from "../yanit-boyu";
import { aracKaydet, belgeGorunumu, benzersiz, guvenli, parcaKarari, zarfKur, zarfSonucu, type DerinlikIstegi, type KaynakDurumuGirdisi } from "./ortak";

export const GUN_SAYISI_AZAMI = 14;
/** Art arda bu kadar gün kaynak hatası gelirse kalan günler sorulmaz: engel sayfası ya da arıza sürerken site zorlanmaz. */
const ARDISIK_HATA_AZAMI = 2;
/** `mukerrer` yazılmadığında kendiliğinden okunan mükerrer sayı: tek günde ve aralıkta (bütün günler toplamı). */
const MUKERRER_OKUMA_TEK_GUN = 5;
const MUKERRER_OKUMA_ARALIK = 6;
const YALNIZ_MUKERRER = "yalniz_mukerrer_fihristi:";
const ILK_GUN = "1920-01-01";
/** `tr://rg/.../<sıra>` ve `.../M<n>/...` sınırları (`resmi_gazete_ara`daki `mukerrer` sınırıyla aynı). */
export const RG_SIRA_AZAMI = 9999;
export const RG_MUKERRER_AZAMI = 999_999;
/** Kalem metninin yazılmadığında uygulanan bütçesi: `tr://` kaynağında da `mevzuat_getir`de de aynıdır. */
export const RG_MAX_TOKEN = 8000;
const GUN_MS = 86_400_000;

export const ResmiGazeteAraGirdisi = z
  .strictObject({
    tarih: Tarih.optional().describe("Tek gün, YYYY-AA-GG. tarih ya da (tarih_bas ve tarih_bit) verilmelidir."),
    tarih_bas: Tarih.optional().describe("Aralığın ilk günü (dahil), YYYY-AA-GG. tarih_bit ile birlikte verilmelidir."),
    tarih_bit: Tarih.optional().describe("Aralığın son günü (dahil), YYYY-AA-GG. Aralık en çok 14 gündür."),
    mukerrer: z.number().int().min(1).max(RG_MUKERRER_AZAMI).optional().describe("Yalnız tarih ile: o günün yalnız n. mükerrer sayısının fihristi. Yazılmazsa mükerrerler de okunur; mukerrer_sayi_var:<n> uyarısı kalan sayı için verin."),
    sayfa: z.number().int().min(1).max(100).optional().describe("Yanıta sığmayan fihristin sonraki sayfası; yalnız not isterse yazın."),
  })
  .superRefine((g, ctx) => {
    const aralikVar = g.tarih_bas !== undefined || g.tarih_bit !== undefined;
    if (g.tarih !== undefined && aralikVar) {
      ctx.addIssue({ code: "custom", message: "tarih ile tarih_bas/tarih_bit birlikte verilemez", path: ["tarih"] });
    } else if (g.tarih === undefined && !aralikVar) {
      ctx.addIssue({ code: "custom", message: "tarih ya da tarih_bas ve tarih_bit verilmeli", path: ["tarih"] });
    } else if ((g.tarih_bas === undefined) !== (g.tarih_bit === undefined)) {
      ctx.addIssue({ code: "custom", message: "tarih_bas ve tarih_bit birlikte verilmeli", path: [g.tarih_bas === undefined ? "tarih_bas" : "tarih_bit"] });
    } else if (g.tarih_bas !== undefined && g.tarih_bit !== undefined) {
      if (g.tarih_bas > g.tarih_bit) ctx.addIssue({ code: "custom", message: "tarih_bas, tarih_bit'ten sonra olamaz", path: ["tarih_bas"] });
      else if (gunSayisi(g.tarih_bas, g.tarih_bit) > GUN_SAYISI_AZAMI) {
        ctx.addIssue({ code: "custom", message: `aralık uçlar dahil en çok ${GUN_SAYISI_AZAMI} gün olabilir`, path: ["tarih_bit"] });
      }
    }
    if (g.mukerrer !== undefined && g.tarih === undefined) {
      ctx.addIssue({ code: "custom", message: "mukerrer yalnız tek gün (tarih) ile verilebilir", path: ["mukerrer"] });
    }
  });
export type ResmiGazeteAraGirdisi = z.infer<typeof ResmiGazeteAraGirdisi>;
const SOZ_YOK = "bu araçta söz araması yok, mevzuat_ara aracını kullanın";
alanCumlesiEkle(ResmiGazeteAraGirdisi, Object.fromEntries(["sorgu", "metin", "ifade", "query", "q", "konu"].map((ad) => [ad, SOZ_YOK])));

/** `bas`..`bit` (uçlar dahil) gün sayısı; iki tarih de geçerli `YYYY-AA-GG`dir. */
function gunSayisi(bas: string, bit: string): number {
  return Math.round((Date.parse(`${bit}T00:00:00Z`) - Date.parse(`${bas}T00:00:00Z`)) / GUN_MS) + 1;
}

function gunler(bas: string, bit: string): string[] {
  const t0 = Date.parse(`${bas}T00:00:00Z`);
  return Array.from({ length: gunSayisi(bas, bit) }, (_, i) => new Date(t0 + i * GUN_MS).toISOString().slice(0, 10));
}

/** Fihrist sayfalarının ilk günü: e-Resmî Gazete 27.06.2000'de başladı (kaynak haritası, 21 Aralık 2026). Öncesinden denenen tek gün (1995-05-15) 404 verdi. */
const FIHRIST_ILK_GUN = "2000-06-27";

/** Sayfası bulunamayan (404) günün notu: «gazete yok» demek değildir. Başka hatada `null` (hata kendi adıyla bildirilir). */
function gunNotu(gun: string, mukerrer: number | null, sebep: Sebep): string | null {
  if (sebep !== "http_404") return null;
  if (gun < FIHRIST_ILK_GUN) return "27 Haziran 2000 öncesi: bu dönemin fihristi bu adreste bulunmuyor; sayıyı resmigazete.gov.tr'den arayın";
  return mukerrer === null ? "sayfası bulunamayan günde (404) gazete çıkmamış ya da henüz yayımlanmamış olabilir" : `o gün ${mukerrer}. mükerrer sayı çıkmamış ya da henüz yayımlanmamış olabilir`;
}

/** Sayfa geldi ama tanınan kalem bağlantısı yok (2001 başının sayıları tek sayfadır). Ardından `:<ad>,…` gelebilir. */
const KALEMSIZ_AYRINTISI = "fihrist_kalemi_yok";
const kalemsizMi = (p: KaynakSonucu | undefined): boolean => p?.tamam === false && p.ayrinti?.startsWith(KALEMSIZ_AYRINTISI) === true;
const kalemsizNotu = (gunListesi: readonly string[], mukerrer: number | null): string[] =>
  gunListesi.length === 0 ? [] : [`sayfa açıldı ama kalemleri bu biçimde okunamadı: ${gunListesi.join(", ")}; resmî sayfaya bakın: ${fihristUrl(gunListesi[0]!, mukerrer)}`];

/** Kalemsiz ama okunamayan bağlantısı olan sonuç «kalem yok» demek değildir: birleştirmeye hata olarak girer. */
const kalemsizSayfa = (p: KaynakSonucu): KaynakSonucu =>
  p.tamam && p.ogeler.length === 0 && p.okunamayan_satir !== undefined ? { kaynak: p.kaynak, tamam: false, sebep: "ayristirma_kaymasi", ayrinti: "okunamayan_baglanti" } : p;

/** Günün andığı mükerrer sayıları, artan sırada: fihristin uyarılarından ya da «yalnız mükerrer» hatasının ayrıntısından. */
function mukerrerSayilari(p: KaynakSonucu): number[] {
  const yazilan = p.tamam
    ? p.uyarilar.filter((u) => u.startsWith(MUKERRER_UYARI_ONEKI)).map((u) => u.slice(MUKERRER_UYARI_ONEKI.length))
    : p.ayrinti?.startsWith(YALNIZ_MUKERRER) === true ? p.ayrinti.slice(YALNIZ_MUKERRER.length).split(",") : [];
  return benzersiz(yazilan.map(Number)).filter((n) => Number.isInteger(n) && n >= 1 && n <= RG_MUKERRER_AZAMI).sort((a, b) => a - b);
}

const mukerrersiz = (uyarilar: readonly string[]): string[] => uyarilar.filter((u) => !u.startsWith(MUKERRER_UYARI_ONEKI));

/**
 * Günün parçasına okunan mükerrerlerini katar. Günün sayfası kalem vermediyse ve hiçbiri okunamadıysa hata olduğu gibi kalır. Gün sayfası mükerrer kalemine doğrudan da bağlanabilir: aynı adres bir kez kalır
 * (`toplam` o kadar düşer), sıra ana sayı, M1, M2 …
 */
function mukerrerleriKat(gun: KaynakSonucu, okunan: readonly Extract<KaynakSonucu, { tamam: true }>[]): KaynakSonucu {
  if (!gun.tamam && okunan.length === 0) return gun;
  const parcalar = [...(gun.tamam ? [gun] : []), ...okunan];
  const hepsi = parcalar.flatMap((p) => p.ogeler);
  const tekil = new Map<unknown, (typeof hepsi)[number]>();
  for (const o of hepsi) {
    const adres = o.tip === "rg" ? (o.tr_uri ?? o.kimlik) : o;
    if (!tekil.has(adres)) tekil.set(adres, o);
  }
  const yer = (o: (typeof hepsi)[number]): [number, number] => (o.tip === "rg" ? [o.mukerrer ?? 0, o.sira] : [0, 0]);
  return {
    ...(gun.tamam ? gun : { kaynak: gun.kaynak, tamam: true as const }),
    ogeler: [...tekil.values()].sort((a, b) => yer(a)[0] - yer(b)[0] || yer(a)[1] - yer(b)[1]),
    toplam: parcalar.reduce((t, p) => t + p.toplam, 0) - (hepsi.length - tekil.size),
    uyarilar: mukerrersiz(benzersiz(parcalar.flatMap((p) => p.uyarilar))),
  };
}

/** Notta en çok bu kadar dosya adı (bütün günlerin toplamı). */
const OKUNAMAYAN_AD_AZAMI = 5;

/** Okunamayan bağlantıların notu: `2026-12-08 (1: 20261208-2-1.htm), 2026-12-10 (7: a, b, c, d …)`. */
function okunamayanNotu(gunListesi: readonly { gun: string; sayi: number; adlar: readonly string[] }[], mukerrer: number | null): string[] {
  if (gunListesi.length === 0) return [];
  let kalan = OKUNAMAYAN_AD_AZAMI;
  const ogeler = gunListesi.map(({ gun, sayi, adlar }) => {
    const yazilan = adlar.slice(0, kalan);
    kalan -= yazilan.length;
    return `${gun} (${sayi}${yazilan.length === 0 ? "" : `: ${yazilan.join(", ")}${yazilan.length < sayi ? " …" : ""}`})`;
  });
  return [`listede eksik kalem olabilir, okunamayan bağlantı var: ${ogeler.join(", ")}; resmî fihriste bakın: ${fihristUrl(gunListesi[0]!.gun, mukerrer)}`];
}

export async function resmiGazeteAraZarfi(ctx: FederasyonBaglami, girdi: unknown): Promise<Zarf> {
  const g = girdiDogrula(ResmiGazeteAraGirdisi, girdi);
  const bas = g.tarih ?? g.tarih_bas!;
  const bit = g.tarih ?? g.tarih_bit!;
  const simdi = saatAl(ctx).simdi();
  const bugun = istanbulZamani(simdi).slice(0, 10);
  if (bas < ILK_GUN) throw new GirdiHatasi([`${g.tarih === undefined ? "tarih_bas" : "tarih"}: ${ILK_GUN} tarihinden önce olamaz`]);
  if (bit > bugun) throw new GirdiHatasi([`${g.tarih === undefined ? "tarih_bit" : "tarih"}: gelecekte olamaz (bugün ${bugun}, İstanbul)`]);

  const liste = gunler(bas, bit);
  const butce = yeniButce(ctx);
  const parcalar: KaynakSonucu[] = [];
  const engeller: Record<string, string | undefined> = {};
  const bozuk = new Set<string>();
  const sorulmayan: string[] = [];
  const kalemsizUyarilari: string[] = [];
  const okunamayan: { gun: string; sayi: number; adlar: readonly string[] }[] = [];
  const mukerrerOkunamayan: string[] = [];
  /** Günlerin andığı mükerrer sayıları (`liste` sırasıyla) ve okunabilen fihristleri. */
  const anilan: number[][] = [];
  const mukerrerler = new Map<string, { n: number; parca: Extract<KaynakSonucu, { tamam: true }> }[]>();
  const okunmayan: { gun: string; n: number; neden: string }[] = [];
  try {
    // Sıralı: bir önceki dönmeden sonrakini gönderme. Bütçe dolunca `parcalariCalistir` bekçiye gitmeden `zaman_asimi/arac_butcesi` döner.
    let ardisikHata = 0;
    let sonHata: Sebep | null = null;
    const durduMu = (): boolean => ardisikHata >= ARDISIK_HATA_AZAMI;
    const oku = async (gun: string, mukerrer: number | undefined): Promise<KaynakSonucu> => {
      const s = await parcalariCalistir(ctx, [{ kaynak: "resmi_gazete", islem: "fihrist", parametreler: { gun, ...(mukerrer === undefined ? {} : { mukerrer }) } }], butce);
      const parca = s.parcalar[0]!;
      // Canlı okunan sayfa yönetmelik/tebliğ dizinine de yazılır (süzülmemiş hâliyle; `mevzuat_getir`in güncellik notu ondan okur). Önbellekten gelen, kanaryası bozukken ya da engelin hemen ardından yapılan okuma yazılmaz.
      const dizin = arsivAl(ctx);
      if (dizin !== null && s.onbellekten?.resmi_gazete === undefined && !s.bozukKanaryalar.has("resmi_gazete") && !engelYakin(s.engeller.resmi_gazete, saatAl(ctx).simdi())) {
        await arkaPlanda(ctx, () => rgSayfasiYaz(dizin.env.ARSIV_SICAK, gun, mukerrer ?? null, parca, new Date(saatAl(ctx).simdi())), "onbellek_hatasi");
      }
      // Kaynağın yanıtı hata sayılmaz: 404 (o gün gazete yok) ve yalnız mükerrer sayısı olan gün.
      const yanitGeldi = parca.tamam || parca.sebep === "http_404" || parca.ayrinti?.startsWith(YALNIZ_MUKERRER) === true;
      ardisikHata = yanitGeldi ? 0 : ardisikHata + 1;
      if (!parca.tamam) sonHata = parca.sebep;
      for (const [kaynak, zaman] of Object.entries(s.engeller)) if (zaman !== undefined) engeller[kaynak] = zaman;
      for (const k of s.bozukKanaryalar) bozuk.add(k);
      return parca;
    };
    for (const gun of liste) {
      if (durduMu()) {
        sorulmayan.push(gun);
        parcalar.push({ kaynak: "resmi_gazete", tamam: false, sebep: sonHata!, ayrinti: "sorulmadi" });
        anilan.push([]);
        continue;
      }
      const parca = await oku(gun, g.mukerrer);
      parcalar.push(kalemsizSayfa(parca));
      anilan.push(g.mukerrer === undefined ? mukerrerSayilari(parca) : []);
      if (parca.tamam && parca.okunamayan_satir !== undefined) {
        okunamayan.push({ gun, sayi: parca.okunamayan_satir, adlar: parca.okunamayan_adlar ?? [] });
        if (parca.ogeler.length === 0) kalemsizUyarilari.push(...parca.uyarilar);
      }
    }
    // Mükerrer sayılar: istenen günlerin hepsinden sonra, yeni günden eskiye.
    let kalanOkuma = liste.length === 1 ? MUKERRER_OKUMA_TEK_GUN : MUKERRER_OKUMA_ARALIK;
    for (let i = liste.length - 1; i >= 0; i--) {
      const gun = liste[i]!;
      for (const n of anilan[i]!) {
        if (kalanOkuma === 0 || durduMu()) {
          okunmayan.push({ gun, n, neden: kalanOkuma === 0 ? "cagri_siniri" : `${sonHata!}/sorulmadi` });
          continue;
        }
        kalanOkuma -= 1;
        const ham = await oku(gun, n);
        if (ham.tamam && ham.okunamayan_satir !== undefined) mukerrerOkunamayan.push(...okunamayanNotu([{ gun, sayi: ham.okunamayan_satir, adlar: ham.okunamayan_adlar ?? [] }], n));
        const parca = kalemsizSayfa(ham);
        if (parca.tamam) mukerrerler.set(gun, [...(mukerrerler.get(gun) ?? []), { n, parca }]);
        else okunmayan.push({ gun, n, neden: `${parca.sebep}${parca.ayrinti === undefined ? "" : `/${parca.ayrinti}`}` });
      }
    }
  } finally {
    butce.birak();
  }
  const gunParcalari = parcalar.map((p, i) => (anilan[i]!.length === 0 ? p : mukerrerleriKat(p, (mukerrerler.get(liste[i]!) ?? []).map((m) => m.parca))));
  const anaSayisiz = liste.filter((gun, i) => !parcalar[i]!.tamam && mukerrerler.has(gun));
  const okunanNotu = liste.flatMap((gun) => (mukerrerler.has(gun) ? [`${gun} ${mukerrerler.get(gun)!.map((m) => `M${m.n}`).join(", ")}`] : []));

  // Arşiv fihristi (Görev 12b): canlı DÜŞEN gün (`parcaKarari` hata: kaynak hatası ya da kanıtsız boş) için o günün arşivdeki kalemleri döner. Canlı çalışan güne arşivden HİÇ bakılmaz. Geçmiş gün fihristi
  // değişmez (`bayat_veri` yok); bugünün fihristi gün içinde büyüyebileceğinden `bayat_veri` eklenir. Arşiv hatası canlıyı bozmaz (`arsivRgFihristi` fırlatmaz).
  const simdiMs = saatAl(ctx).simdi();
  const ab = arsivAl(ctx);
  const dusenGunler = ab === null ? [] : liste.filter((_, i) => parcaKarari(gunParcalari[i]!, engeller, bozuk, simdiMs).tur === "hata");
  const arsivSonuclari = ab === null ? [] : await Promise.all(dusenGunler.map(async (gun) => ({ gun, fihrist: await arsivRgFihristi(ab, gun, g.mukerrer ?? null) })));
  const arsivGunleri = arsivSonuclari.filter((s) => s.fihrist.kalemler.length > 0).map((s) => s.gun);
  const arsivKalemleri = arsivSonuclari.flatMap((s) => s.fihrist.kalemler);
  const arsivKolu: ArsivKolu | null =
    arsivSonuclari.length === 0
      ? null
      : {
          ogeler: arsivKalemleri,
          uyarilar: benzersiz([...arsivSonuclari.flatMap((s) => s.fihrist.uyarilar), ...(arsivGunleri.includes(bugun) ? ["bayat_veri"] : [])]),
          notlar: arsivGunleri.length === 0 ? [] : [RG_ARSIV_NOTU, `arsivden_gunler: ${arsivGunleri.map((gun) => `${gun} (${arsivSonuclari.find((s) => s.gun === gun)!.fihrist.kalemler.length} kalem)`).join(", ")}`],
          basarisiz: arsivKalemleri.length > 0 ? null : (arsivSonuclari.find((s) => s.fihrist.basarisiz !== null)?.fihrist.basarisiz ?? null),
        };

  const eksikler = gunParcalari.flatMap((p, i) => (p.tamam || arsivGunleri.includes(liste[i]!) ? [] : [{ gun: liste[i]!, sebep: p.sebep, ayrinti: p.ayrinti }]));
  const mukerrer = g.mukerrer ?? null;
  const eksik = eksikler.map((e) => `${e.gun} (${e.sebep}${e.ayrinti === undefined ? "" : `/${e.ayrinti}`})`);
  const gunNotlari = benzersiz(eksikler.flatMap((e) => gunNotu(e.gun, mukerrer, e.sebep) ?? []));
  const kalemsizGunler = liste.filter((gun, i) => kalemsizMi(gunParcalari[i]) && !arsivGunleri.includes(gun));
  const durma = kalemsizMi(parcalar[liste.length - sorulmayan.length - 1])
    ? `art arda ${ARDISIK_HATA_AZAMI} günün kalemleri okunamadı, kalan günler için istek atılmadı; gerekirse tek tek sorun`
    : `kaynak art arda ${ARDISIK_HATA_AZAMI} gün yanıt vermedi, kalan günler için istek atılmadı; daha sonra yeniden deneyin`;
  const okunacak = [...gunParcalari.flatMap((p) => (p.tamam ? p.ogeler : [])), ...arsivKalemleri].flatMap((o) => (o.tip === "rg" && o.tr_uri !== null ? [o.tr_uri] : []))[0];
  const zarf = zarflariBirlestir(gunParcalari, engeller, bozuk, {
    simdi: saatAl(ctx).simdi(),
    sorgu: { ...g },
    notlar: [
      ...(okunacak === undefined ? [] : [`metin: mevzuat_getir(tr_uri) — sonuçtaki tr_uri aynen yazılır (ör. ${okunacak})`]),
      ...(eksik.length === 0 ? [] : [`eksik_gunler: ${eksik.join(", ")}`]),
      ...gunNotlari,
      ...kalemsizNotu(kalemsizGunler, mukerrer),
      ...okunamayanNotu(okunamayan, mukerrer),
      ...mukerrerOkunamayan,
      ...(anaSayisiz.length === 0 ? [] : [`ana_sayi_okunamadi: ${anaSayisiz.join(", ")} (ana sayı yok ya da okunamadı; kalemler yalnız mükerrer sayılardan)`]),
      ...(okunanNotu.length === 0 ? [] : [`mukerrer_okundu: ${okunanNotu.join("; ")}`]),
      ...(okunmayan.length === 0 ? [] : [`okunmayan_mukerrer: ${okunmayan.map((o) => `${o.gun} M${o.n} (${o.neden})`).join(", ")}; tarih ve mukerrer=<n> ile tek tek sorun`]),
      ...(sorulmayan.length === 0 ? [] : [`sorulmayan_gunler: ${sorulmayan[0]} – ${sorulmayan.at(-1)}: ${durma}`]),
    ],
    uyarilar: benzersiz([...okunmayan.sort((a, b) => a.n - b.n).map((o) => `${MUKERRER_UYARI_ONEKI}${o.n}`), ...mukerrersiz(kalemsizUyarilari)]),
    kapsamNotu: null,
    ...(arsivKolu === null ? {} : { arsiv: arsivKolu }),
  });
  const ogeler = gunParcalari.flatMap((p) => (p.tamam ? p.ogeler : []));
  if (ogeler.length > 0) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, ogeler), "onbellek_hatasi");
  return zarf;
}

// --- kalem metni -----------------------------------------------------------------------------------------------------------------

/** `bolum`: uzun kalemin okunacak bölümü (`…/b<k>`, k ≥ 2); yoksa ilk bölüm, yani kanonik adres. */
export type RgKalemiAdresi = { tarih: string; mukerrer: number | null; sira: number; bolum?: number | null; ek?: number | null };

/**
 * `tr://rg` adresinin sınırları (`resmi_gazete_ara` ile aynı): tarih 1920-01-01 ile bugün (İstanbul, `bugun` = `YYYY-AA-GG`) arasında, mükerrer
 * 1–`RG_MUKERRER_AZAMI`, sıra 0–`RG_SIRA_AZAMI` (0 = PDF kalemi). Bölümün üst sınırı metnin kendisidir (`rgKalemZarfi`). Dilbilgisi (`ayristir`) ve takvim geçerliliği çağıranda denetlenmiştir.
 */
export function rgAdresiGecerliMi(a: RgKalemiAdresi, bugun: string): boolean {
  return a.tarih >= ILK_GUN && a.tarih <= bugun && Number.isInteger(a.sira) && a.sira >= 0 && a.sira <= RG_SIRA_AZAMI && (a.mukerrer === null || (Number.isInteger(a.mukerrer) && a.mukerrer >= 1 && a.mukerrer <= RG_MUKERRER_AZAMI));
}

/** `ayristir`ın `rg` parçalarından kalem adresi. */
export const rgAdresiCoz = (p: Readonly<Record<string, string>>): RgKalemiAdresi => ({
  tarih: p["tarih"]!,
  mukerrer: p["mukerrer"] === undefined ? null : Number(p["mukerrer"]),
  sira: Number(p["sira"]),
  bolum: p["bolum"] === undefined ? null : Number(p["bolum"]),
  ek: p["ek"] === undefined ? null : Number(p["ek"]),
});

/** Öğe veren fihristin eksik olabileceğine işaret eden ilk neden (yoksa `null`): kalem bulunamadığında yokluğun kanıtı sayılmaz. */
function fihristEksikNedeni(p: Extract<KaynakSonucu, { tamam: true }>, bozuk: boolean): string | null {
  if (p.uyarilar.includes("sonuc_tavani_kesildi")) return "sonuc_tavani_kesildi";
  if (p.toplam > p.ogeler.length) return "toplam_oge_sayisini_asiyor";
  if (bozuk) return "kanarya_bozuk";
  return null;
}

const BAGLANTI = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
/** Notta en çok bu kadar ek adresi. */
const EK_NOTU_AZAMI = 20;

/**
 * Kalem sayfasının ekleri: aynı klasördeki `<kalemin adı>-<e>.(pdf|htm)` bağlantıları. Word artıkları (`…_dosyalar/filelist.xml`, `themedata.thmx`) bu kalıba uymaz. Dosya adları ASCII'dir: sayfanın kodlaması önemsizdir.
 */
function rgEkleri(ham: Belge, kalemUrl: string): { ek: number; bicim: string }[] {
  if (ham.mime !== "text/html" || ham.ham_b64 === null) return [];
  const klasor = kalemUrl.slice(0, kalemUrl.lastIndexOf("/") + 1);
  const kok = kalemUrl.slice(klasor.length).replace(/\.[a-z]+$/i, "-").toLowerCase();
  const ekler = new Map<number, string>();
  for (const m of Buffer.from(ham.ham_b64, "base64").toString("latin1").matchAll(BAGLANTI)) {
    const href = m[1] ?? m[2] ?? m[3]!;
    if (!href.toLowerCase().includes(kok) || !URL.canParse(href, kalemUrl)) continue;
    const adres = new URL(href, kalemUrl);
    const tam = `https://${adres.hostname.replace(/^(?!www\.)/, "www.")}${adres.pathname}`;
    if (!tam.toLowerCase().startsWith(klasor.toLowerCase() + kok)) continue;
    const e = /^([1-9][0-9]{0,2})\.(pdf|htm)$/i.exec(tam.slice(klasor.length + kok.length));
    if (e !== null && ekler.get(Number(e[1])) !== "PDF") ekler.set(Number(e[1]), e[2]!.toUpperCase());
  }
  return [...ekler].sort((a, b) => a[0] - b[0]).map(([ek, bicim]) => ({ ek, bicim }));
}

/** Resimden sonra yanıtı kurmaya araç bütçesinden bırakılan süre. */
const RESIM_PAYI_MS = 2000;
const KARAKTER_BASINA_TOKEN = 3.5;
/** Bir bölümün en çok karakteri ve JSON'da en çok boyu: zarfın geri kalanıyla birlikte yanıt sınırının (`yanit-boyu.ts`) altında kalır. */
const RG_BOLUM_AZAMI = 38_000;
const RG_BOLUM_JSON_AZAMI = 42_000;

/**
 * Metnin bölüm başları (ilki 0): her bölüm en çok `butce` karakterdir ve bütçeye sığan son satırın sonunda biter. Kalem metninde paragraf tek satır sonuyla ayrılır, bu yüzden
 * sınır `\n`dir (ortak `derinlik.ts` boş satır arar). Bölümün ilk yarısındaki satır sonu sınır olmaz: çok uzun paragraf boşluktan, boşluk da yoksa bütçede bölünür (vekil çifti
 * bölünmez). Yalnız metne ve bütçeye bağlıdır: aynı metin hep aynı yerden bölünür.
 */
export function rgBolumBaslari(metin: string, butce: number): number[] {
  const baslar = [0];
  const uzunluk = metin.trimEnd().length;
  let bas = 0;
  while (uzunluk - bas > butce) {
    const sinir = bas + butce;
    const orta = bas + butce / 2;
    const sonrasi = (ayirici: string): number => metin.lastIndexOf(ayirici, sinir - 1) + 1;
    bas = [sonrasi("\n"), sonrasi(" ")].find((aday) => aday > orta) ?? (vekilCiftiOrtasi(metin, sinir) ? sinir - 1 : sinir);
    baslar.push(bas);
  }
  return baslar;
}

/** `resmi_gazete` manifestte `aktif` mi? (`olculecek`/`kapali` kaynak arşive içerik üretmez.) */
function rgAktifMi(ctx: FederasyonBaglami): boolean {
  return Object.hasOwn(ctx.manifestler.kaynaklar, "resmi_gazete") && ctx.manifestler.kaynaklar["resmi_gazete"]!.durum === "aktif";
}

/** `mevzuat_getir`in yanıtına eklenecek gövde resimleri. Verilmezse (kaynak şablonu, toplu sorgu, künye doğrulama) resim çıkarılmaz. `ilk`: kaçıncı resimden başlanacağı. */
export type ResimIstegi = { ilk?: number; parcalar: ResimParcasi[] };

/**
 * Gövdesi resim olan PDF'in sayfa resimlerini `istek.parcalar`a koyar; söylenecek notu döner. YALNIZ Resmî Gazete: kişi adı gizlenen ya da metni bilerek verilmeyen kurumların belgesi resim olarak verilmez (resimde ad
 * gizlenemez). Hiçbir hata metin yanıtını düşürmez. Çözme burada, `ham_b64`tendir (≤ 2 MiB): bekçinin belleği ve kuyruk yuvası bütün kaynaklarla ortaktır.
 */
async function govdeResimEkle(ham: Belge, istek: ResimIstegi, kalanMs: number): Promise<string | null> {
  if (ham.mime !== "application/pdf") return null;
  if (ham.ham_b64 === null) return "belge 2 MB'tan büyük: resmi eklenemedi";
  if (kalanMs <= 0) return "süre yetmedi: resim eklenmedi; aynı çağrıyı yineleyin";
  try {
    const [{ govdeResimleri, resimNotu, RESIM_SURE_MS }, { pdfBelgesiAc }] = await Promise.all([resimModulu(), import("../kaynak/pdf")]);
    const ilk = istek.ilk ?? 1;
    const s = await govdeResimleri(Buffer.from(ham.ham_b64, "base64"), pdfBelgesiAc, { ilk, sureMs: Math.min(RESIM_SURE_MS, kalanMs) });
    istek.parcalar.push(...s.resimler);
    return resimNotu(s, ilk);
  } catch {
    // Yalnız sabit kod: metin, adres ve kişi verisi günlüğe girmez.
    console.error(JSON.stringify({ zaman: istanbulZamani(), olay: "resim_hatasi" }));
    return "resim çıkarılamadı (resim_hatasi): resmi_link'ten bakın";
  }
}

/** Fihristi okunmuş değişiklik kanunu (`tr://kanun/<no>`): `sec` verilirse metnin bütününden seçilen kısım döner, bölümlenmez. */
export type RgKanunu = { kalem: RGKalemi; sec?: (metin: string) => import("../dayanak/degisiklik-kanunu").Secim };

/** `tr://rg/<tarih>[/M<n>]/<sıra>[/b<k>]`: fihrist → kalem → `kalem_getir` → derinlik (bkz. dosya başı). Kaynak sorunları zarf, girdi sorunları istisnadır. */
export async function rgKalemZarfi(ctx: FederasyonBaglami, adres: RgKalemiAdresi, istek: DerinlikIstegi, sorgu: Record<string, unknown>, resimler?: ResimIstegi, kanun?: RgKanunu): Promise<Zarf> {
  const durumlar: KaynakDurumuGirdisi[] = [];
  const notlar: string[] = [];
  const uyarilar: string[] = [];
  const bitir = (durum: Zarf["durum"], o: { sebep?: Sebep; belgeler?: BelgeGorunumu[]; toplam: number | null; maddeler?: string[] }): Zarf =>
    zarfKur({
      durum,
      sebep: o.sebep ?? null,
      maddeler: o.maddeler ?? null,
      uyari: uyarilar,
      kaynaklarDurumu: durumlar,
      sorgu,
      notlar,
      toplam: o.toplam,
      ...(o.belgeler === undefined ? {} : { belgeler: o.belgeler }),
      simdi: saatAl(ctx).simdi(),
    });
  const hataDurumu = (adim: string, sebep: Sebep, ayrinti: string | undefined): Zarf => {
    durumlar.push({ kaynak: "resmi_gazete", durum: "erisilemedi", sebep, toplam: null });
    notlar.push(`adim: ${adim} erisilemedi (${sebep}${ayrinti === undefined ? "" : `/${ayrinti}`})`);
    return bitir("kaynak_erisilemedi", { sebep, toplam: null });
  };

  const ek = adres.ek ?? null;
  if (ek !== null && adres.sira === 0) throw new GirdiHatasi(["tr_uri: günün PDF'inin (sıra 0) eki olmaz"]);
  // Ek okunurken kalem fihristten daha önce görüldüyse künyesi yeter: fihrist yeniden istenmez.
  const onbellekteki = ek === null ? null : await kunyeBulGuvenli(ctx, `rg:${adres.tarih.replaceAll("-", "")}${adres.mukerrer === null ? "" : `M${adres.mukerrer}`}-${adres.sira}`);

  const butce = yeniButce(ctx);
  const fihristten = async (): Promise<RGKalemi | Zarf> => {
    const s = await parcalariCalistir(
      ctx,
      [{ kaynak: "resmi_gazete", islem: "fihrist", parametreler: { gun: adres.tarih, ...(adres.mukerrer === null ? {} : { mukerrer: adres.mukerrer }) } }],
      butce,
    );
    const fihrist = s.parcalar[0]!;
    const karar = parcaKarari(fihrist, s.engeller, s.bozukKanaryalar, saatAl(ctx).simdi());
    uyarilar.push(...karar.uyarilar);
    if (karar.tur === "hata" || !fihrist.tamam) {
      const not = fihrist.tamam ? null : gunNotu(adres.tarih, adres.mukerrer, fihrist.sebep);
      if (not !== null) notlar.push(not);
      if (kalemsizMi(fihrist)) notlar.push(...kalemsizNotu([adres.tarih], adres.mukerrer));
      if (karar.tur === "hata") return hataDurumu("resmi_gazete.fihrist", karar.sebep, karar.ayrinti);
      return hataDurumu("resmi_gazete.fihrist", "ayristirma", "parca_degerlendirilemedi");
    }
    durumlar.push({ kaynak: "resmi_gazete", durum: "tamam", sebep: null, toplam: fihrist.toplam });
    const kalem = fihrist.ogeler.find((o): o is RGKalemi => o.tip === "rg" && o.sira === adres.sira && (o.mukerrer ?? null) === adres.mukerrer);
    const okunamayan = fihrist.okunamayan_satir;
    const mukerrerNotu = (): void => {
      const sayilar = benzersiz(fihrist.uyarilar.filter((u) => u.startsWith("mukerrer_sayi_var:")).map((u) => u.slice("mukerrer_sayi_var:".length)));
      if (adres.mukerrer !== null || sayilar.length === 0) return;
      uyarilar.push("eslesme_belirsiz");
      notlar.push(`gün mükerrer sayı(lar) içeriyor (${sayilar.join(", ")}): sıra ${adres.sira} bir mükerrer sayıda olabilir; ${sayilar.slice(0, 3).map((n) => `tr://rg/${adres.tarih}/M${n}/<sıra>`).join(", ")} adreslerini deneyin`);
    };
    if (kalem === undefined && okunamayan !== undefined) {
      // İstenen kalem okunamayan bağlantılardan biri olabilir: «yok» denmez.
      durumlar[durumlar.length - 1] = { kaynak: "resmi_gazete", durum: "erisilemedi", sebep: "indeks_yok", toplam: null };
      uyarilar.push("eslesme_belirsiz");
      const adlar = fihrist.okunamayan_adlar ?? [];
      notlar.push(`sıra ${adres.sira} okunamamış olabilir: günün fihristindeki ${okunamayan} bağlantı okunamadı${adlar.length === 0 ? "" : ` (${adlar.join(", ")}${adlar.length < okunamayan ? " …" : ""})`}; resmî fihriste bakın: ${fihristUrl(adres.tarih, adres.mukerrer)}`);
      mukerrerNotu();
      return bitir("kaynak_erisilemedi", { sebep: "indeks_yok", toplam: null });
    }
    if (kalem === undefined) {
      const eksik = fihrist.ogeler.length === 0 ? null : fihristEksikNedeni(fihrist, karar.uyarilar.includes("ayristirma_kaymasi_olasi"));
      if (eksik !== null) {
        // Liste eksik olabilir: sıranın yokluğu söylenemez (Task 14 `kunyeAra` ile aynı kural).
        durumlar[durumlar.length - 1] = { kaynak: "resmi_gazete", durum: "erisilemedi", sebep: "indeks_yok", toplam: null };
        uyarilar.push("eslesme_belirsiz");
        notlar.push(`adim: resmi_gazete.fihrist kanitsiz (indeks_yok/${eksik})`, `günün fihristi eksik olabilir (${eksik}): sıra ${adres.sira} bulunamadı ama yokluğu kanıtlanamadı`);
        return bitir("kaynak_erisilemedi", { sebep: "indeks_yok", toplam: null });
      }
      notlar.push(`günün fihristinde sıra ${adres.sira} bulunamadı`);
      mukerrerNotu();
      return bitir("sonuc_yok", { toplam: 0 });
    }
    // Günün başka bir bağlantısının okunamaması bu kalemin metnini etkilemez; kanarya bozuksa uyarı kalır.
    if (okunamayan !== undefined && !s.bozukKanaryalar.has("resmi_gazete")) uyarilar.splice(0, uyarilar.length, ...uyarilar.filter((u) => u !== "ayristirma_kaymasi_olasi"));
    await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, [kalem]), "onbellek_hatasi");
    return kalem;
  };

  try {
    let kalem: RGKalemi;
    if (kanun !== undefined) kalem = kanun.kalem;
    else if (onbellekteki?.tip === "rg") kalem = onbellekteki;
    else {
      const bulunan = await fihristten();
      if (!("tip" in bulunan)) return bulunan;
      kalem = bulunan;
    }

    // Ekin adresi kalemin adresinden kurulur (`…-3.htm` → `…-3-1.pdf`, yoksa `.htm`).
    const ekAdresi = (uzanti: string): string => kalem.url.replace(/\.[a-z]+$/i, `-${ek}.${uzanti}`);
    let url = ek === null ? kalem.url : ekAdresi("pdf");
    let r = await tekCagri(ctx, butce, "resmi_gazete", "kalem_getir", { url });
    if (ek !== null && !r.tamam && r.sebep === "http_404") {
      url = ekAdresi("htm");
      r = await tekCagri(ctx, butce, "resmi_gazete", "kalem_getir", { url });
      if (!r.tamam && r.sebep === "http_404") {
        durumlar.push({ kaynak: "resmi_gazete", durum: "tamam", sebep: null, toplam: 0 });
        notlar.push(`bu kalemde ek ${ek} bulunamadı (PDF ve HTM 404); eklerin adresleri kalem metninin notundadır`);
        return bitir("sonuc_yok", { toplam: 0 });
      }
    }
    if (!r.tamam) return hataDurumu("resmi_gazete.kalem_getir", r.sebep, r.ayrinti);
    if (r.islem !== "getir") return hataDurumu("resmi_gazete.kalem_getir", "ayristirma", "islem_getir_degil");
    durumlar.push({ kaynak: "resmi_gazete", durum: "tamam", sebep: null, toplam: null });
    const ham = r.veri;

    if (kanun?.sec !== undefined) {
      const s = kanun.sec(ham.metin);
      if (s.tur === "metin") {
        const g = belgeGorunumu({ ...ham, metin: s.metin, kunye: kalem }, "ana", istek);
        uyarilar.push(...g.uyarilar, ...ham.uyarilar, ...(s.belirsiz ? ["eslesme_belirsiz"] : []));
        notlar.push(...s.notlar, ...g.notlar);
        return metniSigdir(bitir("sonuc_var", { belgeler: [g.gorunum], toplam: 1, ...(s.maddeler === null ? {} : { maddeler: s.maddeler }) }), [g], ctx.gorunumAzami, {});
      }
      notlar.push(s.not);
      if (s.kanitli) return bitir("sonuc_yok", { toplam: 0 });
      durumlar[durumlar.length - 1] = { kaynak: "resmi_gazete", durum: "erisilemedi", sebep: "indeks_yok", toplam: null };
      uyarilar.push("eslesme_belirsiz");
      return bitir("kaynak_erisilemedi", { sebep: "indeks_yok", toplam: null });
    }

    // Bölüm, yanıt sınırına da sığar: `max_tokens` büyükse ya da metin JSON'da çok uzuyorsa (tırnak, satır sonu) bölüm kısalır. Yalnız metne ve `max_tokens`a bağlıdır: bölüm adresleri çağrılar arasında kaymaz.
    let butceKarakteri = Math.min(RG_BOLUM_AZAMI, istek.max_tokens === undefined ? RG_BOLUM_AZAMI : Math.floor(istek.max_tokens * KARAKTER_BASINA_TOKEN));
    let baslar = rgBolumBaslari(ham.metin, butceKarakteri);
    while (baslar.some((bas, i) => JSON.stringify(ham.metin.slice(bas, baslar[i + 1] ?? bas + butceKarakteri)).length > RG_BOLUM_JSON_AZAMI)) {
      butceKarakteri = Math.floor(butceKarakteri * 0.8);
      baslar = rgBolumBaslari(ham.metin, butceKarakteri);
    }
    const bolum = adres.bolum ?? 1;
    const bolumAdresi = (k: number): string => rgUri(adres.tarih, adres.mukerrer, adres.sira, k === 1 ? null : k, ek)!;
    // Ekin künyesi kalemin künyesidir ve ek olduğunu söyler.
    const kunye: RGKalemi = ek === null ? kalem : { ...kalem, baslik: `${kalem.baslik} (ek ${ek}: bu kalemin eki)`, url, resmi_link: url, bicim: url.endsWith("pdf") ? "pdf" : "htm", tr_uri: bolumAdresi(1) };
    if (bolum > baslar.length) {
      throw new GirdiHatasi([baslar.length === 1 ? `tr_uri: bu kalemin metni tek bölüm; adresi ${bolumAdresi(1)}` : `tr_uri: bu kalemin metni ${baslar.length} bölüm; son bölümün adresi ${bolumAdresi(baslar.length)}`]);
    }

    // Ham arşiv (R2) + arşiv kuyruğu (Görev 12b ek 2; bedesten/aym read-through ile aynı kalıp, aynı `ham-metin.ts` çıkarıcısı): içerik kuyruğa YALNIZ kaynak aktifken ve manifest ham saklamaya izin veriyorsa gider
    // (canlı okuma `olculecek`/`kapali` kaynakta zaten yapılmaz; kod yine de manifest durumuna saygı duyar). Künye fihristen gelen kalemdir; gövdesi resim olan PDF `kismi` gider, PDF/HTM ayrımı çıkarıcıdadır.
    // Bölüm okuması (`/b<k>`) yazmaz: aynı belge kanonik okumada yazılmıştır, bölüm ayrı belge değildir.
    // Ek arşive ayrı belge olarak yazılmaz; metin katmanı olmayan kalemin yer tutucu metni de (arşiv metni baytlardan yeniden üretir ve okuyamaz).
    if (ek === null && ham.metin !== METINSIZ_PDF_METNI && bolum === 1 && rgAktifMi(ctx) && hamYazilabilir(ctx, "resmi_gazete")) await arkaPlanda(ctx, () => hamYazVeKuyrukla(ctx.env, "resmi_gazete", kalem.kimlik, ham, { kunye: kalem, tamlik: belgeTamligi(ham) }), "ham_yazma_hatasi");
    if (govdeEksikMi(ham)) {
      // Resimler belgenin bütününündür: ilk bölümde ya da istenince. Resim eklenemediyse bugünkü not kalır.
      const ekle = resimler !== undefined && istek.depth !== "skeleton" && ((adres.bolum ?? 1) === 1 || resimler.ilk !== undefined);
      const not = ekle ? await govdeResimEkle(ham, resimler, butce.bitis - saatAl(ctx).simdi() - RESIM_PAYI_MS) : null;
      if (not !== null) notlar.push(not);
      if (!ekle || resimler.parcalar.length === 0) notlar.push(GOVDE_RESIM_NOTU);
    }

    const sonraki = bolum < baslar.length ? bolumAdresi(bolum + 1) : null;
    const cikti = belgeGorunumu(
      { ...ham, metin: ham.metin.slice(baslar[bolum - 1], baslar[bolum] ?? baslar[bolum - 1]! + butceKarakteri), kunye: sonraki === null ? kunye : { ...kunye, sonraki_bolum: sonraki } },
      "ana",
      istek,
    );
    const { gorunum, uyarilar: derinlikUyarilari, notlar: derinlikNotlari } = cikti;
    uyarilar.push(...derinlikUyarilari, ...ham.uyarilar);
    notlar.push(...derinlikNotlari);
    const ekler = ek === null ? rgEkleri(ham, kalem.url) : [];
    if (ekler.length > 0) notlar.push(`ekler: ${ekler.slice(0, EK_NOTU_AZAMI).map((e) => `${rgUri(adres.tarih, adres.mukerrer, adres.sira, null, e.ek)} (${e.bicim})`).join(", ")}${ekler.length > EK_NOTU_AZAMI ? ` … (${ekler.length} ek)` : ""}; mevzuat_getir(tr_uri) ile açılır`);
    // Özüt ve iskelet bölümden sonra uygulanır: boş kalan özüt «kalemde yok» diye okunmasın.
    if (istek.depth !== "full" && baslar.length > 1) notlar.push(`${istek.depth} yalnız bu bölüme baktı; öbür bölümlerde de arayın`);
    const aralik = `(${ham.metin.length} karakterlik metnin ${baslar[bolum - 1]! + 1}–${baslar[bolum] ?? ham.metin.length}. karakterleri)`;
    if (sonraki !== null) {
      uyarilar.push("boyut_kirpildi");
      const dar = istek.depth === "full" ? "; yalnız bir konu gerekiyorsa mevzuat_getir aracına bu tr_uri ile sorgu yazın" : "";
      notlar.push(`metin ${baslar.length} bölüm, bu ${bolum}. bölüm ${aralik}; devamı: ${sonraki}${dar}`);
    } else if (bolum > 1) notlar.push(`metin ${baslar.length} bölüm, bu son bölüm ${aralik}; başı: ${bolumAdresi(1)}`);
    const zarf = bitir("sonuc_var", { belgeler: [gorunum], toplam: 1 });
    return kanun === undefined ? zarf : metniSigdir(zarf, [cikti], ctx.gorunumAzami, {});
  } finally {
    butce.birak();
  }
}

// --- araç ---------------------------------------------------------------------------------------------------------------------------

export const resmiGazeteAra = guvenli("resmi_gazete_ara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => {
  const zarf = await resmiGazeteAraZarfi(ctx, girdi);
  const sayfa = listeSayfasi(zarf, Number(zarf.sorgu["sayfa"] ?? 1));
  if (sayfa === null) throw new GirdiHatasi(["sayfa: bu fihristte bu kadar sayfa yok; sayfa alanını küçültün"]);
  return zarfSonucu(sayfa);
});

export const RESMI_GAZETE_ARA_TANIMI = {
  title: "Resmî Gazete ara",
  description:
    "Resmî Gazete fihristini (günlük kalem listesi) getirir. tarih (tek gün) ya da tarih_bas ve tarih_bit (uçlar dahil en çok 14 gün) zorunludur; her gün için ayrı istek yapılır " +
    "ve istekler kaynağa nazik olmak için sırayla gönderilir: 50 sn bütçesi dolarsa kalan günler eksik gün olarak bildirilir (kaynaklar_durumu ve notlar). " +
    `mukerrer yazılmazsa günün mükerrer sayıları da aynı çağrıda okunur (tek günde en çok ${MUKERRER_OKUMA_TEK_GUN}, aralıkta toplam ${MUKERRER_OKUMA_ARALIK} ek istek); okunamayan sayı için mukerrer_sayi_var:<n> uyarısı ve not kalır, onu tarih ve mukerrer=<n> ile sorun. ` +
    "Kalem metni: mevzuat_getir(tr_uri), sonuçtaki tr_uri ile; uzun metin bölüm bölüm gelir, sıradaki bölümün adresini künyedeki sonraki_bolum (tr_uri/b2, tr_uri/b3 …) ve not verir. " +
    "Yanıt zarfı durum ve kaynaklar_durumu taşır; boş gün 'gazete yok' demek değildir. Yanıta sığmayan kalemler sayfa ile istenir. " +
    "Arşiv: canlı kaynak bir günü okuyamazsa o günün fihrist kalemleri arşivden gelir (kaynak_kolu, alinma_zamani; kaynaklar_durumu'nda arsiv). Geçmiş günün fihristi değişmez, bu yüzden bayat_veri " +
    "uyarısı taşımaz; bugünün fihristi sonradan genişleyebileceğinden bayat_veri taşır. Arşivde o gün için kayıt yoksa gün eksik gün olarak kalır (arşivde olmamak 'gazete yok' demek değildir).",
  sema: ResmiGazeteAraGirdisi,
} as const;

export function resmiGazeteAraclariniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "resmi_gazete_ara", RESMI_GAZETE_ARA_TANIMI, (girdi) => resmiGazeteAra(girdi, ctx));
}

