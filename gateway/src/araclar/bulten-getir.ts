// Reklam Kurulu ve SPK bülteninin görünümü (Tur 13, Görev 8). Bülten tek karar değildir, onlarca kararı taşır: iskelet yerine içindekiler, özüt yerine eşleşen kararların tam metni verilir.
// `kurum_karari_getir`, `karar_getir` ve `toplu_sorgu` bülteni buradan açar. `derinlik.ts`in iskeleti bülten için değildir: bölüm başlıklarını tanımaz, kararların içindeki `KARAR:` satırlarını başlık sanır;
// atıfları ve dayanağı da tek bir kararın olurdu, burada verilmez.
//
// Görünüm ayrı bir belge gibi sayfalanır (kendi özeti vardır): içindekilerin imleci bütün metne uygulanmaz.

import type { Derinlik } from "../derinlik";
import { kurumBelgesiGetir, type FederasyonBaglami } from "../federasyon";
import { govdeEksikMi } from "../govde-resim";
import { bultenBolumleri, bultenMetni, type BultenBolumu } from "../kaynak/bulten";
import { NUMARA_DOGRULANMADI } from "../kaynak/reklam-bulteni";
import { kurumKimligiCoz, listeAyari, type KurumKimligi } from "../kurumlar";
import { sha256Hex } from "../ozet";
import type { Belge } from "../tipler";
import { metniSigdir } from "../yanit-boyu";
import { ajanIpucu, Zarf } from "../zarf";
import { bolumSuz, tekHarfNotu } from "./konu-terimleri";
import { belgeGorunumu, benzersiz, derinlikSec, MAX_TOKEN_AZAMI, type BelgeCiktisi, type DerinlikIstegi } from "./ortak";

/** Sabittir, sonuca göre değişmez: aranan ad gizlenmiş bir tarafınsa bunu sezdiren not adı doğrulamış olurdu. Toplu yanıtta satırlarda değil, çağrının notlarında bir kez yazar (`toplu/yanit.ts`). */
export const GIZLILIK_NOTU =
  "reklam: kararların yalnız gerekçesi verilir; taraf, reklam metni ve tespitler verilmez. Gerekçede […] gizlenen söz (ad, şirket, marka, adres), [alıntı] reklamdan alıntıdır; bunlar aranamaz: şirket, marka ya da reklam sözüyle aramanın boş dönmesi karar olmadığını göstermez. Olağan bir sözcükle aynı yazılan kişinin adı kalmış olabilir";

/** Metin manifestte kapalıyken (`sources/reklam.yaml` `metin: yok`) `GIZLILIK_NOTU`nun yerine yazar: yanıtta metin yoktur, içinde ad da kalamaz. */
export const METIN_KAPALI_NOTU =
  "reklam: kararların metni şimdilik verilmiyor: kişi adlarını gizleyen adım canlı denemede bazı adları açıkta bıraktı; karar metni için resmî bağlantıdaki bülteni açın";

/** SPK bülteninin metni açıkken (`sources/spk.yaml`); kapalıyken SPK yanıtına not yazılmaz. */
export const SPK_GIZLILIK_NOTU =
  "spk: bülten metninde […] gizlenen sözdür (kişi, şirket, site ve hesap adı); kişi listelerinin, Yaptırımlar bölümündeki ve yaptırım sözü geçen kararlardaki tabloların satırları verilmez, yerine türü, tutarlar, süreler ve anılan maddeler yazar, kime ait oldukları yazmaz; cümle içinde yazan ceza, adı gizlenerek verilir. Gizlenen adlarla arama yapılamaz, bunlarla arama boş döner, bu karar olmadığını göstermez; ad ve verilmeyen tablo için resmî bağlantıdaki bülteni açın. Olağan bir sözcükle aynı yazılan kişinin adı kalmış olabilir";

/**
 * Reklam Kurulu yanıtlarının ve metni açıksa SPK yanıtlarının sabit notu, hata yanıtında da. Metin açıksa uyarı adı da yazar: toplu yanıt kısalırken de düşmez; bilgidir, ipucunu değiştirmez (`zarf.ts`).
 */
export function gizlilikUyarisi(kurum: string, zarf: Zarf, manifestler: FederasyonBaglami["manifestler"]): Zarf {
  const { sorgu_yorumu: yorum } = zarf;
  const kapali = listeAyari(kurum, manifestler)?.metin === "yok";
  if (kurum !== "reklam" && (kurum !== "spk" || kapali)) return zarf;
  return {
    ...zarf,
    uyari: kapali ? zarf.uyari : benzersiz([...zarf.uyari, "ucuncu_kisi_adi_kalabilir"]),
    sorgu_yorumu: { ...yorum, notlar: benzersiz([...yorum.notlar, kapali ? METIN_KAPALI_NOTU : kurum === "spk" ? SPK_GIZLILIK_NOTU : GIZLILIK_NOTU]) },
  };
}

/** Kimlik ya da adres bir bülteni mi gösteriyor? Biçimi tanınmayanda da `null`: girdi hatasını çağıranın kendi yolu yazar. */
export function bultenHedefi(girdi: string): KurumKimligi | null {
  const kurum = /^(?:tr:\/\/kurul\/)?(reklam|spk)[:/]/.exec(girdi.trim())?.[1] as "reklam" | "spk" | undefined;
  return kurum === undefined ? null : kurumKimligiCoz(kurum, girdi);
}

/** Bir sayfası resim olabilen Reklam Kurulu bülteninde yalnız dosya numaraları durur (`kaynak/reklam-bulteni.ts` RESİM SAYFA): orada arama yapılmaz, bulunmayan söze «eşleşme yok» denmez. */
export const metniVerilmediMi = (kurum: string, belge: Pick<Belge, "uyarilar">): boolean => kurum === "reklam" && govdeEksikMi(belge);
const VERILMEDI_NOTU = "reklam: okunamayan sayfadaki bir ad açığa çıkmasın diye kararların yalnız dosya numarası verildi, metinlerinde arama yapılmadı";

const ICINDEKILER_NOTU = 'ipucu: yalnız içindekiler döndü; bir kararın gerekçesi için sorgu alanına dosya numarasını ya da gerekçede geçen bir konuyu yazın, bütün metin için depth="full"';
const SPK_ICINDEKILER_NOTU = 'ipucu: yalnız içindekiler döndü; bir kararın metni için sorgu alanına konusunu yazın (örn. "idari para cezası"), bütün metin için depth="full"';

/** Bültenin istenen derinlikteki metni. `icindekiler`: her satır bir karardır. */
type Gorunum = { metin: string; icindekiler: boolean; uyarilar: string[]; notlar: string[] };

/** Bültenin numarası doğrulanmadıysa notu; söz bültenin kendi uyarı bölümündendir. */
export const numaraNotlari = (bolumler: readonly BultenBolumu[]): string[] => bolumler.filter((b) => b.baslik === NUMARA_DOGRULANMADI).map((b) => `${b.baslik}: ${b.govde}`);

function gorunumSec(kurum: string, metin: string, depth: Derinlik, sorgu: string, verilmedi: boolean): Gorunum {
  const bolumler = bultenBolumleri(metin);
  const uyari = bolumler.filter((b) => b.baslik === NUMARA_DOGRULANMADI);
  const kararlar = bolumler.filter((b) => b.baslik !== NUMARA_DOGRULANMADI);
  const notlar = numaraNotlari(bolumler);
  const icindekiler = kararlar.map((b, i) => `${i + 1}. ${b.baslik}`).join("\n\n"); // paragraf arası: kesim satır sonuna denk gelir (`derinlik.ts`)
  if (verilmedi) return { metin: depth === "full" ? metin : icindekiler, icindekiler: depth !== "full", uyarilar: [], notlar: [...notlar, VERILMEDI_NOTU] };
  if (depth === "full" || kararlar.length === 0) return { metin, icindekiler: false, uyarilar: [], notlar };
  const eslesen = depth === "extract" ? bolumSuz(kararlar, sorgu) : [];
  const harfNotu = depth === "extract" ? tekHarfNotu(sorgu) : null;
  if (harfNotu !== null) notlar.push(harfNotu);
  if (eslesen.length > 0) return { metin: bultenMetni([...uyari, ...eslesen]), icindekiler: false, uyarilar: [], notlar: [...notlar, `bültendeki ${kararlar.length} karardan eşleşen: ${eslesen.length}`] };
  return {
    metin: icindekiler,
    icindekiler: true,
    uyarilar: depth === "extract" ? [sorgu.trim() === "" ? "extract_sorgusuz" : "extract_eslesme_yok"] : [],
    notlar: [...notlar, kurum === "spk" ? SPK_ICINDEKILER_NOTU : ICINDEKILER_NOTU],
  };
}

/** İçindekiler satır ortasında kesildiyse son tam satıra kadar yeniden alınır; tek satır bile sığmıyorsa kesildiği yerde kalır. */
function satirSonunda(belge: Belge, istek: DerinlikIstegi): BelgeCiktisi {
  const cikti = belgeGorunumu(belge, "ana", istek);
  const { metin, devam_imleci } = cikti.gorunum;
  const son = metin.lastIndexOf("\n\n") + 2;
  if (devam_imleci == null || son < 2 || son === metin.length) return cikti;
  return belgeGorunumu(belge, "ana", { ...istek, max_tokens: Math.ceil(son / 3.5) });
}

/** `g`: aracın girdisi, zarfta olduğu gibi durur; `depth` yazılmamışsa `derinlikSec` seçer (sorgu yoksa içindekiler). */
export async function bultenGetirZarfi(ctx: FederasyonBaglami, hedef: KurumKimligi, g: Record<string, unknown> & Omit<DerinlikIstegi, "depth" | "atiflar"> & { depth?: Derinlik | undefined }): Promise<Zarf> {
  const depth = derinlikSec(g);
  const { zarf, belge } = await kurumBelgesiGetir(ctx, hedef, { ...g, depth });
  if (zarf.durum !== "sonuc_var" || belge === undefined) return gizlilikUyarisi(hedef.kurum, zarf, ctx.manifestler);

  const secilen = gorunumSec(hedef.kurum, belge.metin, depth, g.sorgu ?? "", metniVerilmediMi(hedef.kurum, belge));
  const gosterilen = secilen.metin === belge.metin ? belge : { ...belge, metin: secilen.metin, ham_sha256: await sha256Hex(secilen.metin) };
  // Sınır yazılmadıysa en büyüğü uygulanır: bütün bülten 300 bin karakteri bulur, tek yanıta sığmaz.
  const istek: DerinlikIstegi = { depth: "full", max_tokens: g.max_tokens ?? MAX_TOKEN_AZAMI, devam_imleci: g.devam_imleci, json_azami: ctx.gorunumAzami };
  const cikti = secilen.icindekiler ? satirSonunda(gosterilen, istek) : belgeGorunumu(gosterilen, "ana", istek);
  const { gorunum, uyarilar } = cikti;
  const uyari = benzersiz([...zarf.uyari, ...secilen.uyarilar, ...uyarilar]);
  const notlar = benzersiz([...zarf.sorgu_yorumu.notlar, ...secilen.notlar]);
  const sonuc = Zarf.parse({
    ...zarf,
    uyari,
    sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar },
    belgeler: [gorunum],
    agent_action_hint: ajanIpucu({ durum: zarf.durum, uyari, kaynaklar_durumu: zarf.kaynaklar_durumu, kapsam_notu: zarf.kapsam_notu }),
  });
  return metniSigdir(gizlilikUyarisi(hedef.kurum, sonuc, ctx.manifestler), [cikti], ctx.gorunumAzami, { sorgu: depth !== "extract" });
}
