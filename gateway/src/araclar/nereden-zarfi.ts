// `nereden` alanının uygulaması (Tur 21 G9): `karar_ara`, `karar_getir`, `mevzuat_ara`, `mevzuat_getir` ve onlara bağlanan `ictihat_*` aynı sarmalayıcıdan geçer.
//
// - Alan yazılmadıysa ya da `otomatik` ise araç olduğu gibi koşar, yanıtına dokunulmaz.
// - `arsiv`: araç bekçisi kapalı bağlamla koşar. Kaynağa giden her çağrı bekçiden geçtiği için hiçbir yan yol siteye istek gönderemez. Boş yanıt `sonuc_yok` değildir: arşivde bulunmamak yokluk kanıtı olmaz.
// - `canli`: araç arşivi kapalı bağlamla koşar. Hız hakkı yoksa arşive düşülmez, ne zaman deneneceği yazılır. Dayanak denetimi ve karar sayımı sürer (`ekArsiv`): yanıtın kendisi değil, ona düşülen bilgidir.
// - İkisinde de 12 saatlik yanıt önbelleği okunmaz: oradaki kopya ne arşivindir ne de canlıdır.
//
// Paket payı dardır (`scripts/paket-denetimi.mjs`): iki kip araçların içinde ayrı ayrı değil, bağlam değiştirilerek burada bir kez uygulanır.

import { arsivAl, durumAl, yeniButce, type FederasyonBaglami } from "../federasyon";
import { saklananSonTarih } from "../karsi-tez/aday";
import { tarihYaz } from "../karsi-tez/metinler";
import { canlidan, yanitOnbellegi } from "../kaynak-onbellek";
import { ARSIV_OKUNAMADI, ARSIVDEN_GELMEDI, YALNIZ_ARSIV_NOTU } from "../nereden";
import type { Sonuc } from "../tipler";
import { ajanIpucu, ARSIV_KAYNAGI, KAYNAKLAR_ARASI_TEKRAR_NOTU, Zarf } from "../zarf";

/** Canlı kolun sonucunu değil belgeyi anlatan notlar (metnin neden verilmediği, kişisel veri uyarısı): arşivsiz koşuda da yazılırlar, yine de silinmezler. */
const SABIT_NOT = /verilmiyor|^reklam: met/;

/** Arşiv bu süzgeçle hiç aramadı: boş yanıt aranıp bulunamadı diye okunmasın. */
const ARANAMADI = "arşiv bu süzgeçle aranamadı: esas/karar numarasını daireyle, tarihi iki ucuyla yazın";

type Arac<E> = (ctx: FederasyonBaglami, girdi: unknown, ek?: E) => Promise<Zarf>;

/**
 * Bekçisi kapalı koşunun (`z`) zarfından canlı kolun izi silinir: kaynağa hiç sorulmadı, «yanıt vermedi» denmez. Canlı kol koştuysa notları aynı isteğin arşivsiz koşusundan (`canliKolu`) bilinir; istek
 * gitmediği için bu koşu bedavadır. `karar_ara`da canlı plan hiç kurulmaz (`federasyonAra`): iki kolun ortak notları (aranmayan düzeyler, sorgudan çıkarılan söz) silinmesin.
 * Sonuçsuz yanıtta arşiv okunamadıysa sebebi durur; `http_404` yalnız canlı karşılığı olmayan `korpus:` kimliğinindir. `ekNotlar` öbürlerinden önce yazılır; verildiyse sayının nasıl toplandığını anlatan not atılır (sayı yazılmaz).
 */
export async function arsivZarfi(z: Zarf, canliKolu: () => Promise<Zarf>, ekNotlar?: readonly string[]): Promise<Zarf> {
  const kaynaklar_durumu = z.kaynaklar_durumu.filter((k) => k.kaynak === ARSIV_KAYNAGI);
  const canli = z.kaynaklar_durumu.length > kaynaklar_durumu.length ? (await canliKolu()).sorgu_yorumu.notlar : [KAYNAKLAR_ARASI_TEKRAR_NOTU];
  const bos = z.durum !== "sonuc_var" || !kaynaklar_durumu.some((k) => k.durum === "tamam"); // arşivin vermediği kayıt arşivin diye sunulmaz
  const liste = bos || z.belgeler.length === 0;
  const sebep = bos ? (kaynaklar_durumu[0]?.sebep ?? "indeks_yok") : null;
  const notlar = [
    YALNIZ_ARSIV_NOTU,
    ...(bos && sebep !== "http_404" ? [sebep === "indeks_yok" ? ARSIVDEN_GELMEDI : ARSIV_OKUNAMADI] : []),
    ...(z.uyari.includes("arsiv_kolu_atlandi/soguk_desteklenmiyor") ? [ARANAMADI] : []),
    ...(ekNotlar ?? []),
    ...z.sorgu_yorumu.notlar.filter((n) => (!canli.includes(n) || SABIT_NOT.test(n)) && !(ekNotlar && n.startsWith("toplam, "))).map((n) => n.replace(/, canlı kaynağa gidildi$|^canlı kaynaklardan alınamadı .*?: /, "")),
  ];
  const y: Zarf = {
    ...z,
    durum: bos ? "kaynak_erisilemedi" : z.durum,
    sebep,
    kaynak: ARSIV_KAYNAGI,
    kaynaklar_durumu,
    sorgu_yorumu: { ...z.sorgu_yorumu, notlar },
    ...(bos ? { sonuclar: [], belgeler: [] } : {}),
    toplam: liste ? null : 1, // listedeki sayı yalnız arşivin verdiğidir, kaynağın toplamı bilinmiyor
  };
  // Arşivin listesi tam değildir: ipucu, canlı kaynak alınamamış gibi verilir.
  return Zarf.parse({ ...y, agent_action_hint: ajanIpucu(liste ? { ...y, durum: "kaynak_erisilemedi" } : y) });
}

const BAKILMADI = 'arşive bakılmadı (nereden: "canli")';
const damgala = <S extends Sonuc | null>(s: S): S => (s?.tip === "karar" || s?.tip === "mevzuat" ? { ...s, kaynak_kolu: "canli" } : s);

/** Aracı girdisindeki `nereden`e göre koşturur. Girdiyi araç doğrular: geçersiz değer burada `otomatik` gibi geçer ve orada reddedilir. `karar`: Yargıtay ve Danıştay arşivinin son günü de yazılır, istenen kimlik başka kurumunsa yazılmaz (gece işinin KV kaydından; D1'e sorulmaz). */
export function neredenli<E>(arac: Arac<E>, karar?: true): Arac<E> {
  return async (ctx, girdi, ek) => {
    const { nereden, kimlik, tr_uri } = (girdi ?? {}) as Record<string, unknown>;
    const arsivde = nereden === "arsiv";
    if (!arsivde && nereden !== "canli") return arac(ctx, girdi, ek);
    const ab = arsivAl(ctx);
    const taze = { ...ctx, yanitOnbellegi: canlidan(yanitOnbellegi()) };
    if (arsivde) {
      const gunu = async (m: "yargitay" | "danistay"): Promise<string> => {
        const son = ab && (await saklananSonTarih(ab, m, ab.saat().getTime()));
        return `${m} ${son ? tarihYaz(son.sinir) : "okunamadı"}`;
      };
      const kapali: FederasyonBaglami = {
        ...taze,
        bekci: () => ({ cagir: async () => ({ tamam: false, sebep: "kaynak_aktif_degil" }), durum: () => Promise.reject(new Error()) }),
      };
      const ekNotlar = karar && /^$|yargitay|danistay|bedesten|korpus/.test(String(kimlik ?? tr_uri ?? "")) ? [`arşivin son günü: ${await gunu("yargitay")}, ${await gunu("danistay")}`] : [];
      return arsivZarfi(await arac(kapali, girdi, ek), () => arac({ ...kapali, arsiv: null }, girdi, ek), ekNotlar);
    }
    const z = await arac({ ...taze, arsiv: null, ekArsiv: ab }, girdi, ek);
    const notlar = [BAKILMADI, ...z.sorgu_yorumu.notlar.map((n) => n.replace("arşiv bu ortamda kapalı", BAKILMADI))];
    const butce = yeniButce(ctx);
    for (const { kaynak, sebep } of z.kaynaklar_durumu) {
      // Bekçinin kendi reddinin süresi zarfta zaten yazar (`bekciReddiNotu`); kaynağın sınırında devrenin kapanacağı saat yazılır.
      const saat = sebep === "hiz_siniri" && (await durumAl(ctx, butce, ctx.manifestler.kaynaklar[kaynak]!.kova))?.acik_kadar?.slice(11, 16);
      if (saat) notlar.push(`${kaynak}: hız sınırı dolu, saat ${saat} geçince yeniden deneyin`);
    }
    butce.birak();
    return { ...z, sonuclar: z.sonuclar.map(damgala), belgeler: z.belgeler.map((b) => ({ ...b, kunye: damgala(b.kunye) })), sorgu_yorumu: { ...z.sorgu_yorumu, notlar } };
  };
}
