// `karsi_tez_tara`nın aday kararları (tasarım 2026-12-23 §5.1; plan Görev 7): arama isteği, sıcak arşiv araması, canlı künyelerin soğuk dizinde toplu eşlenmesi, maddeyi anan kararların listesi, metinlerin okunması.
//
// - SOĞUKTA METİN ARAMASI YOKTUR. Soğuk karar ancak künyesiyle bulunur: canlı kolun (`canli.ts`) verdiği künyeler `sogukEsle` ile aranır; yalnız madde sorulduysa künyeler sayımın listesinden de gelir (`listeAdaylari`).
//   Metin R2'den okunur; ikisi de canlı istek harcamaz.
// - ARŞİVE HİÇBİR ŞEY YAZILMAZ: soğuktan okunan karar sıcağa alınmaz (D1 yazma kotası; Global Constraints). Bu yüzden `arsivdenKararGetir` kullanılmaz: sıcakta bulamadığını soğukta arar ve kararı sıcağa aldırır.
//   Saklanan tek şey soğuk arşivin sınır günüdür, KV'de (`sogukSonTarih`).
// - Günlüğe konu, künye ve metin yazılmaz; yalnız sayılar.

import { z } from "zod";

import type { KarsiTezGirdisi } from "../araclar/karsi-tez";
import { maddeNoCoz, maddeNoYaz } from "../araclar/madde-ayikla";
import { dislananlarsiz } from "../arama-ifadesi";
import type { ArsivBaglami } from "../arsiv/baglam";
import { arsivKararAra, butceyle, KARAR_KOLU_SONUC_AZAMI, korpusKimligiCoz } from "../arsiv/karar-kolu";
import { OKUMA_KOTASI_UYARISI, okumaKotasiyla, OkumaKotasiDolu } from "../arsiv/okuma-kotasi";
import { maddeKararlari, sayilmayanCumlesi, sayimBilgisi, sayimHatasi, sogukKunyeleriGetir, type ListeKarari, type SayimSuzgeci } from "../arsiv/sayim/oku";
import { usulMu } from "../arsiv/sayim/usul-maddeleri";
import { arsivMetni, belgeKimligi, gunluk, sicakBelgeGetir } from "../arsiv/sicak-depo";
import { esasNormal, korpusKunyesi, numaraNormal, sogukKarariGetir } from "../arsiv/soguk";
import { D1_OKUMA_TAHMINI_SOGUK_KUCUK, type SogukKunye } from "../arsiv/tipler";
import { arsivEtiketleri, daireCoz, daireNormal } from "../daire-normal";
import { arkaPlanda, BOYUT_AZAMI, sabitHataGunlugu } from "../federasyon";
import { gorunmezsiz } from "../gorunmez";
import { KANUN_ADLARI } from "../kanun-adlari";
import { YANIT_OKUMA_MS } from "../kaynak-onbellek";
import { istanbulZamani, SONUC_TURLERI, Tarih, type Kunye, type SonucTuru } from "../tipler";
import { arsivleBirlestir } from "../zarf";
import { konuTerimleri, maddeYazimi, type Madde } from "./suzgec";
import type { KararAdayi } from "./tipler";

// --- arama isteği ----------------------------------------------------------------------------------------------

/** Tek mahkemeyle sınırlanan aramanın mahkemeleri ve künyedeki adları. */
export const MAHKEMELER = { yargitay: "Yargıtay", danistay: "Danıştay" } as const;
type Mahkeme = keyof typeof MAHKEMELER;

/**
 * İki kolun ortak arama isteği. `ifadeler`: canlıda yalnız ilki aranır (Karar 5). `sicakIfadeler`: aynı aramaların sıcak arşivdeki yazımı; yoksa orada da `ifadeler` aranır. `mahkeme`: bütün aramaları tek
 * mahkemeyle sınırlar; `daire` alanına mahkeme adı yazıldıysa doludur (`Danıştay`).
 */
export type AramaIstegi = { ifadeler: readonly string[]; sicakIfadeler?: readonly string[]; daire?: string; tarih_bas?: string; tarih_bit?: string; mahkeme?: "yargitay" | "danistay" };

/**
 * Maddenin iki koldaki arama ifadesi (Karar 5). Önekli ve harfli numara tek ifadedir (tırnaklı): ayrı sözcük olsa «geçici» ile «6» metnin başka yerlerinde de tutardı.
 *
 * - Canlı: bütün sözcükler zorunlu olduğundan tek yazım gider, sık olanı («geçici 6. maddesi»; «geçici madde 6» seyrektir). Tırnak harfi ayırmaz: Bedesten tek harfi dizinlemez, `53/Ç` 53. maddenin her harfini
 *   getirir (`canliAra` `madde_harfi_ayrilamaz` der).
 * - Sıcak: arşivin dizini «352. maddesi»ni tek belirtece çevirir (`madde_352`; `arsiv/normal.ts`) ve sözcükleri VEYA ile arar: iki yazım aynı ifadede verilir, ek sorgu olmaz.
 */
function maddeIfadeleri({ kanun_no, madde }: { kanun_no: string; madde: string }): { canli: string; sicak: string } {
  const kanun = kanun_no.replace(/^0+(?=[0-9])/, "");
  const ad = `"${KANUN_ADLARI.find((k) => k.no === kanun)?.ad ?? `${kanun} sayılı`}"`;
  const no = maddeNoCoz(madde);
  if (no === null) return { canli: `${ad} ${madde}`, sicak: `${ad} ${madde}` };
  const yazim = maddeNoYaz(no);
  const canli = `${ad} ${no.onek === "" && no.harf === "" ? yazim : `"${yazim}"`}`;
  return { canli, sicak: `${canli} "${`${no.onek} madde ${maddeNoYaz({ ...no, onek: "" })}`.trim()}"` };
}

/**
 * Araç girdisinden arama isteği. Konu varsa yalnız konu, yoksa her madde kanunun adı ve numarasıyla aranır.
 * @throws GirdiHatasi konuda aranacak sözcük yoksa ya da dışlaması okunamıyorsa: iki kol da başlamadan, `konu` alanının adıyla.
 */
export function aramaIstegi(g: KarsiTezGirdisi): AramaIstegi {
  const konu = g.konu?.trim();
  if (konu !== undefined) konuTerimleri(konu); // yalnız denetim: süzgecin reddedeceği konu istek harcamasın
  const maddeler = (g.maddeler ?? []).map(maddeIfadeleri);
  const daireAdi = g.daire === undefined ? "" : daireNormal(g.daire);
  const mahkeme = (["yargitay", "danistay"] as const).find((m) => m === daireAdi);
  return {
    ...(konu !== undefined ? { ifadeler: [konu] } : { ifadeler: maddeler.map((m) => m.canli), sicakIfadeler: maddeler.map((m) => m.sicak) }),
    ...(g.daire === undefined ? {} : mahkeme === undefined ? { daire: daireCoz(g.daire)?.ad ?? g.daire } : { mahkeme }),
    ...(g.yil_bas === undefined ? {} : { tarih_bas: `${g.yil_bas}-01-01` }),
    ...(g.yil_bit === undefined ? {} : { tarih_bit: `${g.yil_bit}-12-31` }),
  };
}

// --- sıcak arşiv -----------------------------------------------------------------------------------------------

/** Konulu aramada sıcaktan istenen aday: kararların bir bölümü konusunun yeri yüzünden gösterilmez, yerleri dolsun. Sorgular aynıdır, yalnız sonuçları daha uzun okunur. */
export const SICAK_ADAY_AZAMI = 40;

/**
 * `basarisiz` dolu ve `kunyeler` boş değilse ifadelerin bir bölümü aranamadı (kısmi). `uyarilar` zarfın `uyari`, `notlar` `sorgu_yorumu.notlar` alanına taşınacak sözlerdir.
 *
 * `yalnizAnlam`: `kunyeler`den yalnız anlam yakınlığıyla gelenlerin kimlikleri; aranan sözcüklerle bulunmadılar, konusu ilgisiz olabilir (`arsiv/karar-kolu.ts`). Aday sayılıp sayılmayacaklarına çağıran karar verir.
 */
export type SicakSonucu = { kunyeler: Kunye[]; basarisiz: string | null; uyarilar: string[]; notlar: string[]; yalnizAnlam: string[] };

/**
 * Sıcak arşivde her ifadeyi kelime ve anlam aramasıyla arar (yüksek yargı ve AYM; `mahkeme` verildiyse yalnız o mahkeme). Asla fırlatmaz. İfadelerin sonuçları sırayla karıştırılır: 40 metinlik sınır yalnız ilk maddenin kararlarıyla dolmasın. Okuma
 * kotası dolduğu için arama yapılamadıysa (`basarisiz: "okuma_kotasi"`) ya da daire adı tanınmadıysa (`"daire_belirsiz"`, canlı kolla aynı ad) boş sonuç «bulunamadı» değildir.
 *
 * `butceMs` `KARAR_ARA_BUTCESI_MS`ten (7 sn) kısaysa takılan tek alt sorgu (örn. gömme) bitmiş olanları da düşürür: alt sorguların ortak süresi 5 sn'dir ve kısaltılamaz.
 */
export async function sicakAdaylar(ab: ArsivBaglami, g: AramaIstegi, butceMs: number): Promise<SicakSonucu> {
  const ifadeler = g.sicakIfadeler ?? g.ifadeler;
  const azami = g.sicakIfadeler === undefined ? SICAK_ADAY_AZAMI : KARAR_KOLU_SONUC_AZAMI;
  const kollar = await Promise.all(
    ifadeler.map((ifade) =>
      arsivKararAra(ab, { metin: dislananlarsiz(ifade), mahkeme_duzeyi: g.mahkeme === undefined ? ["yuksek_yargi", "anayasa"] : ["yuksek_yargi"], daire: g.daire, tarih_bas: g.tarih_bas, tarih_bit: g.tarih_bit, isabetAzami: azami }, butceMs),
    ),
  );
  const sirali = Array.from({ length: azami }, (_, i) => kollar.flatMap((k) => k.ogeler[i] ?? [])).flat();
  const kunyeler = arsivleBirlestir([], sirali).sonuclar.filter((s): s is Kunye => s.tip === "karar" && (g.mahkeme === undefined || s.mahkeme === MAHKEMELER[g.mahkeme]));
  const uyarilar = new Set(kollar.flatMap((k) => k.uyarilar));
  if (kunyeler.length > 0 && ifadeler.some((i) => dislananlarsiz(i) !== i)) uyarilar.add("filtre_yok_sayildi"); // arşiv araması dışlamayı (`-`) bilmez
  const bosunNedeni = uyarilar.has(OKUMA_KOTASI_UYARISI) ? "okuma_kotasi" : g.daire !== undefined && daireCoz(g.daire) === null ? "daire_belirsiz" : null;
  // Bir ifadenin yalnız anlamca bulduğunu öbürü sözcükle bulmuş olabilir: karar o zaman işaretlenmez.
  const sozcukle = new Set(kollar.flatMap((k) => k.ogeler.flatMap((o) => (o.tip !== "karar" || k.yalnizAnlam?.ogeler.some((y) => y === o) === true ? [] : [o.kimlik]))));
  return {
    kunyeler,
    basarisiz: kollar.find((k) => k.basarisiz !== null)?.basarisiz ?? (kunyeler.length === 0 ? bosunNedeni : null),
    uyarilar: [...uyarilar],
    notlar: [...new Set(kollar.flatMap((k) => k.notlar))],
    yalnizAnlam: kunyeler.filter((k) => ![k.kimlik, ...k.es_kimlikler].some((kimlik) => sozcukle.has(kimlik))).map((k) => k.kimlik),
  };
}

// --- soğuk dizinde toplu eşleme ----------------------------------------------------------------------------------

const KAYNAKLAR: Readonly<Record<string, "yargitay" | "danistay">> = { Yargıtay: "yargitay", Danıştay: "danistay" };
/** Anahtar başına okunan satır payı: `json_each` satırı, dizin girdisi ve künye (aynı esasta birkaç karar olabilir). Gerçek okuma sorgudan sonra uzlaştırılır. */
const ESLEME_OKUMA_PAYI = 5;
const rakamli = (numara: string): boolean => /[0-9]/.test(numara);

export type SogukEslesme = {
  /** `Kunye.kimlik` → soğuk arşivdeki kaydı. */
  eslesen: Map<string, SogukKunye>;
  /** Arşivde olup olmadığı söylenemeyen künyelerin kimlikleri, girdi sırasıyla. İki listede de olmayan künyenin kararı yüklü arşivde yoktur. */
  belirsiz: string[];
};

/**
 * Künyelerin soğuk dizindeki toplu sorgusu (aranabilecek künye yoksa `null`) ve dairesi ya da numarası eksik olduğu için aranamayanların girdideki sıraları. Dizin ZORLANIR (`INDEXED BY`) ve `CROSS JOIN`
 * sırayı sabitler: 8,9 milyon satır hiçbir planda taranmaz. Danıştay dairesi arşivdeki iki etiketiyle de aranır (`arsivEtiketleri`).
 * @internal Testler `EXPLAIN QUERY PLAN` için aynı SQL'i kullanır.
 */
export function sogukEslemeSorgusu(kunyeler: readonly Kunye[]): { sorgu: { sql: string; bag: string; okumaTahmini: number } | null; aranamayan: Set<number> } {
  const aranamayan = new Set<number>();
  const anahtarlar = kunyeler.flatMap((k, i) => {
    const kaynak = KAYNAKLAR[k.mahkeme];
    const esas = esasNormal(k.esas_no.trim(), k.daire ?? "");
    const karar = numaraNormal((k.karar_no ?? "").trim());
    if (kaynak === undefined) return []; // soğuk eşleme yalnız iki mahkemenindir
    const daireler = arsivEtiketleri(k.daire ?? "")
      .map(daireNormal)
      .filter((d) => d !== "");
    if (daireler.length === 0 || !rakamli(esas) || karar === "") {
      aranamayan.add(i);
      return [];
    }
    return daireler.map((d) => [i, d, esas, karar, kaynak]);
  });
  if (anahtarlar.length === 0) return { sorgu: null, aranamayan };
  const sorgu = {
    sql: `SELECT json_extract(j.value, '$[0]') AS sira, kunye.corpus_id, kunye.source, kunye.daire, kunye.esas_no, kunye.karar_no, kunye.karar_tarihi, kunye.metin_uzunlugu, kunye.maskeli_sayisi, kunye.paket, kunye.ofset, kunye.uzunluk, kunye.raw_sha256
FROM json_each(?1) AS j CROSS JOIN kunye INDEXED BY kunye_daire_esas
WHERE kunye.daire_normal = json_extract(j.value, '$[1]') AND kunye.esas_no = json_extract(j.value, '$[2]') AND kunye.karar_no = json_extract(j.value, '$[3]') AND kunye.source = json_extract(j.value, '$[4]')`,
    bag: JSON.stringify(anahtarlar),
    okumaTahmini: Math.max(D1_OKUMA_TAHMINI_SOGUK_KUCUK, anahtarlar.length * ESLEME_OKUMA_PAYI),
  };
  return { sorgu, aranamayan };
}

/** Takvimde olan tarih; yoksa `null` (korpusun tarihleri denetlenmemiş ham veridir). */
const gecerliTarih = (t: string | null): string | null => (Tarih.safeParse(t).success ? t : null);

/**
 * Aynı daire ve numarayı taşıyan kayıtlardan künyenin kararı; `"yok"`: hiçbiri değil, `"belirsiz"`: hangisi olduğu söylenemez. Yanlış kararın metnini göstermek, metinsiz bırakmaktan kötüdür:
 *
 * - İki tarih de biliniyor ve ayrıysa kayıt o karar sayılmaz.
 * - Karar numarası yerine «-» yazılmışsa (Danıştay'ın ara kararları; bir esasta birkaç tane olabilir) numara ayırt etmez, yerini tarih tutar (`zarf.ts` `kararNoAnahtari`): iki tarih de bilinmeli ve eşit olmalıdır.
 * - Birden çok kayıt kalırsa künyedeki daire etiketi ayırır; o da yetmezse metinleri aynı olmalıdır.
 */
function tekKayit(kayitlar: readonly SogukKunye[], k: Kunye): SogukKunye | "belirsiz" | "yok" {
  const tarih = gecerliTarih(k.karar_tarihi);
  const ayniGun = tarih === null ? [] : kayitlar.filter((s) => gecerliTarih(s.karar_tarihi) === tarih);
  const gunuBilinmeyen = kayitlar.filter((s) => tarih === null || gecerliTarih(s.karar_tarihi) === null);
  const numarasiz = !rakamli(k.karar_no ?? "");
  if (numarasiz && ayniGun.length === 0) return gunuBilinmeyen.length > 0 ? "belirsiz" : "yok";
  const uyan = ayniGun.length > 0 ? ayniGun : gunuBilinmeyen;
  const etiketli = numarasiz ? [] : uyan.filter((s) => daireNormal(s.daire) === daireNormal(k.daire ?? ""));
  const [ilk, ...oburleri] = etiketli.length > 0 ? etiketli : uyan;
  return ilk !== undefined && oburleri.every((s) => s.raw_sha256 === ilk.raw_sha256) ? ilk : "belirsiz";
}

/**
 * Canlı künyelerin soğuk arşivdeki kayıtları: daire, esas ve karar numarasının ÜÇÜ de aynıysa ve tarihi çelişmiyorsa (`tekKayit`). Kaç künye olursa olsun tek SQL ve tek kota çağrısıdır.
 * @throws OkumaKotasiDolu okuma kotası doluysa; D1 hataları da yayılır. «Bakılamadı» boş sonuç gibi dönmez: eşleşmemek kararın arşivde olmadığı anlamına gelir, bakamamak gelmez.
 */
export async function sogukEsle(ab: ArsivBaglami, kunyeler: readonly Kunye[]): Promise<SogukEslesme> {
  const { sorgu, aranamayan } = sogukEslemeSorgusu(kunyeler);
  const bulunan = new Map<number, SogukKunye[]>();
  if (sorgu !== null) {
    const { results } = await okumaKotasiyla(ab, sorgu.okumaTahmini, () => ab.env.ARSIV_SOGUK.prepare(sorgu.sql).bind(sorgu.bag).all<SogukKunye & { sira: number }>());
    for (const { sira, ...kayit } of results) bulunan.set(sira, [...(bulunan.get(sira) ?? []), kayit]);
  }
  const eslesen: SogukEslesme["eslesen"] = new Map();
  const belirsiz: string[] = [];
  kunyeler.forEach((k, i) => {
    const kayitlar = bulunan.get(i);
    const kayit = aranamayan.has(i) ? "belirsiz" : kayitlar === undefined ? "yok" : tekKayit(kayitlar, k);
    if (kayit === "belirsiz") belirsiz.push(k.kimlik);
    else if (kayit !== "yok") eslesen.set(k.kimlik, kayit);
  });
  return { eslesen, belirsiz };
}

// --- soğuk arşivin sınır günü ------------------------------------------------------------------------------------

/**
 * Bir mahkemenin arşivinin sonu. `sinir`: o gün ve sonrasında en az `BOYUT_AZAMI` karar bulunan en geç gün; ondan yeni kararlar seyrektir. `enYeni`: en yeni kararın günü. `sonrasi`: sınırdan yeni kararların sayısı.
 *
 * İkisi ayrıdır: Danıştay arşivinde 2026'nın ilk üç ayında 30 karar vardır (ölçüm 2026-12-25). Canlı arama en yeni `BOYUT_AZAMI` künyeyi verir; o kuyruğun sonunda bitseydi künyelerin hepsi arşivde bulunmayan
 * kararların olurdu.
 */
export type ArsivSonu = { sinir: string; enYeni: string; sonrasi: number };

const SON_TARIH_OMRU_MS = 3_600_000;
/** Korpusun tarihleri denetlenmemiş ham veridir: takvimde olmayanlar atlanır, onların yerine bu kadar kayda daha bakılır. */
const BOZUK_TARIH_PAYI = 50;
const SON_TARIH_ADAYI = BOYUT_AZAMI + BOZUK_TARIH_PAYI;
const SON_TARIH_SQL = `SELECT karar_tarihi FROM kunye INDEXED BY kunye_tarih WHERE source = ?1 AND karar_tarihi <= ?2 ORDER BY karar_tarihi DESC LIMIT ${SON_TARIH_ADAYI}`;
const sonTarihler = new Map<string, { son: ArsivSonu; an: number }>();

/**
 * Sınır günü `KUNYE_KV`de de durur: `s1:<mahkeme>` → `ArsivSonu`, metaveri `{ y: <okunduğu an, unix saniye> }` (öbür ad alanları `kunye-onbellek.ts` ile `kaynak-onbellek.ts`te). Soğuk D1'in ilk yanıtı 5 sn'yi
 * aşabiliyor (canlı deneme, 25 Aralık 2026), gün ise ancak arşive yükleme yapılınca değişir. Onu D1'e soran her soru ve gece işi (`zamanlanmis.ts`) yeniler. Yenileme günlerce düşerse eski gün sürüp gitmesin:
 * yedi günlük kayıt kullanılmaz.
 */
const sonTarihAnahtari = (kaynak: Mahkeme): string => `s1:${kaynak}`;
const SON_TARIH_AZAMI_YAS_MS = 7 * 24 * 3_600_000;
const SaklananSon = z.object({ sinir: Tarih, enYeni: Tarih, sonrasi: z.number().int().nonnegative() }).refine(({ sinir, enYeni }) => sinir <= enYeni);

/** KV'deki kayıt; yoksa, tanınmıyorsa, azami yaşındaysa (okunduğu an o kadar ileride görünse de), KV hata verirse ya da süresinde yanıtlamazsa `null`. */
export async function saklananSonTarih(ab: ArsivBaglami, kaynak: Mahkeme, an: number): Promise<ArsivSonu | null> {
  const oku = async (): Promise<ArsivSonu | null> => {
    const { value, metadata } = await ab.env.KUNYE_KV.getWithMetadata<unknown, { y?: unknown }>(sonTarihAnahtari(kaynak), "json");
    const kayit = SaklananSon.safeParse(value);
    if (!kayit.success || typeof metadata?.y !== "number") return null;
    return Math.abs(an - metadata.y * 1000) < SON_TARIH_AZAMI_YAS_MS ? kayit.data : null;
  };
  try {
    return await butceyle(ab, oku, YANIT_OKUMA_MS, () => null);
  } catch {
    sabitHataGunlugu("onbellek_hatasi");
    return null;
  }
}

/** Boş arşiv saklanmaz: yükleme bitince ilk soru onu görmelidir. */
async function sonTarihiSakla(ab: ArsivBaglami, kaynak: Mahkeme, son: ArsivSonu | null): Promise<void> {
  if (son !== null) await ab.env.KUNYE_KV.put(sonTarihAnahtari(kaynak), JSON.stringify(son), { metadata: { y: Math.floor(ab.saat().getTime() / 1000) } });
}

/** Sınır gününü D1'den okuyup belleğe ve KV'ye yazar. Okuma ve yazma hataları yayılır; eldeki kayıt kalır. */
export async function sonTarihiTazele(ab: ArsivBaglami, kaynak: Mahkeme): Promise<void> {
  await sonTarihiSakla(ab, kaynak, await sonTarihiOku(ab, kaynak));
}

/**
 * Mahkemenin yüklü soğuk arşivinin sonu (Karar 1); arşivde kararı yoksa `null`. Isolate belleğinde (bir saat) yoksa D1 ile KV aynı anda sorulur, önce yanıtlayan döner; KV'de kayıt yoksa D1 beklenir. Belleğe
 * yalnız D1'den okunan girer.
 *
 * D1'e KV'de kayıt varken de sorulur: sorunun soğuk D1'e giden ilk sorgusu budur ve onu uyandırır, yoksa uyanmayı künye eşlemesi beklerdi. Okuma KV'ye yazmasıyla birlikte daha başlarken arka plana verilir: çağıran
 * beklemese ya da süresi dolunca bıraksa da biter ve sonraki soru günü KV'de bulur.
 * @throws OkumaKotasiDolu KV'de kayıt yokken okuma kotası doluysa; o durumda D1 hataları da yayılır (`sonTarihiOku`).
 */
export async function sogukSonTarih(ab: ArsivBaglami, kaynak: Mahkeme): Promise<ArsivSonu | null> {
  const an = ab.saat().getTime();
  const bilinen = sonTarihler.get(kaynak);
  if (bilinen !== undefined && Math.abs(an - bilinen.an) < SON_TARIH_OMRU_MS) return bilinen.son;
  const okunan = sonTarihiOku(ab, kaynak);
  const saklanan = saklananSonTarih(ab, kaynak, an);
  const yenile = (): Promise<void> =>
    okunan.then(
      (son) => sonTarihiSakla(ab, kaynak, son),
      async (hata: unknown) => {
        if ((await saklanan) !== null) throw hata; // KV'de kayıt yoksa hata çağırana gider
      },
    );
  await arkaPlanda(ab, yenile, "onbellek_hatasi");
  const kvden = saklanan.then((son) => son ?? okunan);
  return Promise.race([okunan.catch(() => kvden), kvden]);
}

/** Yanıta yazılacak ya da hükme girecek sınır günü. Süresinde (`YANIT_OKUMA_MS`) okunamadıysa ya da arşivde o mahkemenin kararı yoksa `null`: tarih yazılmaz, arşiv o güne kadar tam sayılmaz. */
export const arsivinSonGunu = (ab: ArsivBaglami, kaynak: Mahkeme): Promise<string | null> =>
  butceyle(ab, () => sogukSonTarih(ab, kaynak), YANIT_OKUMA_MS, () => null).then(
    (son) => son?.sinir ?? null,
    () => null,
  );

/**
 * Sınır günü D1'den. Gelecek tarihli ve bozuk kayıtlar sayılmaz. `BOYUT_AZAMI`den az kararı varsa sınır en yeni gündür.
 * @throws OkumaKotasiDolu okuma kotası doluysa; D1 hataları da yayılır. Kayıt var ama bakılanların hiçbirinin tarihi takvimde yoksa da fırlatır: «kararı yok» demek yanlış olur.
 */
async function sonTarihiOku(ab: ArsivBaglami, kaynak: Mahkeme): Promise<ArsivSonu | null> {
  const an = ab.saat().getTime();
  const bugun = istanbulZamani(an).slice(0, 10);
  const { results } = await okumaKotasiyla(ab, Math.max(D1_OKUMA_TAHMINI_SOGUK_KUCUK, SON_TARIH_ADAYI), () => ab.env.ARSIV_SOGUK.prepare(SON_TARIH_SQL).bind(kaynak, bugun).all<{ karar_tarihi: string }>());
  const tarihler = results.map((r) => r.karar_tarihi).filter((t) => Tarih.safeParse(t).success); // yeniden eskiye
  const enYeni = tarihler[0];
  if (enYeni === undefined) {
    if (results.length > 0) throw new Error("soguk_son_tarih_okunamadi");
    return null;
  }
  // Kayıtlar bitmeden yeterli geçerli tarih çıkmadıysa arşivde az karar olduğu söylenemez: görülen en eski gün sınıra en yakın olandır.
  const sinir = tarihler[BOYUT_AZAMI - 1] ?? (results.length < SON_TARIH_ADAYI ? enYeni : tarihler.at(-1)!);
  const son: ArsivSonu = { sinir, enYeni, sonrasi: tarihler.indexOf(sinir) };
  sonTarihler.set(kaynak, { son, an });
  return son;
}

// --- maddenin karar listesi --------------------------------------------------------------------------------------

/** Listeden alınan en çok aday; metin sınırının (40) kalanı aramalardan gelenlerindir. */
export const LISTE_ADAY_AZAMI = 30;
/** Madde başına: her sonuç türünün en yenileri ve ayrıca kurul kararları. */
export const LISTE_PAYI = { turBasina: 5, ust: 3 } as const;
/** Bütçenin yeni liste okumasına izin verilen bölümü; kalanı süren okumanın ve künye sorgusunundur. */
const LISTE_OKUMA_PAYI = 0.6;

/** Listelenen bir madde. `toplam`: süzgece uyan kararları; `aday`: `kunyeler`de onun listesinden de gelenler. `sonucsuz`: sayılan kararlarının hiçbirinin sonucu okunamamıştır, seçilecek karar yoktur. */
export type MaddeListesi = Madde & { toplam: number; aday: number; okunamadi: boolean; sonucsuz: boolean };
/**
 * `kunyeler` okuma sırasındadır. `toplam`, `bakilan`, `eksik`: `maddeKararlari`ndaki gibi, `maddeler`in toplamı ve birleşimi. `disarida`: seçilmiş kararları olduğu hâlde `LISTE_ADAY_AZAMI` yüzünden hiçbiri alınmayan
 * türler. `basarisiz` dolu ve `kunyeler` boş değilse maddelerin bir bölümü okunamadı (kısmi). `usul_maddesi`: istenenlerin hepsi usul maddesidir, listeleri tutulmaz.
 * `sayilmayan`: sayımda hiç kararı olmayan mahkemelerin cümlesi.
 */
export type ListeSonucu = {
  kunyeler: { kunye: Kunye; soguk: SogukKunye }[];
  maddeler: MaddeListesi[];
  toplam: number;
  bakilan: number;
  eksik: SonucTuru[];
  disarida: SonucTuru[];
  durum: "var" | "sayim_yok" | "usul_maddesi";
  basarisiz: string | null;
  sayilmayan: string | null;
};
export const bosListe = (ek: Partial<ListeSonucu> = {}): ListeSonucu => ({ kunyeler: [], maddeler: [], toplam: 0, bakilan: 0, eksik: [], disarida: [], durum: "var", basarisiz: null, sayilmayan: null, ...ek });
const okunamayanMadde = (m: Madde): MaddeListesi => ({ ...m, toplam: 0, aday: 0, okunamadi: true, sonucsuz: false });
/** Maddelerin hiçbirinin listesi okunamadı. */
export const dusenListe = (maddeler: readonly Madde[], basarisiz: string): ListeSonucu => bosListe({ maddeler: maddeler.map(okunamayanMadde), basarisiz });

/** Kurul kararları ve her tür kendi içinde yeniden eskiye; türler ve maddeler sırayla karıştırılır: sınır tek türün ya da tek maddenin kararlarıyla dolmasın. */
function listeSirasi(listeler: readonly (readonly ListeKarari[])[]): string[] {
  const kume = (k: ListeKarari): string => (k.daire.endsWith("-kurulu") ? "kurul" : k.tur);
  const siralar = ["kurul", ...SONUC_TURLERI].flatMap((ad) => listeler.map((l) => l.filter((k) => kume(k) === ad)));
  const enUzun = Math.max(0, ...siralar.map((l) => l.length));
  return [...new Set(Array.from({ length: enUzun }, (_, i) => siralar.flatMap((l) => l[i]?.corpus_id ?? [])).flat())];
}

/**
 * Maddeleri anan arşiv kararlarından, her sonuç türünün en yenileri (`LISTE_PAYI`; en çok `LISTE_ADAY_AZAMI`). Asla fırlatmaz. Seçilen kararlar `maddeDagilimi`nin aynı madde ve süzgeçle saydıklarındandır; madde burada
 * çözülmez, dağılımın yazdığı adla verilir. Künyesi bulunamayan ve `karar_getir` ile açılamayacak karar yer tutmaz.
 */
export async function listeAdaylari(ab: ArsivBaglami, maddeler: readonly Madde[], s: SayimSuzgeci, butceMs: number): Promise<ListeSonucu> {
  const listeli = maddeler.map(maddeYazimi).filter((m) => !usulMu(m.kanun_no, m.madde));
  if (listeli.length === 0) return bosListe({ durum: "usul_maddesi" });
  /** Hata başına sayımın hata adı; başka hatada `null`. */
  const hatalar: (string | null)[] = [];
  const nedeni = (e: unknown): string => {
    if (e instanceof OkumaKotasiDolu) return "okuma_kotasi";
    hatalar.push(sayimHatasi(e));
    return "baglanti_kesildi";
  };
  const oku = async (): Promise<ListeSonucu> => {
    const bilgi = await sayimBilgisi(ab);
    if (bilgi === null) return bosListe({ durum: "sayim_yok" });
    const okunan = await Promise.allSettled(listeli.map((m) => maddeKararlari(ab, bilgi, m, s, { ...LISTE_PAYI, butceMs: butceMs * LISTE_OKUMA_PAYI })));
    const listeler = okunan.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const dusen = okunan.find((r) => r.status === "rejected");
    const turu = new Map(listeler.flatMap((l) => l.secilen.map((k) => [k.corpus_id, k.tur] as const)));
    const sirali = listeSirasi(listeler.map((l) => l.secilen));
    const soguklar = await sogukKunyeleriGetir(ab, sirali);
    const uygun = sirali.flatMap((kimlik) => {
      const soguk = soguklar.get(kimlik);
      return soguk === undefined || korpusKimligiCoz(`korpus:${kimlik}`) === null ? [] : [{ kunye: { ...korpusKunyesi(soguk), kaynak_kolu: "arsiv_soguk" as const, tamlik: "tam" as const }, soguk }];
    });
    const kunyeler = uygun.slice(0, LISTE_ADAY_AZAMI);
    const alinan = new Set(kunyeler.map((k) => k.soguk.corpus_id));
    const turler = (l: typeof uygun): Set<SonucTuru | undefined> => new Set(l.map((k) => turu.get(k.soguk.corpus_id)));
    const [uygunTurler, alinanTurler] = [turler(uygun), turler(kunyeler)];
    const topla = (alan: "toplam" | "bakilan"): number => listeler.reduce((n, l) => n + l[alan], 0);
    return bosListe({
      kunyeler,
      maddeler: listeli.map((m, i) => {
        const r = okunan[i]!;
        if (r.status === "rejected") return okunamayanMadde(m);
        const { toplam, secilen, eksik } = r.value;
        return { ...m, toplam, aday: secilen.filter((k) => alinan.has(k.corpus_id)).length, okunamadi: false, sonucsuz: toplam > 0 && secilen.length === 0 && eksik.length === 0 };
      }),
      toplam: topla("toplam"),
      bakilan: topla("bakilan"),
      eksik: SONUC_TURLERI.filter((t) => listeler.some((l) => l.eksik.includes(t))),
      disarida: SONUC_TURLERI.filter((t) => uygunTurler.has(t) && !alinanTurler.has(t)),
      basarisiz: dusen === undefined ? null : nedeni(dusen.reason),
      sayilmayan: sayilmayanCumlesi(bilgi),
    });
  };
  const sonuc = await butceyle(ab, () => oku().catch((e: unknown) => dusenListe(listeli, nedeni(e))), butceMs, () => dusenListe(listeli, "zaman_asimi"));
  const neden = hatalar.find((ad) => ad !== null) ?? null;
  if (hatalar.length > 0) gunluk(ab, "karsi_tez_liste_okunamadi", { adet: hatalar.length, ...(neden === null ? {} : { neden }) });
  return sonuc;
}

// --- metinler --------------------------------------------------------------------------------------------------

/** Workers'ın eşzamanlı bağlantı sınırı. */
const ESZAMANLI_OKUMA = 6;

/** Karar metninin arşivdeki (maskeli) hâli. Kesilecek kadar uzunsa ya da boş kalıyorsa olduğu gibi (`arsivdenKararGetir` ile aynı kural). */
export function sunulanMetin(ham: string): string {
  const a = arsivMetni(ham, "karar");
  return a === null || a.kesildi ? gorunmezsiz(ham) : a.metin;
}

/** `sicak`, `soguk`: kararın arşivdeki kopyaları. İkisi de yoksa metin, künyenin kendi adresiyle sıcakta aranır. */
type OkunacakAday = { kunye: Kunye; sicak?: Kunye; soguk?: SogukKunye };

/** Metni okunmayan adayın künyesinin geldiği yer. `kaynak_kolu: "arsiv_soguk"` buna bakmaya yetmez: sıcağa vaktiyle soğuktan alınmış karar da öyle yazar, ama sıcak aramadan gelir. */
const kunyeKolu = ({ kunye, soguk }: OkunacakAday): KararAdayi["kol"] =>
  kunye.kaynak !== "korpus" && (kunye.kaynak_kolu ?? "canli") === "canli" ? "canli" : soguk === undefined ? "sicak" : "soguk";

async function sicaktanOku(ab: ArsivBaglami, kunye: Kunye, adres: Kunye): Promise<KararAdayi | null> {
  // Adres sonradan üretilebilir olmuş kayıt (daireli genel kurul esası) eskiden kimliğiyle yazılmıştır ve orada durur: adreste yoksa kimliğiyle sorulur.
  const anahtar = belgeKimligi(adres);
  const b = (await sicakBelgeGetir(ab, anahtar)) ?? (anahtar === adres.kimlik ? null : await sicakBelgeGetir(ab, adres.kimlik));
  return b === null || b.tamlik === "kismi" ? null : { kunye, metin: b.metin, kol: "sicak" };
}

/** Metni okur; arşivde tam metni yoksa `null`. İki kopyası olan karar önce sıcaktan okunur (R2'ye gidilmez); o okunamazsa, hatayla da olsa, soğuktan. */
async function adayiOku(ab: ArsivBaglami, { kunye, sicak, soguk }: OkunacakAday): Promise<KararAdayi | null> {
  if (soguk === undefined) return sicaktanOku(ab, kunye, sicak ?? kunye);
  const sicaktan = sicak === undefined ? null : await sicaktanOku(ab, kunye, sicak).catch(() => null);
  if (sicaktan !== null) return sicaktan;
  const okunan = await sogukKarariGetir(ab, soguk.corpus_id); // `sicagaAl` verilmez: sıcağa yazılmaz
  if (okunan === null) return null;
  const arsivKimligi = `korpus:${soguk.corpus_id}`;
  const eklenir = kunye.kimlik !== arsivKimligi && !kunye.es_kimlikler.includes(arsivKimligi) && korpusKimligiCoz(arsivKimligi) !== null;
  return { kunye: eklenir ? { ...kunye, es_kimlikler: [...kunye.es_kimlikler, arsivKimligi] } : kunye, metin: sunulanMetin(okunan.metin), kol: "soguk" };
}

/**
 * Adayların metinleri: `soguk` verildiyse (ve `sicak` kopyası yoksa ya da okunamadıysa) R2'den, değilse sıcak arşivden. Sonuç girdiyle AYNI uzunlukta ve sıradadır; ilk `azami`den sonrakiler, okunamayanlar ve süresi yetmeyenler `metin: null` döner. Asla fırlatmaz.
 * Künye girdideki künyedir: canlıdan gelen kararın belge linki ve kimliği kalır, metni soğuktan okunduysa arşivdeki kimliği `es_kimlikler`e eklenir (`arsivleBirlestir` kuralı: canlı kopya kazanır).
 */
export async function metinleriOku(ab: ArsivBaglami, adaylar: readonly OkunacakAday[], azami: number, butceMs: number): Promise<KararAdayi[]> {
  const sonuc = adaylar.map((a): KararAdayi => ({ kunye: a.kunye, metin: null, kol: kunyeKolu(a) }));
  const okunacak = butceMs > 0 ? Math.min(adaylar.length, azami) : 0;
  let siradaki = 0;
  let hatali = 0;
  let bitti = false;
  const okuyucu = async (): Promise<void> => {
    while (!bitti && siradaki < okunacak) {
      const i = siradaki++;
      try {
        const okunan = await adayiOku(ab, adaylar[i]!);
        if (!bitti && okunan !== null) sonuc[i] = okunan; // süre dolduktan sonra gelen metin, dönülmüş diziyi değiştirmesin
      } catch {
        hatali++; // bozuk paket üyesi, D1 ya da R2 hatası: yalnız bu karar metinsiz kalır
      }
    }
  };
  await butceyle<unknown>(ab, () => Promise.all(Array.from({ length: Math.min(ESZAMANLI_OKUMA, okunacak) }, okuyucu)), butceMs, () => null);
  bitti = true;
  if (hatali > 0) gunluk(ab, "karsi_tez_metin_okunamadi", { adet: hatali });
  return sonuc;
}
