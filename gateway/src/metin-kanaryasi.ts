// Belge metni kanaryası (tasarım 2026-12-29 arıza haberi §3): kanarya turunun ardından (`zamanlanmis.ts`, gerektiğinde yüklenir).
//
// Metni verilen etkin kaynaklardan (`metin-kaydi.ts`) her gün en uzun süredir sıra almayan ceil(N/7) tanesi ve önceki gün(ler)de düşenler denenir. Aynı kovadakiler sırayla, düşenler en sonda:
// düşen kaynağın açtığı devre öbürlerine denk gelmesin. Açık devreden dönen ve tur süresine yetişmeyen «ölçülmedi»dir. Kaynak başına kanaryanın az önce okuduğu listenin ilk
// belgesi, araçların kendi yolundan bir kez açılır: karar ve kurum belgesi `karar_getir`, Resmî Gazete kalemi `mevzuat_getir`, resmi veri `resmi_veri`. mevzuat.gov.tr'nin metni araçlarda yalnız Bedesten'in
// yedeğidir ve istenerek seçilemez: onun `metin` adımı doğrudan sorulur (`tekCagri`).
//
// Deneme hiçbir şeyi saklamaz: arşiv kapalıdır, ham metin yazılmaz (`ham_saklama: false`), KV yerine denemeyle birlikte atılan bellek verilir. Hüküm, kaynağın metin isteğine verdiği yanıttan çıkar.
// Günlüğe yalnız sayılar yazılır.

import type { AracBaglami } from "./araclar/baglam";
import { kararGetirZarfi } from "./araclar/karar";
import { mevzuatGetirZarfi } from "./araclar/mevzuat";
import { resmiVeriZarfi } from "./araclar/resmi-veri";
import { bekciReddi, DEVREDEN_DONDU } from "./bekci-reddi";
import type { Env } from "./env";
import { bekciUcu, tekCagri, yeniButce } from "./federasyon";
import { GOVDE_RESIM_UYARISI, resimdenMi } from "./govde-resim";
import type { KanaryaDikisi } from "./kanarya";
import { kunyeKaydet } from "./kunye-onbellek";
import { manifestler as paketliManifestler } from "./manifestler";
import { METIN_ANAHTARI, metinKaydiCoz, metinVerilirMi, type MetinDurumu, type MetinKaydi } from "./metin-kaydi";
import { GERCEK_SAAT } from "./saat";
import { istanbulZamani, type CagriSonucu, type Sonuc } from "./tipler";
import { belgeCoz } from "./toplu/coz";

/** Bundan kısa «metin» belge metni değildir. */
const ASGARI_KARAKTER = 200;
const METIN_ISLEMLERI: ReadonlySet<string> = new Set(["getir", "metin", "kalem_getir"]);
/** Turun toplam süresi: uzayan tur cron sınırında kesilmesin. */
const TUR_AZAMI_MS = 8 * 60_000;
/** Kaynak yanıt verdi ve belgeyi okudu; metin bilerek verilmiyor ya da resimdir. */
const OKUNDU_AYRINTILARI: ReadonlySet<string> = new Set(["metin_katmani_yok", "hizmete_ozel", "damga_gorulemez", "kopya_yasagi"]);
/** Bu belge sınırlarımızdan büyük: kaynak hakkında hüküm çıkmaz. */
const BUYUK_AYRINTILARI: ReadonlySet<string> = new Set(["govde_cok_buyuk", "pdf_cok_buyuk", "pdf_metni_cok_buyuk"]);

type Oge = { tip?: string; kimlik?: string; tr_uri?: string | null; metin_durumu?: string; tarih?: string | null; mukerrer?: number | null };

const hizMi = (s: CagriSonucu): boolean => !s.tamam && (s.sebep === "hiz_siniri" || bekciReddi(s) !== null);

/** «Ölçülmedi» yalnız geçici hâllerdedir; kapının kalıcı reddi (`gecersiz_*`, `kopru_yok` …) düşmedir: yarın da aynı olur ve haber verilmelidir. */
function hukum(s: CagriSonucu): MetinDurumu {
  if (!s.tamam) {
    const ayrinti = s.ayrinti ?? "";
    if (hizMi(s) || s.sebep === "kaynak_aktif_degil" || s.sebep === "izin_bekliyor" || BUYUK_AYRINTILARI.has(ayrinti)) return "olculmedi";
    return resimdenMi(s) || OKUNDU_AYRINTILARI.has(ayrinti) ? "iyi" : "dustu";
  }
  const veri = Object(s.veri) as { metin?: unknown; uyarilar?: unknown; ogeler?: Oge[] };
  if (typeof veri.metin !== "string") return veri.ogeler?.[0]?.metin_durumu === "okunamadi" ? "dustu" : "olculmedi"; // metin yerine künye döndü
  if (Array.isArray(veri.uyarilar) && veri.uyarilar.includes(GOVDE_RESIM_UYARISI)) return "iyi";
  return veri.metin.trim().length >= ASGARI_KARAKTER ? "iyi" : "dustu";
}

/** Denemenin ömrü kadar yaşayan KV: araç yolu bir şey saklarsa denemeyle birlikte atılır. */
function geciciKV(): KVNamespace {
  const depo = new Map<string, string>();
  return {
    get: async (k: string) => depo.get(k) ?? null,
    getWithMetadata: async (k: string) => ({ value: depo.get(k) ?? null, metadata: null }),
    put: async (k: string, v: string) => void depo.set(k, v),
    delete: async (k: string) => void depo.delete(k),
  } as unknown as KVNamespace;
}

/** Araç yolunun istediği liste, kanaryanın az önce okuduğu mu? Resmî Gazete kalemi kendi gününün fihristinden açılır. */
function okunanListeMi(istek: { islem: string; govde: unknown }, oge: Oge, listeGovdesi: unknown): boolean {
  if (istek.islem === "ara") return JSON.stringify(istek.govde ?? {}) === JSON.stringify(listeGovdesi ?? {});
  const { gun, mukerrer } = Object(istek.govde) as { gun?: unknown; mukerrer?: unknown };
  return istek.islem === "fihrist" && gun === oge.tarih && (mukerrer ?? null) === (oge.mukerrer ?? null);
}

/** Kaynağın listesindeki ilk açılabilir belge. */
const ilkBelge = (veri: unknown): Oge | undefined =>
  ((Object(veri) as { ogeler?: Oge[] }).ogeler ?? []).find(
    (o) => o.metin_durumu !== "verilmiyor" && o.metin_durumu !== "okunamadi" && (o.tip === "rg" ? typeof o.tr_uri === "string" : typeof o.kimlik === "string"),
  );

async function ac(ctx: AracBaglami, kaynak: string, oge: Oge): Promise<void> {
  if (oge.tip === "rg") return void (await mevzuatGetirZarfi(ctx, { tr_uri: oge.tr_uri! }));
  if (oge.tip === "resmi_veri") return void (await resmiVeriZarfi(ctx, { kaynak, kimlik: oge.kimlik!, max_tokens: 200 }));
  if (oge.tip === "mevzuat") {
    const [, tur, tertip, no] = /^mevzuat_gov:(\d+)\.(\d+)\.(\d+)$/.exec(oge.kimlik!) ?? [];
    if (no === undefined) throw new Error("kimlik");
    const butce = yeniButce(ctx);
    try {
      await tekCagri(ctx, butce, kaynak, "metin", { tur: Number(tur), no, tertip: tertip! });
    } finally {
      butce.birak();
    }
    return;
  }
  const is = belgeCoz({ ad: kaynak, kimlik: oge.kimlik! } as never, ctx.manifestler);
  if (!is.tamam || is.arac !== "karar_getir") throw new Error("yol");
  await kararGetirZarfi(ctx, is.girdi);
}

/** Tek kaynağın denemesi; fırlatmaz. */
async function dene(temel: AracBaglami, kaynak: string, listeGovdesi: unknown, veri: unknown): Promise<MetinDurumu> {
  try {
    const oge = ilkBelge(veri);
    if (oge === undefined) return "olculmedi";
    let metinYaniti: CagriSonucu | undefined;
    let sonHata: CagriSonucu | undefined;
    /** Bir istek açık devreden döndü: gönderilmedi, bu kaynağın yanıtı değildir (aynı kovadaki başka kaynağın ya da tur içinde açılan devre). */
    let devreden = false;
    const ctx: AracBaglami = {
      ...temel,
      env: { ...temel.env, KUNYE_KV: geciciKV() },
      bekci: (kova) => {
        const ucu = bekciUcu(temel, kova);
        return {
          durum: () => ucu.durum(),
          cagir: async (istek) => {
            // Listeyi kanarya az önce okudu: ikinci kez istenmez.
            if (istek.kaynak === kaynak && okunanListeMi(istek, oge, listeGovdesi)) return { tamam: true, veri };
            const yanit = await ucu.cagir({ ...istek, devre_isareti: true }).catch((hata: unknown) => {
              sonHata = { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "bekci_rpc" };
              throw hata;
            });
            if (yanit?.tamam === false && yanit.ayrinti === DEVREDEN_DONDU) {
              devreden = true;
              return yanit;
            }
            if (yanit?.tamam === false) sonHata = yanit;
            if (istek.kaynak === kaynak && METIN_ISLEMLERI.has(istek.islem)) metinYaniti = yanit;
            return yanit;
          },
        };
      },
    };
    // Liste kurumunda belgenin adresi künyededir; numarayla aranan sitede ikinci arama gitmesin.
    await kunyeKaydet(ctx.env, [oge as unknown as Sonuc]);
    let firlatti = false;
    await ac(ctx, kaynak, oge).catch(() => void (firlatti = true));
    if (!firlatti && metinYaniti !== undefined) return hukum(metinYaniti);
    if (sonHata !== undefined) return hukum(sonHata) === "olculmedi" ? "olculmedi" : "dustu";
    // Listeden gelen belge açılamadı (istek hiç gitmedi ya da araç yanıtı kuramadı): ajan da açamaz.
    return devreden ? "olculmedi" : "dustu";
  } catch {
    return "dustu";
  }
}

/** Günün metin turu. `listeler`: kanaryanın başarılı yanıtları (kaynak → liste). Yalnız KV hatasında fırlatır; çağıran yakalar. */
export async function metinTuru(env: Env, dikis: KanaryaDikisi, listeler: ReadonlyMap<string, unknown>): Promise<void> {
  const kv = env.KUNYE_KV;
  if (kv === undefined) return;
  const saat = dikis.saat ?? GERCEK_SAAT;
  const bugun = istanbulZamani(saat.simdi()).slice(0, 10);
  const manifestler = (dikis.manifestler ?? paketliManifestler) as typeof paketliManifestler;
  // Kayıt okunamazsa fırlatır ve tur yapılmaz: üzerine yazmak düşenleri unuttururdu.
  const eski = metinKaydiCoz(await kv.get(METIN_ANAHTARI));
  const verilenler = Object.entries(manifestler.kaynaklar)
    .filter(([ad, m]) => m.durum === "aktif" && metinVerilirMi(ad, m))
    .map(([ad]) => ad)
    .sort();
  const yinelenen = verilenler.filter((ad) => eski[ad]?.durum === "dustu" && eski[ad].gun < bugun);
  const sirasi = (ad: string): string => eski[ad]?.denendi ?? "";
  const siradakiler = verilenler
    .filter((ad) => !yinelenen.includes(ad))
    .sort((a, b) => sirasi(a).localeCompare(sirasi(b)))
    .slice(0, Math.ceil(verilenler.length / 7));
  const secilen = [...siradakiler, ...yinelenen];
  const son = saat.simdi() + TUR_AZAMI_MS;

  const kaynaklar = manifestler.kaynaklar as Record<string, { kova: string; kanarya: { govde?: unknown } }>;
  const temel: AracBaglami & { sonAn: number } = {
    env,
    manifestler: { ...manifestler, kaynaklar: Object.fromEntries(Object.entries(manifestler.kaynaklar).map(([ad, m]) => [ad, { ...m, ham_saklama: false }])) } as typeof manifestler,
    arsiv: null,
    saat,
    sonAn: son,
    ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }),
  };
  // Aynı kovadakiler sırayla: birbirinin jetonunu beklemesin.
  const kovalar = new Map<string, string[]>();
  secilen.sort((a, b) => Number(eski[a]?.durum === "dustu") - Number(eski[b]?.durum === "dustu"));
  for (const ad of secilen) kovalar.set(kaynaklar[ad]!.kova, [...(kovalar.get(kaynaklar[ad]!.kova) ?? []), ad]);
  const sonuclar = new Map<string, MetinDurumu>();
  const yetismeyen = new Set<string>();
  await Promise.all(
    [...kovalar.values()].map(async (adlar) => {
      for (const ad of adlar) {
        if (saat.simdi() >= son) {
          yetismeyen.add(ad);
          sonuclar.set(ad, "olculmedi");
          continue;
        }
        const durum = await dene(temel, ad, kaynaklar[ad]!.kanarya.govde, listeler.get(ad));
        // Tur süresiyle kırpılan istek kaynağın hatası değildir.
        sonuclar.set(ad, durum === "dustu" && saat.simdi() > son ? "olculmedi" : durum);
      }
    }),
  );

  const yeni: MetinKaydi = {};
  for (const ad of verilenler) {
    const durum = sonuclar.get(ad);
    const onceki = eski[ad];
    if (durum === undefined || yetismeyen.has(ad)) {
      // Denenmedi: sırası kaybolmaz.
      if (onceki !== undefined) yeni[ad] = onceki;
      else if (durum !== undefined) yeni[ad] = { gun: bugun, durum };
    }
    // «Ölçülmedi» önceki hükmün üstüne yazılmaz: bakamamak düzelmek de bozulmak da değildir.
    // Hiç ölçülememişin günü ilk denemesidir: ne zamandır ölçülemediği oradan okunur.
    else if (durum === "olculmedi" && onceki !== undefined) yeni[ad] = { ...onceki, denendi: bugun };
    else yeni[ad] = { gun: bugun, durum, denendi: bugun };
  }
  await kv.put(METIN_ANAHTARI, JSON.stringify(yeni));
  const say = (d: MetinDurumu): number => [...sonuclar.values()].filter((x) => x === d).length;
  console.log(JSON.stringify({ olay: "metin_turu_bitti", zaman: istanbulZamani(saat.simdi()), denenen: sonuclar.size, iyi: say("iyi"), dustu: say("dustu"), olculmedi: say("olculmedi") }));
}
