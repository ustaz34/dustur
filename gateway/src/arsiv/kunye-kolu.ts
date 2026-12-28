// Arşivin `kunye_dogrula`ya bağlanması (Görev 12b): karar atfının KÜNYESİ arşivde kayıtlı mı (sıcak belge anahtarı, sonra soğuk künye dizini).
//
// Bu kol YALNIZ künyeye bakar: karar METNİ okunmaz (R2 paketi açılmaz, sıcağa alma yapılmaz) ve metin üzerinden hiçbir hüküm kurulmaz. Arşiv metni maskelidir ve kesik olabilir; alıntı doğrulamasında
// kullanılırsa `alinti_eslesir: false` (yanlış olumsuz) üretirdi. Bu yüzden `kunye_dogrula`nın canlı yolu arşivsiz kalır (`kunye-dogrula.ts` `gozcuKur`), arşiv ayrı ve künye düzeyinde sorgulanır.
//
// Sözleşme (spec §6, `kunye_dogrula`): arşivde bulunan künye `var` sayılır ve `dogrulama_kaynagi: "arsiv"` ile işaretlenir; arşivde BULUNMAMAK yokluk kanıtı DEĞİLDİR (`yok` dönüşü çağırana
// yalnız "arşivden bir şey öğrenilmedi" der). `arsivdenKararKunyesi` ASLA fırlatmaz (hata `hata` değeridir), kendi süre bütçesiyle çalışır ve canlı yolu bozmaz.
//
// Eşleşme: sıcakta birincil anahtar atfın `tr://yargitay|danistay/<daire>/<esas>/<karar>` adresidir (`belgeKimligi`); soğukta (daire_normal, esas_no, karar_no) dizini. Danıştay kararı arşivde iki etiketten
// biriyle durur ("15. Daire", "Danıştay 15. Daire Başkanlığı"; `arsivEtiketleri`): iki katmanda da ikisi aynı sorguda aranır. Aynı künyeyle birden fazla ve birbirinden FARKLI kayıt (tarih ya da kaynak
// farkı) varsa sonuç `belirsiz`dir (hangisinin kastedildiği bilinemez); aynı künyeli tekrarlar tek kayıt sayılır.

import { arsivEtiketleri } from "../daire-normal";
import { gorunmezsiz } from "../gorunmez";
import { Sonuc, type KaynakKolu, type Sebep } from "../tipler";
import { ayristir, slug, uret } from "../tr-uri";
import type { ArsivBaglami } from "./baglam";
import { bitisiDenetle, butceyle, CagriBitti, zamanOku } from "./karar-kolu";
import { KOL_UYARILARI, type KolUyarisi } from "./kol-uyarilari";
import { OKUMA_KOTASI_UYARISI, OkumaKotasiDolu } from "./okuma-kotasi";
import { gunluk } from "./sicak-depo";
import { dairesizNumaraMi, korpusKunyesi, sogukKunyeAra, sogukSorguDestekleniyorMu, type SogukKunyeFiltresi } from "./soguk";

/** Arşiv künye denetiminin TOPLAM süresi: aşılırsa `arsiv_kolu_hata/zaman_asimi` ile düşer, canlı sonuç beklemez/bozulmaz. */
export const KUNYE_ARSIV_BUTCESI_MS = 3_000;

/** Bu kolun üretebileceği uyarılar (kapalı küme; `arsiv_kolu_hata/` önekinde, caveat). Üç kolun ortak kümesidir (`kol-uyarilari.ts`). */
export const KUNYE_KOLU_UYARILARI = KOL_UYARILARI;
export type KunyeKoluUyarisi = KolUyarisi;

type ArsivKararKunyesi = Extract<Sonuc, { tip: "karar" }>;

/** Atıf bir dairenindir: dairesi boşsa numara bütün dairelerde aranmaz (`karar_ara` arar), başka dairenin kararı atıftaki sanılırdı. */
const aranabilirMi = (f: SogukKunyeFiltresi): boolean => !dairesizNumaraMi(f) && sogukSorguDestekleniyorMu(f);

/** Aranan atıf: `uri` kanonik adres (`kararAdresi`), diğerleri atıftaki daire ve numaralar (`YYYY/N` ya da `YYYY-N`). */
export type ArsivKunyeHedefi = {
  uri: string;
  source: "yargitay" | "danistay";
  daire: string;
  esas_no: string;
  karar_no: string;
};

export type ArsivKunyeSonucu =
  /** Künye arşivde kayıtlı. `kolu`: bulunduğu katman; `alinma_zamani`: arşive alınma zamanı (zarf biçimi; soğukta `null`). */
  | { durum: "bulundu"; kunye: ArsivKararKunyesi; kolu: KaynakKolu; alinma_zamani: string | null }
  /** Aynı künyeyle birbirinden farklı birden fazla kayıt var. Yokluk değildir; olumlu kanıt olarak da kullanılmaz. */
  | { durum: "belirsiz"; not: string }
  /** Arşivde bulunamadı: YOKLUK KANITI DEĞİLDİR. Kayıt duruyor ama künyesi okunamıyorsa `yok` değil `hata`dır (`arsiv_kolu_hata/kunye`; sıcak ve soğuk kol aynı). */
  | { durum: "yok" }
  /**
   * Sıcakta yok ve soğuk künye dizini ARANMADI (D1 okuma kotası dolu; N-2): `yok`tan ayrıdır, çağıran "arşivde bulunamadı" diyemez. `dolan` yalnız toplu çağrının kendi payı dolduysa yazılır: sonraki çağrıda
   * yeniden aranır. Yoksa aylık kotadır.
   */
  | { durum: "atlandi"; uyari: typeof OKUMA_KOTASI_UYARISI; dolan?: "cagri_payi" }
  | { durum: "hata"; uyari: KunyeKoluUyarisi; sebep: Sebep };

/**
 * Atfın künyesini arşivde arar: önce sıcak (`tr://` anahtarıyla tek satır), bulunamazsa soğuk künye dizini. Karar metni okunmaz. ASLA fırlatmaz; `butceMs` (varsayılan
 * `KUNYE_ARSIV_BUTCESI_MS`) dolarsa `arsiv_kolu_hata/zaman_asimi` döner.
 */
export async function arsivdenKararKunyesi(ab: ArsivBaglami, h: ArsivKunyeHedefi, butceMs: number = KUNYE_ARSIV_BUTCESI_MS): Promise<ArsivKunyeSonucu> {
  return butceyle(ab, () => arsivdenKararKunyesiIc(ab, h), butceMs, (): ArsivKunyeSonucu => {
    uyariGunlugu(ab, "arsiv_kolu_hata/zaman_asimi");
    return { durum: "hata", uyari: "arsiv_kolu_hata/zaman_asimi", sebep: "zaman_asimi" };
  });
}

function uyariGunlugu(ab: ArsivBaglami, uyari: KunyeKoluUyarisi): void {
  try {
    gunluk(ab, "arsiv_kolu_uyari", { uyari });
  } catch {
    // günlük (saat dikişi dahil) yazılamıyor: yapılacak bir şey yok; kol yine de değer olarak düşer
  }
}

/** Kayıt arşivde var ama künyesi okunamıyor. */
function kunyeOkunamadi(ab: ArsivBaglami): ArsivKunyeSonucu {
  uyariGunlugu(ab, "arsiv_kolu_hata/kunye");
  return { durum: "hata", uyari: "arsiv_kolu_hata/kunye", sebep: "ayristirma" };
}

/** Kararın sıcakta durabileceği adresler: atfın kendi adresi önde, Danıştay'da dairenin öbür etiketiyle kurulan adres ardında. Atıftaki yazım iki etiketten de farklıysa üçtür (Yargıtay "6. Dairesi"). */
function sicakAdresler(h: ArsivKunyeHedefi): string[] {
  const etiketler = arsivEtiketleri(h.daire);
  const ayr = etiketler.length === 1 ? null : ayristir(h.uri);
  return ayr === null ? [h.uri] : [...new Set([h.uri, ...etiketler.map((d) => uret({ ...ayr, parcalar: { ...ayr.parcalar, birim: slug(d) } }))])];
}

/** Arşive neden bakılamadı: toplu çağrının okuma payı ya da aylık okuma kotası dolu, süre yetmedi, D1 hata verdi (okunamayan künye dâhil). */
export type ArsivEngeli = "cagri_payi" | "kota" | "sure" | "hata";

export type KararNosununSahibi =
  | { durum: "bulundu"; kunye: ArsivKararKunyesi }
  /** Bakıldı: bu daire ve karar numarasıyla kayıt yok. */
  | { durum: "yok" }
  /** Kayıtlar var, esasları birbirinden farklı: numaranın kimin olduğu söylenemez. */
  | { durum: "belirsiz" }
  /** Yanıt alınamadı: «kayıt yok» DEĞİLDİR. */
  | { durum: "bakilamadi"; neden: ArsivEngeli };

/**
 * Atfın (daire, karar no) numarasını arşivde taşıyan kararın künyesi: esası yanlış yazılmış olabilecek atıf için (`kunye-dogrula.ts` `kararNosununSahibi`). Yalnız soğuk dizin aranır (`kunye_daire_karar`; Danıştay'da iki
 * etiket aynı sorguda). ASLA fırlatmaz.
 */
export async function arsivdenKararNoylaKunye(ab: ArsivBaglami, h: Pick<ArsivKunyeHedefi, "source" | "daire" | "karar_no">, butceMs: number): Promise<KararNosununSahibi> {
  const ara = async (): Promise<KararNosununSahibi> => {
    try {
      const filtre = { daire: h.daire, karar_no: h.karar_no, source: h.source };
      if (!aranabilirMi(filtre)) return { durum: "bakilamadi", neden: "hata" };
      const adaylar = await sogukKunyeAra(ab, filtre, 10);
      if (adaylar.length === 0) return { durum: "yok" };
      if (new Set(adaylar.map((a) => a.esas_no)).size !== 1) return { durum: "belirsiz" };
      const k = Sonuc.parse({ ...korpusKunyesi(adaylar[0]!), kaynak_kolu: "arsiv_soguk", tamlik: "tam" });
      return k.tip === "karar" ? { durum: "bulundu", kunye: k } : { durum: "bakilamadi", neden: "hata" };
    } catch (e) {
      if (e instanceof OkumaKotasiDolu) gunluk(ab, "arsiv_kolu_uyari", { uyari: OKUMA_KOTASI_UYARISI });
      else uyariGunlugu(ab, "arsiv_kolu_hata/beklenmeyen");
      return { durum: "bakilamadi", neden: !(e instanceof OkumaKotasiDolu) ? "hata" : e.dolan === "cagri_payi" ? "cagri_payi" : "kota" };
    }
  };
  return butceyle(ab, ara, butceMs, (): KararNosununSahibi => {
    uyariGunlugu(ab, "arsiv_kolu_hata/zaman_asimi");
    return { durum: "bakilamadi", neden: "sure" };
  });
}

type Bulunan = Extract<ArsivKunyeSonucu, { durum: "bulundu" }>;

/** Aynı künyeli tekrarlar (aynı tarih, iki etiketli aynı daire) tek kayıttır, ilki döner; tarih ya da kaynak farkı belirsizliktir. */
function tekKayit(bulunanlar: readonly Bulunan[]): ArsivKunyeSonucu {
  const kimligi = ({ kunye: k }: Bulunan): string => JSON.stringify([k.karar_tarihi, k.mahkeme, arsivEtiketleri(k.daire ?? "")[0]]);
  return new Set(bulunanlar.map(kimligi)).size === 1
    ? bulunanlar[0]!
    : { durum: "belirsiz", not: "arşivde aynı esas/karar numarası ve daire ile birbirinden farklı birden fazla künye var: eşleşme belirsiz" };
}

async function arsivdenKararKunyesiIc(ab: ArsivBaglami, h: ArsivKunyeHedefi): Promise<ArsivKunyeSonucu> {
  try {
    // --- 1. sıcak: birincil anahtar = atfın kanonik adresi (Danıştay'da iki etiketinki) -----------------------------------------
    const adresler = sicakAdresler(h);
    const { results: satirlar } = await ab.env.ARSIV_SICAK.prepare(
      `SELECT kimlik, kunye_json, kaynak_kolu, alinma_zamani FROM belge WHERE kimlik ${adresler.length === 1 ? "= ?1" : `IN (${adresler.map((_, i) => `?${i + 1}`).join(", ")})`} AND tur = 'karar'`,
    )
      .bind(...adresler)
      .all<{ kimlik: string; kunye_json: string; kaynak_kolu: KaynakKolu; alinma_zamani: string }>();
    const sicaklar: Bulunan[] = [];
    for (const satir of satirlar.sort((a, b) => adresler.indexOf(a.kimlik) - adresler.indexOf(b.kimlik))) {
      let ham: unknown;
      try {
        ham = JSON.parse(gorunmezsiz(satir.kunye_json));
      } catch {
        ham = null;
      }
      const k = Sonuc.safeParse(ham);
      if (k.success && k.data.tip === "karar") sicaklar.push({ durum: "bulundu", kunye: k.data, kolu: satir.kaynak_kolu === "canli" ? "arsiv_sicak" : satir.kaynak_kolu, alinma_zamani: zamanOku(satir.alinma_zamani) });
      else gunluk(ab, "sicak_belge_kunyesi_bozuk", { kimlik: satir.kimlik }); // bozuk künye kanıt değildir: öbür kayda ya da soğuk dizine bakılır
    }
    if (sicaklar.length > 0) return tekKayit(sicaklar);
    const bulunamadi = (): ArsivKunyeSonucu => (satirlar.length === 0 ? { durum: "yok" } : kunyeOkunamadi(ab));

    // --- 2. soğuk künye dizini -------------------------------------------------------------------------------------------------
    const filtre = { daire: h.daire, esas_no: h.esas_no, karar_no: h.karar_no, source: h.source };
    if (!aranabilirMi(filtre)) return bulunamadi();
    bitisiDenetle(ab);
    // D1 okuma kotası dolu (SEC-2): soğuk künye araması ATLANIR (arşiv hatası değil, canlı yol etkilenmez) ve bu `atlandi` olarak bildirilir.
    const adaylar = await sogukKunyeAra(ab, filtre, 3).catch((e: unknown): OkumaKotasiDolu => {
      if (!(e instanceof OkumaKotasiDolu)) throw e;
      gunluk(ab, "arsiv_kolu_uyari", { uyari: OKUMA_KOTASI_UYARISI });
      return e;
    });
    if (adaylar instanceof OkumaKotasiDolu) return { durum: "atlandi", uyari: OKUMA_KOTASI_UYARISI, ...(adaylar.dolan === "cagri_payi" ? { dolan: adaylar.dolan } : {}) };
    if (adaylar.length === 0) return bulunamadi();

    const soguklar: Bulunan[] = [];
    for (const a of adaylar) {
      try {
        const k = Sonuc.parse({ ...korpusKunyesi(a), kaynak_kolu: "arsiv_soguk", tamlik: "tam" });
        if (k.tip === "karar") soguklar.push({ durum: "bulundu", kunye: k, kolu: "arsiv_soguk", alinma_zamani: null });
      } catch {
        // bozuk/tanınmayan kaynaklı satır: künye kurulamaz (aşağıda hiç künye kalmazsa `arsiv_kolu_hata/kunye`)
      }
    }
    return soguklar.length === 0 ? kunyeOkunamadi(ab) : tekKayit(soguklar);
  } catch (e) {
    if (e instanceof CagriBitti) throw e;
    // Beklenmeyen (D1 hatası dahil): canlı yolu bozmadan sabit uyarı (ileti, yığın ve veri yazılmaz).
    uyariGunlugu(ab, "arsiv_kolu_hata/beklenmeyen");
    return { durum: "hata", uyari: "arsiv_kolu_hata/beklenmeyen", sebep: "baglanti_kesildi" };
  }
}
