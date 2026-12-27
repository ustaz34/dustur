// Künye önbelleği (Task 13): KV'de `kimlik → Sonuc` ve `tr_uri → kimlik[]`.
//
// Anahtarlar ad alanlıdır:
//   k:<kimlik>   → Sonuc (JSON)             yalnız kimlik taşıyan künyeler (karar, mevzuat, rg)
//   u:<tr_uri>   → kimlik[] (JSON)          en eskiden en yeniye; tekrarsız; en çok 20
//   takip:v1:…   → `mevzuat_takip` kaydı   önbellek DEĞİLDİR: süresizdir, silinirse kullanıcının takip listesi gider (`araclar/mevzuat-takip.ts`)
//   h:<sha256>   → yukarıdakilerden biri    anahtar 512 baytı (KV sınırı) aşarsa, `k:…`/`u:…` dizgisinin sha256 onaltılısı
// TTL 30 gündür (`expirationTtl`); her yazma TTL'yi yeniler.
//
// Gereksiz yazma yok: KV'de aynı anahtara saniyede en çok 1 yazma yapılabilir ve yazma okumadan pahalıdır. `kunyeKaydet` her sonucu
// önbelleğe aldığından aynı künyeler sürekli gelir; bu yüzden saklı değer yazılacak olanla BİREBİR aynıysa ve yazım zamanı
// (KV metaverisi `{ y: <unix saniye> }`; değerin kendisi saf kalır) `KUNYE_YENILEME_ESIGI_SN` (7 gün) içindeyse yazılmaz. Eşik aşılınca
// ya da metaveri yoksa/geleceği gösteriyorsa yeniden yazılır; TTL böylece en geç 7 günde bir tazelenir (30 günlük ömrün içinde kalır).
//
// Ne saklanır: yalnız kamuya açık künyenin kendisi (zod ile doğrulanmış `Sonuc`). Sorgu metni, kullanıcı/kiracı bilgisi ya da
// belge metni asla yazılmaz. Kurum belgesinin `eslesen_bolumler` alanı da yazılmaz (`depoKunyesi`).
//
// Yargıtay tercihi: bir `tr_uri` birden çok kimliğe çıkıyorsa (aynı karar Yargıtay REST'te ve Bedesten'de) "Yargıtay kimliği" tercih
// edilir. Yargıtay kimliği = Yargıtay KAYNAĞINDAN gelen künye: `kaynak === "yargitay"` (kimlik `yargitay:<uuid>`). `mahkeme === "Yargıtay"`
// ölçüt DEĞİLDİR: Bedesten'in Yargıtay kararları da `mahkeme: "Yargıtay"` taşır ama metni Yargıtay REST'ten alınır. Yargıtay kaynaklı
// künye yoksa (ya da kaydı bozuk/eskiyse) en yeni kimlik seçilir.
//
// Öbür kayıtlar: kaynak bir kararı iki kimlikle taşıyorsa adresten bulunan künye öbür kimlikleri `es_kimlikler`de söyler (canlı birleştirme, `kunyeleriTekillestir`, gibi).
//
// Belirsiz adres: aynı KAYNAK bir `tr_uri` için ayrı kararlar veriyorsa (`ayriKararlarMi`) `kunyeBul` hiçbirini seçmez (`null`): çağıran canlıya
// gider ve belirsizliği orada söyler. Seçseydi ilk çağrıda "belirsiz" denen atıf ikinci çağrıda kesin hüküm alırdı.
//
// Dayanıklılık: okumada bozuk/yabancı değer (JSON değil, şemaya uymuyor, başka kimliğe ait, `tr_uri`si listedekinden farklı) ıskadır
// (`null`), hata fırlatılmaz. KV hataları (get/put) YAYILIR: çağıran (Task 14) önbellek yazımını arka plana alırken yakalar.
// Yarış: okuma-birleştirme-yazma atomik değildir; eşzamanlı iki yazma birbirinin listesini ezebilir (son yazan kazanır). Liste bir
// ipucudur, kayıtlar `k:` anahtarlarında durur; bir kimlik listeden düşse de kimlikle bulunmaya devam eder.

import type { Env } from "./env";
import { gorunmezsiz } from "./gorunmez";
import { karariSuz } from "./kaynak/karar-suzgeci";
import { tihekKunyesiniSuz } from "./kaynak/tihek-karari";
import { sha256Hex } from "./ozet";
import { Sonuc } from "./tipler";
import { z } from "zod";

export const KUNYE_TTL_SN = 30 * 24 * 3600;
export const TR_URI_KIMLIK_AZAMI = 20;
/** Değişmeyen bir değer bu süreden eskiyse yine de yeniden yazılır (TTL tazelenir). */
export const KUNYE_YENILEME_ESIGI_SN = 7 * 24 * 3600;
/** Metaverideki yazım zamanının gelecekte olmasına tanınan saat kayması payı (sn). */
const SAAT_KAYMASI_PAYI_SN = 60;
/** KV anahtar üst sınırı (bayt). */
export const KUNYE_ANAHTAR_AZAMI_BAYT = 512;
/** Aynı anda en çok bu kadar KV işlemi başlatılır (Workers'ın eşzamanlı bağlantı sınırı 6'dır; fazlası zaten sıraya girer). */
const ESZAMANLILIK = 6;

const KimlikListesi = z.array(z.string().min(1)).max(TR_URI_KIMLIK_AZAMI);

/** Kimlik taşıyan `Sonuc` tipleri (karar, mevzuat, rg, kurum belgesi): önbelleğe yalnız bunlar girer; resmî veri ögesi girmez, `tr://` adresi yoktur. `kunyeBul` dönüşü `Sonuc`un bu alt kümesidir. */
export type KimlikliSonuc = Exclude<Extract<Sonuc, { kimlik: string }>, { tip: "resmi_veri" }>;
type KunyeKV = Pick<Env, "KUNYE_KV">;

async function anahtarYap(ham: string): Promise<string> {
  return new TextEncoder().encode(ham).length > KUNYE_ANAHTAR_AZAMI_BAYT ? `h:${await sha256Hex(ham)}` : ham;
}
const kimlikAnahtari = (kimlik: string) => anahtarYap(`k:${kimlik}`);
const uriAnahtari = (uri: string) => anahtarYap(`u:${uri}`);

function kimlikliMi(s: Sonuc): s is KimlikliSonuc {
  return "kimlik" in s && s.tip !== "resmi_veri" && typeof s.kimlik === "string" && s.kimlik !== "";
}

/** Yargıtay kaynağından gelen künye mi (bkz. dosya başı). */
function yargitayKaynakliMi(s: KimlikliSonuc): boolean {
  return s.tip === "karar" && s.kaynak === "yargitay";
}

/**
 * Aynı adresi (daire, esas, karar) taşıyan künyeler AYNI kaynakta birden çok karar mı? Kaynak bir kararı iki kimlikle taşıyabilir (Yargıtay 8. CD 2020/9103 – 2022/12579: iki kayıt, aynı tarih, aynı
 * metin): karar numarası ve dolu tarihi aynı olan kayıtlar tek karardır. Tarih farklıysa ya da birinde yoksa ayrı sayılır. Kaynaklar arası fark aranmaz (aynı kararın iki kaynaktaki künyesi).
 * Canlı eşleştirme (`federasyon.ts: eslesenKunyeler`) ve `kunyeBul` bu kuralı paylaşır.
 */
export function ayriKararlarMi(kunyeler: readonly Extract<Sonuc, { tip: "karar" }>[]): boolean {
  const kaynaklar = new Map<string, Set<string>>();
  for (const k of kunyeler) {
    const karar = k.karar_no === null || k.karar_tarihi === null ? k.kimlik : `${k.karar_no} ${k.karar_tarihi}`;
    kaynaklar.set(k.kaynak, (kaynaklar.get(k.kaynak) ?? new Set()).add(karar));
  }
  return [...kaynaklar.values()].some((kararlar) => kararlar.size > 1);
}

/** Künyenin depoya giren hâli: `eslesen_bolumler` tek bir aramanın sonucudur, belgeyi sonra açana gösterilmez. Öbür künyeler aynı nesne olarak geçer. */
export function depoKunyesi<T extends Sonuc>(kunye: T): T {
  if (kunye.tip !== "kurum_belgesi") return kunye;
  const kalan: T & { eslesen_bolumler?: unknown } = { ...kunye };
  delete kalan.eslesen_bolumler;
  return kalan;
}

async function sinirliCalistir<T>(isler: readonly (() => Promise<T>)[]): Promise<T[]> {
  const sonuc: T[] = [];
  for (let i = 0; i < isler.length; i += ESZAMANLILIK) {
    sonuc.push(...(await Promise.all(isler.slice(i, i + ESZAMANLILIK).map((is) => is()))));
  }
  return sonuc;
}

function jsonCoz(metin: string | null): unknown {
  if (metin === null) return undefined;
  try {
    return JSON.parse(gorunmezsiz(metin)) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * TBB künyesinin konusu ve TİHEK künyesinin özeti (`daire`) okunurken de süzülür: süzgeçten önce yazılmış kayıt (ömrü 30 gün) kurumun yazdığı hâliyle durur, kapatılmamış bir ad taşıyabilir. Süzülmüş kayda yeniden uygulanması bir söz açmaz.
 */
const okunanKunye = (k: KimlikliSonuc): KimlikliSonuc => {
  if (k.tip !== "karar" || k.daire === null) return k;
  if (k.kaynak === "tbb") return { ...k, daire: karariSuz(k.daire) };
  return k.kaynak === "tihek" ? { ...k, daire: tihekKunyesiniSuz(k.daire) } : k;
};

async function kunyeOku(env: KunyeKV, kimlik: string): Promise<KimlikliSonuc | null> {
  const ayrisim = Sonuc.safeParse(jsonCoz(await env.KUNYE_KV.get(await kimlikAnahtari(kimlik))));
  return ayrisim.success && kimlikliMi(ayrisim.data) && ayrisim.data.kimlik === kimlik ? okunanKunye(ayrisim.data) : null;
}

async function listeOku(env: KunyeKV, uri: string): Promise<string[] | null> {
  const ayrisim = KimlikListesi.safeParse(jsonCoz(await env.KUNYE_KV.get(await uriAnahtari(uri))));
  return ayrisim.success ? ayrisim.data : null;
}

/** Saklı değer ve yazım zamanı metaverisi (`y`): tek `getWithMetadata` çağrısı hem içeriği hem tazeliği verir. */
type Saklanan = { deger: string | null; y: unknown };

async function metaylaOku(env: KunyeKV, anahtar: string): Promise<Saklanan> {
  const { value, metadata } = await env.KUNYE_KV.getWithMetadata<{ y?: unknown }>(anahtar);
  return { deger: value, y: metadata?.y };
}

/** Saklı değer `deger`e eşit mi ve yazım zamanı eşiğin içinde mi? Evetse yazma atlanır (gelecekteki damga güvenilmez). */
function guncelMi(saklanan: Saklanan, deger: string): boolean {
  if (saklanan.deger !== deger) return false;
  const y = saklanan.y;
  const simdi = Math.floor(Date.now() / 1000);
  return typeof y === "number" && y <= simdi + SAAT_KAYMASI_PAYI_SN && simdi - y < KUNYE_YENILEME_ESIGI_SN;
}

/** Değeri yazım zamanı metaverisiyle ve TTL ile yazar. */
function yaz(env: KunyeKV, anahtar: string, deger: string): Promise<void> {
  return env.KUNYE_KV.put(anahtar, deger, { expirationTtl: KUNYE_TTL_SN, metadata: { y: Math.floor(Date.now() / 1000) } });
}

/**
 * Künyeleri önbelleğe yazar: her biri için `k:<kimlik>` ve (`tr_uri` doluysa) `u:<tr_uri>` listesine ekleme. Kimlik taşımayan
 * (`madde_dugumu`, `dogrulama`, `saglik`) ya da şemaya uymayan öğeler sessizce atlanır. Aynı çağrıda aynı kimlik birden çok kez
 * gelirse sonuncusu geçerlidir. KV hataları yayılır.
 */
export async function kunyeKaydet(env: KunyeKV, ogeler: readonly Sonuc[]): Promise<void> {
  const sonKayit = new Map<string, KimlikliSonuc>(); // eklenme sırası = son görülme sırası
  for (const oge of ogeler) {
    const ayrisim = Sonuc.safeParse(oge);
    if (!ayrisim.success || !kimlikliMi(ayrisim.data)) continue;
    sonKayit.delete(ayrisim.data.kimlik);
    sonKayit.set(ayrisim.data.kimlik, depoKunyesi(ayrisim.data));
  }
  const kayitlar = [...sonKayit.values()];
  await sinirliCalistir(
    kayitlar.map((k) => async () => {
      const anahtar = await kimlikAnahtari(k.kimlik);
      const deger = JSON.stringify(k);
      if (!guncelMi(await metaylaOku(env, anahtar), deger)) await yaz(env, anahtar, deger);
    }),
  );

  const uriGruplari = new Map<string, string[]>();
  for (const k of kayitlar) {
    if (k.tr_uri === null) continue;
    const kimlikler = uriGruplari.get(k.tr_uri);
    if (kimlikler === undefined) uriGruplari.set(k.tr_uri, [k.kimlik]);
    else kimlikler.push(k.kimlik);
  }
  await sinirliCalistir(
    [...uriGruplari].map(([uri, yeniler]) => async () => {
      const anahtar = await uriAnahtari(uri);
      const saklanan = await metaylaOku(env, anahtar); // tek okuma: mevcut liste de, tazelik de buradan
      const ayrisim = KimlikListesi.safeParse(jsonCoz(saklanan.deger));
      const mevcut = ayrisim.success ? ayrisim.data : [];
      const birlesik = [...mevcut.filter((k) => !yeniler.includes(k)), ...yeniler].slice(-TR_URI_KIMLIK_AZAMI);
      const deger = JSON.stringify(birlesik);
      if (!guncelMi(saklanan, deger)) await yaz(env, anahtar, deger);
    }),
  );
}

/**
 * `kimlik` (`yargitay:<uuid>`, `bedesten:<id>` ...) ya da `tr_uri` (`tr://...`) ile künye arar; yoksa ya da değer bozuksa `null`.
 * `tr_uri` birden çok kimliğe çıkıyorsa Yargıtay kaynaklı olan, yoksa en yeni olan döner; aynı kaynaktan ayrı kararlara çıkıyorsa `null` (bkz. dosya başı).
 * Kaydı artık o `tr_uri`yi taşımayan adaylar elenir.
 */
export async function kunyeBul(env: KunyeKV, anahtar: string): Promise<KimlikliSonuc | null> {
  if (typeof anahtar !== "string" || anahtar === "") return null;
  if (!anahtar.startsWith("tr://")) return kunyeOku(env, anahtar);

  const kimlikler = await listeOku(env, anahtar);
  if (kimlikler === null || kimlikler.length === 0) return null;
  const adaylar = await Promise.all(kimlikler.map((kimlik) => kunyeOku(env, kimlik)));
  const gecerli = adaylar.filter((a): a is KimlikliSonuc => a !== null && a.tr_uri === anahtar);
  if (ayriKararlarMi(gecerli.filter((k) => k.tip === "karar"))) return null;
  // liste eskiden yeniye; en yeniyi tercih için tersten bakılır
  const secilen = gecerli.findLast(yargitayKaynakliMi) ?? gecerli.at(-1) ?? null;
  if (secilen?.tip !== "karar") return secilen;
  return { ...secilen, es_kimlikler: [...new Set([...secilen.es_kimlikler, ...gecerli.map((k) => k.kimlik)])].filter((k) => k !== secilen.kimlik) };
}
