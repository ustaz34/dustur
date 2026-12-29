// Resmî Gazete yönetmelik/tebliğ dizini (`migrations/arsiv_sicak/0005_rg_dizini.sql`). `mevzuat_getir`, yönetmelik ya da tebliğ metnine işlenmiş son değişiklikten (X) sonraki günlerin fihristlerine bakılıp
// bakılmadığını ve adını anan kalem olup olmadığını buradan söyler. EN AĞIR HATA, metin değişmişken «değişiklik yok» demektir: her kuşkuda uyarı kalır.
//
// BAKILMIŞ GÜN: ana sayfanın satırı var, günün hiçbir satırı `eksik` değil ve hepsi gün BİTTİKTEN sonra okunmuş. Bilinen ama okunmamış mükerrer, `eksik` yer tutucu satırdır (ayrı alan gerekmez; o sayı okununca dolar).
// DOLDURMA: gece takibinin her fihrist okuması, `resmi_gazete_ara`nın canlı okuması (`rgSayfasiYaz`) ve on dakikalık cron'un geriye doldurması (`rgGeriDoldurmaUyanisi`; `RG_GERI_DOLDURMA_GECELIK` yokken KAPALI).
// Sıcaktaki eski `rg` kayıtlarından doldurulmaz: onlar sayfanın tam ve mükerreriyle okunduğunu kanıtlamaz.
// BAŞLIKTAN GÖRÜLMEYEN: başka adlı bir düzenlemenin maddesiyle (toplu olduğu başlıkta yazmadan) ya da eski adıyla yapılan değişiklik. Temiz yanıtın sözü bunu söyler.

import { gunYaz } from "../araclar/metin-tarihi";
import { cagriAnahtari } from "../cagri-anahtari";
import type { Env } from "../env";
import { bekciCagir, type FederasyonBaglami, type FederasyonManifestleri } from "../federasyon";
import { kalemTuru, mevzuatGrubu, parantezsiz, sapkasiz } from "../gazete/baslik";
import { AramaSonucu, istanbulZamani, type CagriSonucu, type KaynakSonucu, type RGKalemi } from "../tipler";
import { rgUri } from "../tr-uri";
import { trKucuk } from "../turkce";
import { butceyle } from "./karar-kolu";
import { kotaAyir, kotaEkle } from "./kota";

const RG_GERI_DOLDURMA_AZAMI = 250;
/** Geriye doldurmada bir gecede okunacak sayfa: `RG_GERI_DOLDURMA_GECELIK` ortam değişkeni, en çok 250. Yoksa ya da sayı değilse 0, İŞ KAPALI: siteye giden isteği artırmak kurulumun sahibinin kararıdır. */
export const rgGeceligi = (deger: string | undefined): number => (/^\d{1,6}$/.test(deger ?? "") ? Math.min(Number(deger), RG_GERI_DOLDURMA_AZAMI) : 0);
/** On dakikalık cron'un bir uyanışında okunacak en çok sayfa. */
export const RG_GERI_DOLDURMA_PARTI = 10;
export const RG_GERI_DOLDURMA_ILK_GUN = "2019-01-01";
/** Fihrist sayfalarının ilk günü (`araclar/resmi-gazete.ts`): öncesinin 404'ü «gazete yok» demek değildir. */
const FIHRIST_ILK_GUN = "2000-06-27";
/** 404 ancak günün bu kadar gün ardından «o gün gazete yok» sayılır: yeni günün 404'ü geçici olabilir. */
const YOK_KESINLESME_GUNU = 3;
/** Okunmuş ama eksik çıkan sayfa geriye doldurmada bu kadar gün sonra yeniden okunur. */
const EKSIK_YENILEME_GUNU = 30;
const ISTEK_SURE_AZAMI_MS = 50_000;
/** Fihrist başlığı 500 karakterde kesilir: bu boydaki başlığın sonu görülmemiş olabilir. */
const KESIK_BOY = 450;
const ADAY_AZAMI = 500;
const YAZILAN_KALEM_AZAMI = 5;
const NOT_BASLIK_AZAMI = 200;

// --- katlama ve eşleme ----------------------------------------------------------------------------------------------------

/** Küçük harf, şapkasız, ASCII'ye katlanmış, sözcükler tek boşlukla ayrık (`duz` sütunu). */
export const rgDuz = (metin: string): string =>
  sapkasiz(trKucuk(metin))
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .split(/[^a-z0-9]+/u)
    .filter((s) => s !== "")
    .join(" ");

const TUR_SOZCUGU = /^(?:yonetmeli[kg]|teblig)/u;
const MEVZUAT_SOZU = /yonetmeli|teblig/u;
const DEGISIKLIK_SOZU = /degisiklik|degistiril|yururlukten|kaldiril|eklen|iptal/u;
const KALDIRMA_SOZU = /yururlukten|kaldiril/u;
const DOLGU: ReadonlySet<string> = new Set(["ve", "ile", "veya", "de", "da", "hakkinda", "iliskin", "dair", "usul", "usulleri", "esas", "esaslar", "esaslari"]);
/** Kişi adı taşıyabilen türler: adında yönetmelik geçse de yazılmaz. */
const KISILI_TURLER: ReadonlySet<string> = new Set(["atama", "ilan", "yargi", "aym", "diger"]);

/** Dizine yazılan başlık: yönetmelik ve tebliğ kalemi; onları anıp değiştiren/kaldıran başka türden kalem (`… Yürürlükten Kaldırılmasına Dair Karar`); kesilmiş uzun başlık. */
export function rgBaslikSaklanirMi(baslik: string): boolean {
  const grup = mevzuatGrubu(baslik);
  if (grup === "yonetmelik" || grup === "teblig") return true;
  const duz = rgDuz(baslik);
  if (!MEVZUAT_SOZU.test(duz) || KISILI_TURLER.has(kalemTuru(baslik))) return false;
  return DEGISIKLIK_SOZU.test(duz) || baslik.length >= KESIK_BOY;
}

/** Tek harf ekleme, silme ya da değiştirme farkı. */
function birHarfFarki(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [ka, kb] = [a.length >= b.length ? i + 1 : i, b.length >= a.length ? i + 1 : i];
  return a.slice(ka) === b.slice(kb);
}

const sozcukTutar = (a: string, b: string): boolean => a === b || (a.length >= 6 && b.length >= 6 && a.slice(0, 6) === b.slice(0, 6)) || (a.length >= 5 && birHarfFarki(a, b));

/** Ayraçsız yazılmış dizi numarası (`seri no 303`, `sira no 303`, `teblig no 2007 1`; katlanmış metinde). */
const DUZ_NO = /(?:^| )(?:(?:seri|sira)(?: [a-z])? )*no(?: \d+){1,2}(?= |$)/g;

/** Mevzuat adının numarası ve tür sözcüğü atılmış sözcükleri (`örnek satışlar`). */
function adGovdesi(ad: string): string[] {
  const s = rgDuz(parantezsiz(ad)).replace(DUZ_NO, "").split(" ").filter((x) => x !== "");
  while (s.length > 0 && TUR_SOZCUGU.test(s.at(-1)!)) s.pop();
  return s;
}

const NOLAR = /(?<!\p{L})no(?:su|lu)?\s*[:.]?\s*(\d{1,4}(?:\/\d{1,4})?)/gu;
/** Baştaki sıfır numarayı ayırmaz: `2007/01` = `2007/1`. */
const numaralar = (metin: string): string[] => [...trKucuk(metin).matchAll(NOLAR)].map((m) => m[1]!.split("/").map(Number).join("/"));

/** Ad gövdesi başlıkta bitişik/ayrı yazım farkıyla da aranır: `işyeri` = `iş yeri`. Sözcük sınırında başlayıp biter; bir iki sözcüklük gövdenin ardından tür sözcüğü gelmelidir. */
function adiTamGecer(govde: readonly string[], s: readonly string[]): boolean {
  const aranan = govde.join("");
  const hepsi = s.join("");
  const sinirlar = [0];
  for (const x of s) sinirlar.push(sinirlar.at(-1)! + x.length);
  return sinirlar.some((bas, i) => {
    const son = sinirlar.indexOf(bas + aranan.length, i);
    return hepsi.startsWith(aranan, bas) && son > 0 && (govde.length >= 3 || TUR_SOZCUGU.test(s[son] ?? ""));
  });
}

const UNIVERSITESI = /^universitesi/u;
const adParcasiTutar = (a: string, b: string): boolean => a === b || (a.length >= 5 && birHarfFarki(a, b));

/** Sözcük dizisi (baştaki `T.C.` atılmış) öbürünün başı mı: adı sonradan uzayan üniversite (`Muğla` → `Muğla Sıtkı Koçman`). */
const basiMi = (kisa: readonly string[], uzun: readonly string[]): boolean => kisa.length > 0 && uzun.some((_, k) => adParcasiTutar(kisa.join(""), uzun.slice(0, k + 1).join("")));
const tcsiz = (l: readonly string[]): readonly string[] => (l[0] === "t" && l[1] === "c" ? l.slice(2) : l);

/**
 * Adında «… Üniversitesi» geçen mevzuat: başlık da bir üniversiteyi adıyla söylüyorsa aynı üniversite olmalıdır. İki addan biri öbürünün başıysa tutar sayılır («Ankara» ile «Ankara Hacı Bayram Veli» de: fazla
 * uyarmak yeğdir). Başlık adın baştaki sözcüklerini (`Ankara` Yıldırım Beyazıt) atlayabilir, bir harf yanlış ya da bitişik yazabilir. Başlıkta üniversite adı yoksa söylenecek bir şey yoktur.
 */
function universiteTutar(ad: string, baslik: string): boolean {
  const a = rgDuz(ad).split(" ");
  const i = a.findIndex((x) => UNIVERSITESI.test(x));
  if (i <= 0) return true;
  const uni = a.slice(0, i);
  const s = rgDuz(baslik).split(" ");
  const yerler = s.flatMap((x, j) => (UNIVERSITESI.test(x) ? [j] : []));
  return (
    yerler.length === 0 ||
    yerler.some((j) => {
      const once = s.slice(0, j);
      return (
        basiMi(tcsiz(uni), tcsiz(once)) ||
        basiMi(tcsiz(once), tcsiz(uni)) ||
        (once.length >= uni.length && uni.every((u, k) => adParcasiTutar(u, once[once.length - uni.length + k]!))) ||
        once.some((_, k) => adParcasiTutar(uni.join(""), once.slice(k).join(""))) ||
        uni.some((_, k) => adParcasiTutar(uni.slice(k).join(""), once.join("")))
      );
    })
  );
}

/** `tam`: başlık adı (numarasıyla) olduğu gibi taşır. `benzer`: kuşkulu eşleşme. `dizi`: ad tutar, numara tutmaz (dizinin sonraki tebliği). */
type AdEslesmesi = "tam" | "benzer" | "dizi";

function adEslesmesi(ad: string, baslik: string): AdEslesmesi | null {
  const govde = adGovdesi(ad);
  if (govde.length === 0) return "benzer";
  const s = rgDuz(parantezsiz(baslik)).split(" ");
  let tam = adiTamGecer(govde, s);
  let anar = tam;
  if (!anar && s.some((x) => TUR_SOZCUGU.test(x))) {
    const onemli = govde.filter((g) => !DOLGU.has(g));
    const tutan = onemli.filter((g) => s.some((x) => sozcukTutar(g, x))).length;
    anar = (onemli.length >= 2 && tutan === onemli.length) || (onemli.length >= 4 && tutan / onemli.length >= 0.65);
  }
  // Üniversite adı iki yanda farklı uzunluktaysa oran tutmayabilir: aynı üniversitede «Üniversitesi»nden sonrası karşılaştırılır (tam sayılmaz).
  if (!anar) {
    const [i, j] = [govde.findIndex((x) => UNIVERSITESI.test(x)), s.findIndex((x) => UNIVERSITESI.test(x))];
    anar = i > 0 && j >= 0 && adiTamGecer(govde.slice(i), s.slice(j));
  }
  if (!anar || !universiteTutar(ad, baslik)) return null;
  const bizim = numaralar(ad).at(-1);
  if (bizim !== undefined) {
    const onun = numaralar(baslik);
    if (!onun.includes(bizim)) {
      // Tek numaralı değişiklik başlığı hangisini değiştirdiğini söylemez; numarasız başlık da öyle.
      if (onun.length > 0 && !(DEGISIKLIK_SOZU.test(rgDuz(baslik)) && new Set(onun).size === 1)) return "dizi";
      tam = false;
    }
  }
  return tam ? "tam" : "benzer";
}

/** Başlık bu mevzuatı anıyor mu. Kuşkuda evet: fazla uyarmak «değişiklik yok» demekten iyidir. */
export function rgAdiAniyorMu(ad: string, baslik: string): boolean {
  const e = adEslesmesi(ad, baslik);
  return e === "tam" || e === "benzer";
}

/** Hangi mevzuatı değiştirdiği başlığından okunamayan değişiklik: toplu, ad değiştiren ya da kesilmiş başlık. «Diğer/çeşitli/muhtelif» yalnız çoğul ya da genel bir sözle birlikteyse topludur. */
function topluMu(baslik: string, tur: "yonetmelik" | "teblig"): boolean {
  const duz = rgDuz(baslik);
  if (baslik.length >= KESIK_BOY) return true;
  if (!DEGISIKLIK_SOZU.test(duz)) return false;
  if (!/(?:^| )bazi(?: |$)|yonetmelikler|tebligler|(?:^| )(?:adinin|isminin|ad degisikligi)|(?:^| )(?:diger|cesitli|muhtelif) (?:[a-z0-9]+ ){0,3}(?:mevzuat|duzenleme)/u.test(duz)) return false;
  const [yonetmelik, teblig] = [/yonetmeli/u.test(duz), /teblig/u.test(duz)];
  return (!yonetmelik && !teblig) || (tur === "yonetmelik" ? yonetmelik : teblig);
}

/** Bir başlığın sorulan mevzuat için ne olduğu; `null`: uyarmaz. */
export const rgSinifla = (ad: string, tur: "yonetmelik" | "teblig", baslik: string): AdEslesmesi | "toplu" | null => adEslesmesi(ad, baslik) ?? (topluMu(baslik, tur) ? "toplu" : null);

// --- yazım ------------------------------------------------------------------------------------------------------------------

const gunFarki = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const gunEkle = (gun: string, n: number): string => new Date(Date.parse(`${gun}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const YALNIZ_MUKERRER = "yalniz_mukerrer_fihristi:";
const MUKERRER_UYARISI = "mukerrer_sayi_var:";
/** Adı okunamamış kalemin adaptörce yazılan başlığı (`kaynak/adaptorler/resmi-gazete.ts` `yerTutucuBaslik`). */
const YER_TUTUCU = /^Resmî Gazete \d{4}-\d{2}-\d{2}(?: mükerrer \d+)? sayfa \d+$/u;

type Sayfa = { durum: "tam" | "eksik" | "yok"; kalemler: RGKalemi[]; mukerrerler: number[] };

async function kaydet(db: D1Database, gun: string, mukerrer: number, sayfa: Sayfa, simdi: Date): Promise<"yazildi" | "kota"> {
  const basliklar = sayfa.kalemler.filter((k) => k.sira > 0 && rgBaslikSaklanirMi(k.baslik)).map((k) => ({ m: k.mukerrer ?? 0, s: k.sira, b: k.baslik, d: rgDuz(k.baslik) }));
  if (!(await kotaAyir(db, "d1_yazilan_satir", 1 + basliklar.length + sayfa.mukerrerler.length, simdi))) return "kota";
  const okundu = istanbulZamani(simdi);
  const deyimler = [
    // «yok» (404) okunmuş bir sayfayı ezmez.
    db
      .prepare(
        "INSERT INTO rg_sayfa (gun, mukerrer, durum, kalem, okundu) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (gun, mukerrer) DO UPDATE SET durum = excluded.durum, kalem = excluded.kalem, okundu = excluded.okundu WHERE excluded.durum <> 'yok'",
      )
      .bind(gun, mukerrer, sayfa.durum, sayfa.kalemler.filter((k) => k.sira > 0).length, okundu),
  ];
  // Görülmüş başlık silinmez: sonraki okumada kaybolan kalem de uyarır.
  if (basliklar.length > 0) {
    deyimler.push(
      db
        .prepare("INSERT OR REPLACE INTO rg_baslik (gun, mukerrer, sira, baslik, duz) SELECT ?1, json_extract(value, '$.m'), json_extract(value, '$.s'), json_extract(value, '$.b'), json_extract(value, '$.d') FROM json_each(?2)")
        .bind(gun, JSON.stringify(basliklar)),
    );
  }
  if (sayfa.mukerrerler.length > 0) {
    deyimler.push(
      db.prepare("INSERT OR IGNORE INTO rg_sayfa (gun, mukerrer, durum, kalem, okundu) SELECT ?1, value, 'eksik', NULL, ?2 FROM json_each(?3)").bind(gun, okundu, JSON.stringify(sayfa.mukerrerler)),
    );
  }
  await db.batch(deyimler);
  return "yazildi";
}

/** Fihrist yanıtından dizine yazılacak olan; söyleyecek bir şeyi yoksa `null` (gün bakılmamış kalır). */
function sayfaCoz(gun: string, mukerrer: number | null, parca: KaynakSonucu, simdi: Date): Sayfa | null {
  if (parca.tamam) {
    // Ana sayfa mükerrer sayının kalemine doğrudan bağlanabilir: o da kendi sayısıyla yazılır (sayının sayfası okunmuş sayılmaz).
    const kalemler = parca.ogeler.filter((o): o is RGKalemi => o.tip === "rg" && o.tarih === gun && (mukerrer === null || o.mukerrer === mukerrer));
    const eksik =
      (parca.okunamayan_satir ?? 0) > 0 || parca.uyarilar.includes("sonuc_tavani_kesildi") || parca.uyarilar.includes("ayristirma_kaymasi_olasi") || kalemler.length < parca.ogeler.length || kalemler.some((k) => YER_TUTUCU.test(k.baslik));
    const mukerrerler = mukerrer !== null ? [] : parca.uyarilar.filter((u) => u.startsWith(MUKERRER_UYARISI)).map((u) => Number(u.slice(MUKERRER_UYARISI.length))).filter((n) => Number.isInteger(n) && n > 0);
    return { durum: eksik ? "eksik" : "tam", kalemler, mukerrerler };
  }
  if (mukerrer !== null) return null;
  if (parca.ayrinti?.startsWith(YALNIZ_MUKERRER) === true) {
    const mukerrerler = parca.ayrinti.slice(YALNIZ_MUKERRER.length).split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    return { durum: "tam", kalemler: [], mukerrerler };
  }
  if (parca.sebep === "http_404" && gun >= FIHRIST_ILK_GUN && gunFarki(gun, istanbulZamani(simdi).slice(0, 10)) >= YOK_KESINLESME_GUNU) return { durum: "yok", kalemler: [], mukerrerler: [] };
  return null;
}

/**
 * CANLI okunan bir fihrist sayfasını (`gun`, `mukerrer` sayısı ya da ana sayı için `null`) dizine yazar; `parca` bekçiden dönen parçadır (süzülmemiş). Önbellekten ya da arşivden gelen yanıtla ve kanaryası
 * bozukken ÇAĞRILMAZ. `false`: yazılacak bir şey yoktu ya da D1 kotası doldu. D1 hatası fırlar: çağıran yutar.
 */
export async function rgSayfasiYaz(db: D1Database, gun: string, mukerrer: number | null, parca: KaynakSonucu, simdi: Date): Promise<boolean> {
  const sayfa = sayfaCoz(gun, mukerrer, parca, simdi);
  return sayfa !== null && (await kaydet(db, gun, mukerrer ?? 0, sayfa, simdi)) === "yazildi";
}

// --- sorgu --------------------------------------------------------------------------------------------------------------------

export type RgSorusu = { ad: string; tur: "yonetmelik" | "teblig"; x: string; bugun: string };
/** `temiz`: X'ten düne her güne bakıldı ve uyaracak kalem yok. `metin`: nota yazılacak söz. */
export type RgDurumu = { temiz: boolean; metin: string };

type Satir = { t: "g" | "k"; gun: string; mukerrer: number; sira: number; baslik: string };

const kalemYaz = (k: Satir): string => `${rgUri(k.gun, k.mukerrer === 0 ? null : k.mukerrer, k.sira)} «${k.baslik.length > NOT_BASLIK_AZAMI ? `${k.baslik.slice(0, NOT_BASLIK_AZAMI)}…` : k.baslik}»`;
const kalemListesi = (l: readonly Satir[]): string => `${l.slice(0, YAZILAN_KALEM_AZAMI).map(kalemYaz).join("; ")}${l.length > YAZILAN_KALEM_AZAMI ? ` (ve ${l.length - YAZILAN_KALEM_AZAMI} kalem daha)` : ""}`;

/**
 * `x`: metne işlenmiş son değişikliğin (ya da ilk yayımın) günü. Tek sorgu. `null`: söylenecek bir şey yok (dönemin hiçbir gününe bakılmamış ya da dönem henüz bitmemiş): bugünkü not kalır.
 * X GÜNÜ de bakılmış olmalıdır: aynı gün ikinci bir değişiklik yayımlanmış olabilir. O gündeki TEK uyaran kalem, yürürlükten kaldırma değilse, metne işlenmiş olanın kendisi sayılır.
 */
export async function rgDurumu(db: D1Database, { ad, tur, x, bugun }: RgSorusu): Promise<RgDurumu | null> {
  const dun = gunEkle(bugun, -1);
  if (x > dun) return null;
  // Ön süzgeç: adın en uzun sözcüklerinin başı ya da toplu değişiklik sözü; boşluksuz biçimde (`işyeri` ile `iş yeri` aynı satırı getirsin).
  const BITISIK = "replace(duz, ' ', '')";
  const govde = adGovdesi(ad);
  const parcalar = [...new Set(govde.filter((g) => !DOLGU.has(g)).sort((a, b) => b.length - a.length).slice(0, 6).map((g) => `%${g.slice(0, 4)}%`))];
  if (parcalar.length === 0) parcalar.push("%");
  const kosul = [...parcalar.map((_, i) => `${BITISIK} LIKE ?${i + 3}`), ...["%bazi%", "%diger%", "%cesitli%", "%muhtelif%", "%yonetmelikler%", "%tebligler%", "%adinin%", "%isminin%", "%addegisikligi%"].map((p) => `${BITISIK} LIKE '${p}'`), `length(baslik) >= ${KESIK_BOY}`];
  const { results } = await db
    .prepare(
      "SELECT 'g' AS t, gun, 0 AS mukerrer, 0 AS sira, '' AS baslik FROM rg_sayfa WHERE gun BETWEEN ?1 AND ?2 GROUP BY gun HAVING SUM(mukerrer = 0) = 1 AND SUM(durum = 'eksik' OR substr(okundu, 1, 10) <= gun) = 0 " +
        `UNION ALL SELECT * FROM (SELECT 'k' AS t, gun, mukerrer, sira, baslik FROM rg_baslik WHERE gun BETWEEN ?1 AND ?2 AND (${kosul.join(" OR ")}) ORDER BY gun DESC, mukerrer, sira LIMIT ${ADAY_AZAMI + 1})`,
    )
    .bind(x, dun, ...parcalar)
    .all<Satir>();

  const bakilan = new Set(results.filter((s) => s.t === "g").map((s) => s.gun));
  const bakilmayan: string[] = [];
  for (let gun = x; gun <= dun; gun = gunEkle(gun, 1)) if (!bakilan.has(gun)) bakilmayan.push(gun);

  const satirlar = results.filter((s) => s.t === "k").sort((a, b) => a.gun.localeCompare(b.gun) || a.mukerrer - b.mukerrer || a.sira - b.sira);
  const tasti = satirlar.length > ADAY_AZAMI;
  const siniflar = new Map(satirlar.map((k) => [k, rgSinifla(ad, tur, k.baslik)]));
  // X günündeki TEK uyaran kalem, adı tam taşıyor, toplu değil ve kaldırmıyorsa metne işlenenin kendisidir.
  const xGunu = satirlar.filter((k) => k.gun === x && siniflar.get(k) !== null);
  const [tek] = xGunu;
  if (xGunu.length === 1 && siniflar.get(tek!) === "tam" && !topluMu(tek!.baslik, tur) && !KALDIRMA_SOZU.test(rgDuz(tek!.baslik))) siniflar.set(tek!, null);
  const anan = satirlar.filter((k) => siniflar.get(k) === "tam" || siniflar.get(k) === "benzer");
  const toplu = satirlar.filter((k) => siniflar.get(k) === "toplu");
  const dizi = satirlar.filter((k) => siniflar.get(k) === "dizi").reverse(); // en yenisi başta
  const uyaran = anan.length + toplu.length + dizi.length;

  const temiz = bakilmayan.length === 0 && uyaran === 0 && !tasti;
  if (temiz) {
    return {
      temiz,
      metin: `${gunYaz(x)} gününden sonra ${gunYaz(dun)} gününe kadarki bütün Resmî Gazete listelerine bakıldı, adı bu mevzuatı anan değişiklik yok (yalnız başlıklara bakıldı: başka adlı bir düzenlemenin maddesiyle ya da eski adıyla yapılan değişiklik görünmez; bugünkü sayı dahil değil)`,
    };
  }
  if (bakilan.size === 0 && uyaran === 0) return null;
  const sozler: string[] = [];
  if (anan.length > 0) sozler.push(`${gunYaz(x)} gününden bu yana Resmî Gazete'de adı bu mevzuatı anan kalem var, metne işlenmemiş olabilir; kalemi okuyun: ${kalemListesi(anan)}`);
  if (toplu.length > 0) sozler.push(`adı mevzuat söylemeyen toplu değişiklik var, bu mevzuatı da değiştirmiş olabilir; kalemi okuyun: ${kalemListesi(toplu)}`);
  if (dizi.length > 0) {
    const ad_ = tur === "teblig" ? "tebliğ" : "yönetmelik";
    const kalan = dizi.length - YAZILAN_KALEM_AZAMI;
    sozler.push(`aynı dizide sonradan ${dizi.length} ${ad_} yayımlandı, bu ${ad_ === "tebliğ" ? "tebliği" : "yönetmeliği"} de değiştirmiş olabilir; en yenileri: ${dizi.slice(0, YAZILAN_KALEM_AZAMI).map(kalemYaz).join("; ")}${kalan > 0 ? ` (ve ${kalan} ${ad_} daha)` : ""}`);
  }
  if (tasti) sozler.push("dönemdeki kalemlerin hepsine bakılamadı");
  if (bakilmayan.length > 0) {
    const [ilk, son] = [bakilmayan[0]!, bakilmayan.at(-1)!];
    const kesintisiz = son < dun ? `${gunYaz(gunEkle(son, 1))}–${gunYaz(dun)} listelerine kesintisiz bakıldı; ` : "";
    sozler.push(`${kesintisiz}${gunYaz(ilk)}–${gunYaz(son)} arasında bakılmamış ${bakilmayan.length} gün var: o aralığı Resmî Gazete'de arayın`);
  }
  return { temiz, metin: sozler.join(". ") };
}

// --- geriye doldurma ----------------------------------------------------------------------------------------------------------

export type RgDoldurmaSecenekleri = {
  manifestler: FederasyonManifestleri;
  bekci?: FederasyonBaglami["bekci"];
  simdi?: () => number;
  /** Bu andan sonra yeni istek atılmaz (ms). */
  bitis?: number;
  gecelik?: number;
  /** Önceki uyanışın sonundaki art arda hata sayısı. */
  ardisik?: number;
  /** Bu gece istenip yazılamamış sayfalar (`gun/mukerrer`): yeniden istenmez. */
  atla?: ReadonlySet<string>;
};
export type RgDoldurmaSonucu = { istek: number; durdu: "engel" | "kaynak_hatasi" | "sure" | "kota" | null; ardisik: number; atlanan: string[] };

/** Sitenin bizi durdurduğunu söyleyen yanıtlar. */
const ENGEL = /^(?:http_4(?:03|18|28|29)|hiz_siniri|insan_dogrulamasi|tls)$/;
const ICERIK_HATASI: ReadonlySet<string> = new Set(["ayristirma", "ayristirma_kaymasi", "indeks_yok", "pdf_donusturulemedi"]);

type DizinSatiri = { gun: string; mukerrer: number; durum: string; kalem: number | null; okundu: string };
type Hedef = { gun: string; mukerrer: number | null };

/**
 * Dizinde olmayan en yeni günden `RG_GERI_DOLDURMA_ILK_GUN`e doğru, gecede `gecelik` sayfa (mükerrerler dahil), sırayla; hız kaynağın kovasınındır (bekçi). İlk engel işaretinde ya da art arda iki
 * hatada o gece durur. `gecelik` 0 ise D1'e de siteye de dokunmaz.
 */
export async function rgGeriDoldur(env: Env, o: RgDoldurmaSecenekleri): Promise<RgDoldurmaSonucu> {
  const sonuc: RgDoldurmaSonucu = { istek: 0, durdu: null, ardisik: o.ardisik ?? 0, atlanan: [] };
  const gecelik = o.gecelik ?? rgGeceligi(env.RG_GERI_DOLDURMA_GECELIK);
  const kaynak = Object.hasOwn(o.manifestler.kaynaklar, "resmi_gazete") ? o.manifestler.kaynaklar["resmi_gazete"]! : undefined;
  if (gecelik <= 0 || kaynak?.durum !== "aktif") return sonuc;
  const saat = o.simdi ?? Date.now;
  const bitis = o.bitis ?? saat() + 600_000;
  const ctx: FederasyonBaglami = { env, manifestler: o.manifestler, ...(o.bekci === undefined ? {} : { bekci: o.bekci }) };
  const db = env.ARSIV_SICAK;
  const bugun = istanbulZamani(new Date(saat())).slice(0, 10);
  const { results } = await db.prepare("SELECT gun, mukerrer, durum, kalem, okundu FROM rg_sayfa WHERE gun >= ?1").bind(RG_GERI_DOLDURMA_ILK_GUN).all<DizinSatiri>();
  const dizin = new Map(results.map((s) => [`${s.gun}/${s.mukerrer}`, s]));
  const gerekli = (gun: string, mukerrer: number): boolean => {
    if (o.atla?.has(`${gun}/${mukerrer}`) === true) return false;
    const s = dizin.get(`${gun}/${mukerrer}`);
    if (s === undefined || s.kalem === null) return true;
    return s.okundu.slice(0, 10) <= gun || (s.durum === "eksik" && gunFarki(s.okundu.slice(0, 10), bugun) >= EKSIK_YENILEME_GUNU);
  };
  const mukerrerleri = new Map<string, number[]>();
  for (const s of results) if (s.mukerrer > 0) mukerrerleri.set(s.gun, [...(mukerrerleri.get(s.gun) ?? []), s.mukerrer]);

  let gun = gunEkle(bugun, -1);
  const sirada: Hedef[] = [];
  while (sonuc.istek < gecelik) {
    while (sirada.length === 0 && gun >= RG_GERI_DOLDURMA_ILK_GUN) {
      if (gerekli(gun, 0)) sirada.push({ gun, mukerrer: null });
      for (const n of mukerrerleri.get(gun) ?? []) if (gerekli(gun, n)) sirada.push({ gun, mukerrer: n });
      gun = gunEkle(gun, -1);
    }
    const hedef = sirada.shift();
    if (hedef === undefined) break;
    if (saat() >= bitis) return { ...sonuc, durdu: "sure" };
    const govde = { gun: hedef.gun, ...(hedef.mukerrer === null ? {} : { mukerrer: hedef.mukerrer }) };
    const anahtar = await cagriAnahtari("resmi_gazete", "fihrist", govde);
    sonuc.istek++;
    const r = await butceyle<CagriSonucu>({}, () => bekciCagir(ctx, kaynak.kova, { kaynak: "resmi_gazete", islem: "fihrist", govde, anahtar }), ISTEK_SURE_AZAMI_MS, () => ({ tamam: false, sebep: "zaman_asimi" }));
    const simdi = new Date(saat());
    let parca: KaynakSonucu;
    if (r.tamam) {
      const arama = AramaSonucu.safeParse(r.veri);
      parca = arama.success
        ? { kaynak: "resmi_gazete", tamam: true, ogeler: arama.data.ogeler, toplam: arama.data.toplam, uyarilar: arama.data.uyarilar, ...(arama.data.okunamayan_satir === undefined ? {} : { okunamayan_satir: arama.data.okunamayan_satir }) }
        : { kaynak: "resmi_gazete", tamam: false, sebep: "ayristirma" };
    } else {
      parca = { kaynak: "resmi_gazete", tamam: false, sebep: r.sebep, ...(r.ayrinti === undefined ? {} : { ayrinti: r.ayrinti }) };
    }
    let sayfa = sayfaCoz(hedef.gun, hedef.mukerrer, parca, simdi);
    let hatali = false;
    if (sayfa === null && !parca.tamam && parca.sebep !== "http_404") {
      if (ENGEL.test(parca.sebep)) return { ...sonuc, durdu: "engel" };
      hatali = true;
      // Sayfanın içeriği okunamadı: «eksik» yazılır ki her gece yeniden istenmesin.
      if (ICERIK_HATASI.has(parca.sebep)) sayfa = { durum: "eksik", kalemler: [], mukerrerler: [] };
    }
    if (sayfa !== null) {
      if ((await kaydet(db, hedef.gun, hedef.mukerrer ?? 0, sayfa, simdi)) === "kota") return { ...sonuc, durdu: "kota" };
      sirada.unshift(...sayfa.mukerrerler.filter((n) => gerekli(hedef.gun, n) && !sirada.some((s) => s.gun === hedef.gun && s.mukerrer === n)).map((n) => ({ gun: hedef.gun, mukerrer: n })));
    }
    else sonuc.atlanan.push(`${hedef.gun}/${hedef.mukerrer ?? 0}`);
    sonuc.ardisik = hatali ? sonuc.ardisik + 1 : 0;
    if (sonuc.ardisik >= 2) return { ...sonuc, durdu: "kaynak_hatasi" };
  }
  return sonuc;
}

// --- geceye yayma -----------------------------------------------------------------------------------------------------------

/** Gece sayacı (`is_durumu`). `gece`: pencerenin başladığı UTC günü; `durdu` doluysa o gece bir daha istek atılmaz. */
const DOLDURMA_ADI = "rg:geri_doldurma";
type GeceDurumu = { gece: string; istek: number; durdu: string | null; ardisik: number; atla: string[] };
/** Bir uyanışın yeni istek atabildiği süre: sonraki uyanış on dakika sonradır. */
const UYANIS_SURE_AZAMI_MS = 300_000;

/**
 * Doldurmanın çalıştığı UTC saatleri: 19.00–23.59 ve 02.00–04.59. Dışarıda bırakılanlar: gece takibi ve nöbet (`30 0`, en çok 15 dakika; 00 ve 01 bütünüyle), günlük kanarya (`17 6`), gündüz canlı kullanım.
 * Proje aboneliği bildirim Worker'ı (`10 4,10,16,20`) gazeteyi aynı kovadan okur: 04 ve 20'nin ilk yarım saati de atlanır. Doktrin toplaması (`50 2`) Resmî Gazete kovasını kullanmaz.
 */
export function rgDoldurmaSaatiMi(an: number): boolean {
  const t = new Date(an);
  const saat = t.getUTCHours();
  if (!(saat >= 19 || (saat >= 2 && saat <= 4))) return false;
  return !((saat === 4 || saat === 20) && t.getUTCMinutes() < 30);
}

function geceDurumuCoz(json: string | undefined, gece: string): GeceDurumu {
  const bos: GeceDurumu = { gece, istek: 0, durdu: null, ardisik: 0, atla: [] };
  if (json === undefined) return bos;
  try {
    const k = JSON.parse(json) as Partial<GeceDurumu>;
    return k.gece === gece && Number.isInteger(k.istek) ? { ...bos, ...k } : bos;
  } catch {
    return bos;
  }
}

/**
 * On dakikalık cron'un bir uyanışı: saat penceresinde, o gecenin kalanından en çok `RG_GERI_DOLDURMA_PARTI` sayfa. Engel, art arda iki kaynak hatası ya da D1 kotası gecenin tamamını durdurur.
 * İstekler atılmadan ÖNCE sayaca yazılır: yarıda kesilen uyanış gecelik sınırı aştırmaz. `gecelik` 0 ise D1'e ve siteye dokunmaz. D1 hatası fırlar: çağıran yutar.
 */
export async function rgGeriDoldurmaUyanisi(env: Env, o: Omit<RgDoldurmaSecenekleri, "ardisik" | "atla" | "bitis">): Promise<void> {
  const gecelik = o.gecelik ?? rgGeceligi(env.RG_GERI_DOLDURMA_GECELIK);
  if (gecelik <= 0) return;
  const saat = o.simdi ?? Date.now;
  const an = saat();
  if (!rgDoldurmaSaatiMi(an)) return;
  const db = env.ARSIV_SICAK;
  const gece = new Date(an - 43_200_000).toISOString().slice(0, 10);
  const satir = await db.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(DOLDURMA_ADI).first<{ deger_json: string }>();
  const durum = geceDurumuCoz(satir?.deger_json, gece);
  if (durum.durdu !== null || durum.istek >= gecelik) return;
  const parti = Math.min(RG_GERI_DOLDURMA_PARTI, gecelik - durum.istek);
  const yaz = (d: GeceDurumu) =>
    db
      .prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme")
      .bind(DOLDURMA_ADI, JSON.stringify(d), new Date(saat()).toISOString())
      .run();
  await yaz({ ...durum, istek: durum.istek + parti });
  const r = await rgGeriDoldur(env, { ...o, gecelik: parti, ardisik: durum.ardisik, atla: new Set(durum.atla), bitis: an + UYANIS_SURE_AZAMI_MS });
  // Okunacak sayfa kalmadıysa o gece dizin bir daha taranmaz.
  const durdu = r.durdu === "sure" ? null : (r.durdu ?? (r.istek === 0 ? "bitti" : null));
  await yaz({ gece, istek: durum.istek + r.istek, durdu, ardisik: r.ardisik, atla: [...durum.atla, ...r.atlanan] });
  await kotaEkle(db, "d1_yazilan_satir", 4, new Date(saat()));
}
