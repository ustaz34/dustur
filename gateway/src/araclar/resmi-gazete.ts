// `resmi_gazete_ara` (Task 15) ve Resmî Gazete kalem metni (`tr://rg/...` kaynağı).
//
// --- resmi_gazete_ara ---------------------------------------------------------------------------------------------------------
// Girdi: `{tarih}` ya da `{tarih_bas, tarih_bit}` (ikisi birden ya da hiçbiri geçersiz; `YYYY-AA-GG`, takvimde var olan gün). Aralık uçlar dahil en çok 14 gündür;
// 1920-01-01'den önceki ve İstanbul'da bugünden sonraki günler girdi hatasıdır (kaynağa gitmeden: adaptör de reddederdi). `mukerrer` yalnız tek günle verilir
// (fihristin `mukerrer_sayi_var:<n>` uyarısının işaret ettiği mükerrer sayının fihristi).
//
// Gün başına BİR `fihrist` çağrısı yapılır ve çağrılar SIRAYLA gönderilir (bir önceki dönmeden sonrakisi gitmez). Gerekçe: `cumhurbaskanligi` kovası 1 istek / 3 sn
// hızındadır ve bekçi kuyruğu en çok 10 çağrı bekletir; 14 çağrıyı birden göndermek `hiz_siniri/kuyruk_dolu` üretirdi. Ortak 50 sn bütçesi (`yeniButce`) dolunca
// kalan günler için bekçiye HİÇ gidilmez: parçaları `zaman_asimi/arac_butcesi` olur (dürüst eksik gün) ve `sorgu_yorumu.notlar`a `eksik_gunler: <gün> (<sebep>) …`
// yazılır. Art arda iki gün kaynak hatası verirse (404 ve «yalnız mükerrer» günü hariç) kalan günler sorulmaz (`<sebep>/sorulmadi`, `sorulmayan_gunler` notu). Gelen günlerin kalemleri yine döner (`sonuc_var` + `proceed_with_caveat`); hiçbir gün gelmediyse `kaynak_erisilemedi`.
// Birleştirme `zarflariBirlestir` iledir; `mukerrer_sayi_var:<n>` uyarıları olduğu gibi geçer (caveat).
//
// Arşiv (Görev 12b, spec §6): canlı kaynağın DÜŞTÜĞÜ gün için (`parcaKarari` hata) o günün arşivdeki fihrist kalemleri döner (`arsivRgFihristi`; mükerrer süzgeci korunur). Canlı çalışan güne arşivden
// HİÇ bakılmaz. Geçmiş günün fihristi değişmez: `bayat_veri` YOKTUR; bugünün fihristi gün içinde büyüyebilir: `bayat_veri` eklenir. Arşivden dolan gün `eksik_gunler`den düşer; arşivde de olmayan gün
// eksik kalır (yokluk kanıtı değil). Arşiv hatası canlıyı bozmaz (`arsiv_kolu_hata/…`). Arşive içerik RG kalem okumasından gelir (read-through: `hamYazVeKuyrukla`, yalnız kaynak AKTİFken).
//
// --- kalem metni -------------------------------------------------------------------------------------------------------------------
// `rgKalemZarfi`: günün fihristi alınır, `sira` (ve `mukerrer`) ile eşleşen kalemin `url`i `kalem_getir`e verilir; metin `derinlikUygula` ile indirilir. Bu araç
// yalnız `tr://rg/...` kaynak şablonundan çağrılır (RG kalem metni için ayrı bir MCP aracı yoktur: Aşama 1 araç sayısı sabittir).
//
// Fihrist `parcaKarari` ile (zarflariBirlestir kuralı) değerlendirilir; "sıra bulunamadı" (`sonuc_yok`) YALNIZ fihrist sağlıklı ve tamamsa söylenir:
//   - öğe yok + engel/bozuk kanarya/tavan/`toplam > 0` → kaynak_erisilemedi (parcaKarari);
//   - öğe var ama sıra yok + `sonuc_tavani_kesildi` ya da `toplam` > öğe sayısı ya da bozuk kanarya (liste eksik olabilir) → kaynak_erisilemedi(indeks_yok) + eslesme_belirsiz;
//   - `mukerrer_sayi_var:<n>` uyarısı var ve adreste mükerrer yoksa (kalem bir mükerrer sayıda olabilir) → sonuc_yok kalır ama eslesme_belirsiz + not eklenir.
// Metin `max_tokens`ta kesilirse `devam_imleci` KALDIRILIR (kaynak okumasında imleç girdisi yoktur ve RG için `getir` aracı yoktur): `boyut_kirpildi` uyarısı ve
// "devam yolu yok, resmi_link'ten okuyun" notu eklenir.
// Kalemin PDF'inde gövde resimse (Karar 12142) okunan satırlar yine verilir: `govde_resim_olabilir`, künyede `tamlik: "kismi"` ve resmi_link'e yönlendiren not (`govde-resim.ts`).

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { arsivRgFihristi, RG_ARSIV_NOTU } from "../arsiv/mevzuat-kolu";
import { arkaPlanda, arsivAl, girdiDogrula, GirdiHatasi, hamYazilabilir, parcalariCalistir, saatAl, tekCagri, yeniButce, type FederasyonBaglami } from "../federasyon";
import { hamYazVeKuyrukla } from "../arsiv/kuyruk";
import { belgeTamligi, GOVDE_RESIM_NOTU, govdeEksikMi } from "../govde-resim";
import { kunyeKaydet } from "../kunye-onbellek";
import { istanbulZamani, Tarih, type KaynakSonucu, type RGKalemi, type Sebep } from "../tipler";
import { zarflariBirlestir, type ArsivKolu, type BelgeGorunumu, type Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { aracKaydet, belgeGorunumu, benzersiz, guvenli, parcaKarari, zarfKur, zarfSonucu, type DerinlikIstegi, type KaynakDurumuGirdisi } from "./ortak";

export const GUN_SAYISI_AZAMI = 14;
/** Art arda bu kadar gün kaynak hatası gelirse kalan günler sorulmaz: engel sayfası ya da arıza sürerken site zorlanmaz. */
const ARDISIK_HATA_AZAMI = 2;
const ILK_GUN = "1920-01-01";
/** `tr://rg/.../<sıra>` ve `.../M<n>/...` sınırları (`resmi_gazete_ara`daki `mukerrer` sınırıyla aynı). */
export const RG_SIRA_AZAMI = 9999;
export const RG_MUKERRER_AZAMI = 999_999;
const GUN_MS = 86_400_000;

export const ResmiGazeteAraGirdisi = z
  .strictObject({
    tarih: Tarih.optional().describe("Tek gün, YYYY-AA-GG. tarih ya da (tarih_bas ve tarih_bit) verilmelidir."),
    tarih_bas: Tarih.optional().describe("Aralığın ilk günü (dahil), YYYY-AA-GG. tarih_bit ile birlikte verilmelidir."),
    tarih_bit: Tarih.optional().describe("Aralığın son günü (dahil), YYYY-AA-GG. Aralık en çok 14 gündür."),
    mukerrer: z.number().int().min(1).max(RG_MUKERRER_AZAMI).optional().describe("Yalnız tarih ile: o günün n. mükerrer sayısının fihristi (mukerrer_sayi_var:<n> uyarısı gelirse)."),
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

/** `bas`..`bit` (uçlar dahil) gün sayısı; iki tarih de geçerli `YYYY-AA-GG`dir. */
function gunSayisi(bas: string, bit: string): number {
  return Math.round((Date.parse(`${bit}T00:00:00Z`) - Date.parse(`${bas}T00:00:00Z`)) / GUN_MS) + 1;
}

function gunler(bas: string, bit: string): string[] {
  const t0 = Date.parse(`${bas}T00:00:00Z`);
  return Array.from({ length: gunSayisi(bas, bit) }, (_, i) => new Date(t0 + i * GUN_MS).toISOString().slice(0, 10));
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
  try {
    // Sıralı: bir önceki dönmeden sonrakini gönderme. Bütçe dolunca `parcalariCalistir` bekçiye gitmeden `zaman_asimi/arac_butcesi` döner.
    let ardisikHata = 0;
    for (const gun of liste) {
      const onceki = parcalar.at(-1);
      if (ardisikHata >= ARDISIK_HATA_AZAMI && onceki?.tamam === false) {
        sorulmayan.push(gun);
        parcalar.push({ kaynak: "resmi_gazete", tamam: false, sebep: onceki.sebep, ayrinti: "sorulmadi" });
        continue;
      }
      const s = await parcalariCalistir(ctx, [{ kaynak: "resmi_gazete", islem: "fihrist", parametreler: { gun, ...(g.mukerrer === undefined ? {} : { mukerrer: g.mukerrer }) } }], butce);
      const parca = s.parcalar[0]!;
      parcalar.push(parca);
      // Kaynağın yanıtı hata sayılmaz: 404 (o gün gazete yok) ve yalnız mükerrer sayısı olan gün.
      const yanitGeldi = parca.tamam || parca.sebep === "http_404" || parca.ayrinti?.startsWith("yalniz_mukerrer_fihristi:") === true;
      ardisikHata = yanitGeldi ? 0 : ardisikHata + 1;
      for (const [kaynak, zaman] of Object.entries(s.engeller)) if (zaman !== undefined) engeller[kaynak] = zaman;
      for (const k of s.bozukKanaryalar) bozuk.add(k);
    }
  } finally {
    butce.birak();
  }

  // Arşiv fihristi (Görev 12b): canlı DÜŞEN gün (`parcaKarari` hata: kaynak hatası ya da kanıtsız boş) için o günün arşivdeki kalemleri döner. Canlı çalışan güne arşivden HİÇ bakılmaz. Geçmiş gün fihristi
  // değişmez (`bayat_veri` yok); bugünün fihristi gün içinde büyüyebileceğinden `bayat_veri` eklenir. Arşiv hatası canlıyı bozmaz (`arsivRgFihristi` fırlatmaz).
  const simdiMs = saatAl(ctx).simdi();
  const ab = arsivAl(ctx);
  const dusenGunler = ab === null ? [] : liste.filter((_, i) => parcaKarari(parcalar[i]!, engeller, bozuk, simdiMs).tur === "hata");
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

  const eksik = parcalar.flatMap((p, i) => (p.tamam || arsivGunleri.includes(liste[i]!) ? [] : [`${liste[i]} (${p.sebep}${p.ayrinti === undefined ? "" : `/${p.ayrinti}`})`]));
  const zarf = zarflariBirlestir(parcalar, engeller, bozuk, {
    simdi: saatAl(ctx).simdi(),
    sorgu: { ...g },
    notlar: [
      ...(eksik.length === 0 ? [] : [`eksik_gunler: ${eksik.join(", ")}`]),
      ...(sorulmayan.length === 0 ? [] : [`sorulmayan_gunler: ${sorulmayan[0]} – ${sorulmayan.at(-1)}: kaynak art arda ${ARDISIK_HATA_AZAMI} gün yanıt vermedi, kalan günler için istek atılmadı; daha sonra yeniden deneyin`]),
    ],
    uyarilar: [],
    kapsamNotu: null,
    ...(arsivKolu === null ? {} : { arsiv: arsivKolu }),
  });
  const ogeler = parcalar.flatMap((p) => (p.tamam ? p.ogeler : []));
  if (ogeler.length > 0) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, ogeler), "onbellek_hatasi");
  return zarf;
}

// --- kalem metni -----------------------------------------------------------------------------------------------------------------

export type RgKalemiAdresi = { tarih: string; mukerrer: number | null; sira: number };

/**
 * `tr://rg` adresinin sınırları (`resmi_gazete_ara` ile aynı): tarih 1920-01-01 ile bugün (İstanbul, `bugun` = `YYYY-AA-GG`) arasında, mükerrer
 * 1–`RG_MUKERRER_AZAMI`, sıra 0–`RG_SIRA_AZAMI` (0 = PDF kalemi). Dilbilgisi (`ayristir`) ve takvim geçerliliği çağıranda denetlenmiştir.
 */
export function rgAdresiGecerliMi(a: RgKalemiAdresi, bugun: string): boolean {
  return a.tarih >= ILK_GUN && a.tarih <= bugun && Number.isInteger(a.sira) && a.sira >= 0 && a.sira <= RG_SIRA_AZAMI && (a.mukerrer === null || (Number.isInteger(a.mukerrer) && a.mukerrer >= 1 && a.mukerrer <= RG_MUKERRER_AZAMI));
}

/** Öğe veren fihristin eksik olabileceğine işaret eden ilk neden (yoksa `null`): kalem bulunamadığında yokluğun kanıtı sayılmaz. */
function fihristEksikNedeni(p: Extract<KaynakSonucu, { tamam: true }>, bozuk: boolean): string | null {
  if (p.uyarilar.includes("sonuc_tavani_kesildi")) return "sonuc_tavani_kesildi";
  if (p.toplam > p.ogeler.length) return "toplam_oge_sayisini_asiyor";
  if (bozuk) return "kanarya_bozuk";
  return null;
}

/**
 * RG kalem metni kesildiyse (`devam_imleci` var ya da derinlik `devam_imleci_verilemedi` dedi) devam yolu yoktur: imleç kaldırılır (kullanılamaz bir vaat
 * olurdu), `boyut_kirpildi` uyarısı ve "resmi_link'ten okuyun" notu eklenir. Kesilmediyse hiçbir şey eklenmez.
 */
export function rgKesilmeDenetimi(gorunum: BelgeGorunumu, derinlikUyarilari: readonly string[]): { belge: BelgeGorunumu; uyarilar: string[]; notlar: string[] } {
  if (gorunum.devam_imleci === null && !derinlikUyarilari.includes("devam_imleci_verilemedi")) return { belge: gorunum, uyarilar: [], notlar: [] };
  return {
    belge: { ...gorunum, devam_imleci: null },
    uyarilar: ["boyut_kirpildi"],
    notlar: [`metin ${gorunum.token_tahmini} token'da kesildi; devam yolu yok, resmi_link'ten okuyun`],
  };
}

/** `resmi_gazete` manifestte `aktif` mi? (`olculecek`/`kapali` kaynak arşive içerik üretmez.) */
function rgAktifMi(ctx: FederasyonBaglami): boolean {
  return Object.hasOwn(ctx.manifestler.kaynaklar, "resmi_gazete") && ctx.manifestler.kaynaklar["resmi_gazete"]!.durum === "aktif";
}

/** `tr://rg/<tarih>[/M<n>]/<sıra>`: fihrist → kalem → `kalem_getir` → derinlik (bkz. dosya başı). Kaynak sorunları zarf, girdi sorunları istisnadır. */
export async function rgKalemZarfi(ctx: FederasyonBaglami, adres: RgKalemiAdresi, istek: DerinlikIstegi, sorgu: Record<string, unknown>): Promise<Zarf> {
  const durumlar: KaynakDurumuGirdisi[] = [];
  const notlar: string[] = [];
  const uyarilar: string[] = [];
  const bitir = (durum: Zarf["durum"], o: { sebep?: Sebep; belgeler?: BelgeGorunumu[]; toplam: number | null }): Zarf =>
    zarfKur({
      durum,
      sebep: o.sebep ?? null,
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

  const butce = yeniButce(ctx);
  try {
    const s = await parcalariCalistir(
      ctx,
      [{ kaynak: "resmi_gazete", islem: "fihrist", parametreler: { gun: adres.tarih, ...(adres.mukerrer === null ? {} : { mukerrer: adres.mukerrer }) } }],
      butce,
    );
    const fihrist = s.parcalar[0]!;
    const karar = parcaKarari(fihrist, s.engeller, s.bozukKanaryalar, saatAl(ctx).simdi());
    uyarilar.push(...karar.uyarilar);
    if (karar.tur === "hata" || !fihrist.tamam) {
      if (karar.tur === "hata") return hataDurumu("resmi_gazete.fihrist", karar.sebep, karar.ayrinti);
      return hataDurumu("resmi_gazete.fihrist", "ayristirma", "parca_degerlendirilemedi");
    }
    durumlar.push({ kaynak: "resmi_gazete", durum: "tamam", sebep: null, toplam: fihrist.toplam });
    const kalem = fihrist.ogeler.find((o): o is RGKalemi => o.tip === "rg" && o.sira === adres.sira && (o.mukerrer ?? null) === adres.mukerrer);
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
      const mukerrerler = benzersiz(fihrist.uyarilar.filter((u) => u.startsWith("mukerrer_sayi_var:")).map((u) => u.slice("mukerrer_sayi_var:".length)));
      if (adres.mukerrer === null && mukerrerler.length > 0) {
        uyarilar.push("eslesme_belirsiz");
        notlar.push(`gün mükerrer sayı(lar) içeriyor (${mukerrerler.join(", ")}): sıra ${adres.sira} bir mükerrer sayıda olabilir; ${mukerrerler.slice(0, 3).map((n) => `tr://rg/${adres.tarih}/M${n}/<sıra>`).join(", ")} adreslerini deneyin`);
      }
      return bitir("sonuc_yok", { toplam: 0 });
    }
    await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, [kalem]), "onbellek_hatasi");

    const r = await tekCagri(ctx, butce, "resmi_gazete", "kalem_getir", { url: kalem.url });
    if (!r.tamam) return hataDurumu("resmi_gazete.kalem_getir", r.sebep, r.ayrinti);
    if (r.islem !== "getir") return hataDurumu("resmi_gazete.kalem_getir", "ayristirma", "islem_getir_degil");
    durumlar.push({ kaynak: "resmi_gazete", durum: "tamam", sebep: null, toplam: null });
    const ham = r.veri;
    // Ham arşiv (R2) + arşiv kuyruğu (Görev 12b ek 2; bedesten/aym read-through ile aynı kalıp, aynı `ham-metin.ts` çıkarıcısı): içerik kuyruğa YALNIZ kaynak aktifken ve manifest ham saklamaya izin veriyorsa gider
    // (canlı okuma `olculecek`/`kapali` kaynakta zaten yapılmaz; kod yine de manifest durumuna saygı duyar). Künye fihristen gelen kalemdir; gövdesi resim olan PDF `kismi` gider, PDF/HTM ayrımı çıkarıcıdadır.
    if (rgAktifMi(ctx) && hamYazilabilir(ctx, "resmi_gazete")) await arkaPlanda(ctx, () => hamYazVeKuyrukla(ctx.env, "resmi_gazete", kalem.kimlik, ham, { kunye: kalem, tamlik: belgeTamligi(ham) }), "ham_yazma_hatasi");
    if (govdeEksikMi(ham)) notlar.push(GOVDE_RESIM_NOTU);

    const { gorunum, uyarilar: derinlikUyarilari } = belgeGorunumu({ ...ham, kunye: kalem }, "ana", istek);
    uyarilar.push(...derinlikUyarilari, ...ham.uyarilar);
    const kesilme = rgKesilmeDenetimi(gorunum, derinlikUyarilari);
    uyarilar.push(...kesilme.uyarilar);
    notlar.push(...kesilme.notlar);
    const belge = kesilme.belge;
    return bitir("sonuc_var", { belgeler: [belge], toplam: 1 });
  } finally {
    butce.birak();
  }
}

// --- araç ---------------------------------------------------------------------------------------------------------------------------

export const resmiGazeteAra = guvenli("resmi_gazete_ara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await resmiGazeteAraZarfi(ctx, girdi)));

export const RESMI_GAZETE_ARA_TANIMI = {
  title: "Resmî Gazete ara",
  description:
    "Resmî Gazete fihristini (günlük kalem listesi) getirir. tarih (tek gün) ya da tarih_bas ve tarih_bit (uçlar dahil en çok 14 gün) zorunludur; her gün için ayrı istek yapılır " +
    "ve istekler kaynağa nazik olmak için sırayla gönderilir: 50 sn bütçesi dolarsa kalan günler eksik gün olarak bildirilir (kaynaklar_durumu ve notlar). " +
    "mukerrer_sayi_var:<n> uyarısı gelirse aynı tarih ve mukerrer=<n> ile mükerrer sayının fihristi sorulur. Kalem metni için sonuçtaki tr_uri, tr://{+yol} kaynak şablonuyla okunur. " +
    "Yanıt zarfı durum ve kaynaklar_durumu taşır; boş gün 'gazete yok' demek değildir. " +
    "Arşiv: canlı kaynak bir günü okuyamazsa o günün fihrist kalemleri arşivden gelir (kaynak_kolu, alinma_zamani; kaynaklar_durumu'nda arsiv). Geçmiş günün fihristi değişmez, bu yüzden bayat_veri " +
    "uyarısı taşımaz; bugünün fihristi sonradan genişleyebileceğinden bayat_veri taşır. Arşivde o gün için kayıt yoksa gün eksik gün olarak kalır (arşivde olmamak 'gazete yok' demek değildir).",
  sema: ResmiGazeteAraGirdisi,
} as const;

export function resmiGazeteAraclariniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "resmi_gazete_ara", RESMI_GAZETE_ARA_TANIMI, (girdi) => resmiGazeteAra(girdi, ctx));
}

