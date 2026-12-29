// Değişiklik kanununun kendisi (tur 38). Bedesten yalnız başka kanunları değiştiren kanunları taşımaz; metinleri Resmî Gazete'dedir. Burası yayım gününü arşivden bulur, fihristte kalemi seçer, kanunun KENDİ
// maddesini ayırır ve değişen maddenin geçiş hükmü notunu yazar. Ayrı derlenen geçmiş modülündedir (`araclar/tarihce-modulu.ts`): zod ve arşiv katmanı buraya girmez.
//
// EN AĞIR HATA yanlış kanunu ya da başka kanuna eklenen maddeyi vermektir: yalnız «<no> » ile başlayan kanun başlığı kabul edilir, tırnak içindeki başlık madde sayılmaz, kuşkuda metin verilmez.

import { maddeNoCoz, maddeNoYaz, sorgudakiMaddeler, yurutmeSonu } from "../araclar/madde-ayikla";
import type { ArsivBaglami } from "../arsiv/baglam";
import type { KaynakSonucu, RGKalemi, Sebep } from "../tipler";
import { trKucuk } from "../turkce";
import { degisiklikNotlari } from "./degisiklik-notu";
import { kanunuOku } from "./tarihce-oku";

/** Bir çağrıda en çok bu kadar MÜKERRER fihristi okunur (asıl sayının fihristinden sonra, yalnız kalem onda yoksa). */
export const MUKERRER_FIHRIST_AZAMI = 1;
/** Kanun numaraları bunun altındadır; büyük sayı tebliğ, yönetmelik ya da Cumhurbaşkanı kararıdır. */
const KANUN_NO_SINIRI = 8000;
/** Numarayı değiştiren diye anan en çok bu kadar kanunun çizelgesine bakılır; numarayı başka anlamda ananlarla birlikte en çok `OKUNAN_KANUN_AZAMI` kanun okunur. */
const BAKILAN_KANUN_AZAMI = 3;
const OKUNAN_KANUN_AZAMI = 6;
/** Yayım kabulden en çok bu kadar gün sonradır (Cumhurbaşkanı 15 gün içinde yayımlar); daha uzak gün ileri tarihli yürürlüktür. */
const YAYIM_AZAMI_GUN = 20;
/** `sorgu`yla seçilen maddelerin toplam boyu. */
const SECIM_AZAMI = 24_000;
const NOT_AY = 36;

/** `acilamadi`: arşiv bu kanunu anıyor ama metni bulunamadı. `null`: arşiv numarayı anmıyor. `not`: yanıta yazılacak söz. */
export type Engel = { kaynak: "arsiv" | "resmi_gazete"; islem: string; sebep: Sebep };
export type Bulgu = { tur: "bulundu"; kalem: RGKalemi; not: string } | ({ tur: "acilamadi"; not: string } & Engel) | null;
export type Fihrist = (parametreler: { gun: string; mukerrer?: number }) => Promise<KaynakSonucu>;

const gunEkle = (gun: string, n: number): string => new Date(Date.parse(`${gun}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const gunKisa = (gun: string): string => gun.split("-").reverse().map(Number).join("/");

/** Başlık numarayla başlar ve bir kanunun adıdır (`7589 sayılı … Karar (Karar Sayısı: …)` değildir). */
const kanunBasligiMi = (baslik: string, no: string): boolean => baslik.startsWith(`${no} `) && !baslik.startsWith(`${no} sayılı`) && /Kanunu?(?:\s*(?:\(\*+\)|\(\d{1,2}\)|\[\d{1,3}\]|\*+|\.))*$/.test(baslik.trim());

/** Saklı kayıt biçimi tutmuyorsa yok sayılır: kayıt süresizdir, bozuğu numarayı kalıcı kırardı. */
function saklananKalem(metin: string, no: string): RGKalemi | null {
  try {
    const k = JSON.parse(metin) as Partial<RGKalemi> | null;
    const dolu = [k?.kimlik, k?.tarih, k?.baslik, k?.url, k?.resmi_link].every((a) => typeof a === "string" && a !== "");
    return k?.tip === "rg" && dolu && typeof k.sira === "number" && kanunBasligiMi(k.baslik!, no) ? (k as RGKalemi) : null;
  } catch {
    return null;
  }
}

/** Eşleme değişmez bilgidir: süresiz saklanır. */
const anahtar = (no: string): string => `d:v1:${no}`;

const bulundu = (no: string, kalem: RGKalemi): Bulgu => ({
  tur: "bulundu",
  kalem,
  not: `${no} ${/Değişiklik/i.test(kalem.baslik) ? "yalnız başka kanunları değiştirdiği için " : ""}Bedesten'de yok; metin Resmî Gazete'den (${gunKisa(kalem.tarih)}), yayım günündeki hâlidir: sonradan değişmiş olabilir`,
});

function acilamadi(no: string, neden: string, kabul: string | null, engel: Engel): Bulgu {
  // `resmi_gazete_ara` aralığı uçlar dahil en çok 14 gündür.
  const aralik = kabul === null ? "tarih_bas, tarih_bit: kabulden sonraki günler" : `tarih_bas: "${gunEkle(kabul, 1)}", tarih_bit: "${gunEkle(kabul, 14)}"`;
  return { tur: "acilamadi", ...engel, not: `${no} sayılı Kanun yalnız başka kanunları değiştiriyor olabilir; Resmî Gazete'den açılamadı: ${neden}. resmi_gazete_ara(${aralik}) ile «${no} …» başlıklı kalemi bulun` };
}

export async function degisiklikKanunu({ ab, kv, no, fihrist }: { ab: ArsivBaglami | null; kv: KVNamespace; no: string; fihrist: Fihrist }): Promise<Bulgu> {
  if (!/^\d+$/.test(no) || Number(no) >= KANUN_NO_SINIRI) return null;
  const sakli = await kv.get(anahtar(no)).catch(() => null);
  const eslesen = sakli === null ? null : saklananKalem(sakli, no);
  if (eslesen !== null) return bulundu(no, eslesen);
  if (ab === null) return null;

  let kabul: string | null = null;
  const adaylar = new Set<string>();
  const arsivde = (sebep: Sebep): Engel => ({ kaynak: "arsiv", islem: "yayim_gunu", sebep });
  try {
    // Tek sorgu, FTS dizininden: metninde numarayı anan arşiv kanunları (değişiklik notu «16/7/2026-7589/18» ayrı sözcüklere bölünür).
    const { results } = await ab.env.ARSIV_SICAK.prepare(
      "SELECT DISTINCT json_extract(b.kunye_json, '$.mevzuat_no') AS no FROM parca_fts JOIN parca p ON p.rowid = parca_fts.rowid JOIN belge b ON b.kimlik = p.belge_kimlik WHERE parca_fts MATCH ?1 AND b.tur = 'mevzuat' LIMIT 20",
    )
      .bind(`"${no}"`)
      .all<{ no: string | null }>();
    let [okunan, bakilan] = [0, 0];
    for (const baska of results.flatMap((r) => (r.no === null || r.no === no ? [] : [r.no]))) {
      if (bakilan >= BAKILAN_KANUN_AZAMI || okunan >= OKUNAN_KANUN_AZAMI) break;
      const kanun = await kanunuOku(ab, baska);
      if (kanun === null) continue;
      okunan++;
      const kayitlar = kanun.tarihce.kayitlar.filter((k) => k.degistiren.tur === "kanun" && k.degistiren.no === no);
      if (kayitlar.length === 0) continue; // numara metinde başka anlamda geçiyor
      bakilan++;
      kabul ??= kayitlar.find((k) => k.gunTuru === "kabul")?.tarih ?? null;
      for (const k of kayitlar) for (const y of k.yururluk) if (y.gun !== null) adaylar.add(y.gun);
    }
    if (bakilan === 0) return null;
  } catch {
    return acilamadi(no, "yayım günü için arşive bakılamadı", kabul, arsivde("ayristirma"));
  }
  // Yayım günü, bakılan kanunların hepsindeki EN KÜÇÜK yürürlük günüdür; yalnız o günün fihristi okunur.
  const alt = kabul;
  const [gun, ...obur] = [...adaylar].filter((g) => alt === null || (g > alt && g <= gunEkle(alt, YAYIM_AZAMI_GUN))).sort();
  if (gun === undefined) return acilamadi(no, "yayım günü arşivdeki yürürlük çizelgelerinden bulunamadı", kabul, arsivde("indeks_yok"));

  const yayim = gunKisa(gun);
  const okunan: Extract<KaynakSonucu, { tamam: true }>[] = [];
  const bul = async (mukerrer?: number): Promise<RGKalemi | Sebep | undefined> => {
    const p = await fihrist(mukerrer === undefined ? { gun } : { gun, mukerrer });
    if (!p.tamam) return p.sebep;
    okunan.push(p);
    return p.ogeler.find((o): o is RGKalemi => o.tip === "rg" && o.sira > 0 && kanunBasligiMi(o.baslik, no));
  };
  let sonuc = await bul();
  const sayilar = (okunan[0]?.uyarilar ?? []).flatMap((u) => (u.startsWith("mukerrer_sayi_var:") ? [Number(u.slice("mukerrer_sayi_var:".length))] : []));
  if (sonuc === undefined) for (const n of sayilar.slice(0, MUKERRER_FIHRIST_AZAMI)) sonuc = await bul(n);
  if (typeof sonuc === "object") {
    await kv.put(anahtar(no), JSON.stringify(sonuc)).catch(() => undefined);
    return bulundu(no, sonuc);
  }
  const eksik = sayilar.length > MUKERRER_FIHRIST_AZAMI || okunan.some((p) => p.okunamayan_satir !== undefined || p.toplam > p.ogeler.length);
  const neden =
    sonuc === undefined
      ? `${yayim} Resmî Gazete fihristinde «${no} …» başlıklı kanun ${eksik ? "görülemedi (bazı sayı ya da satırlar okunmadı)" : "yok"}`
      : `${yayim} Resmî Gazete fihristine bakılamadı (${sonuc})`;
  const obursoz = obur.length === 0 ? "" : `; öbür aday günler: ${obur.map(gunKisa).join(", ")}`;
  return acilamadi(no, `${neden}${obursoz}`, kabul, { kaynak: "resmi_gazete", islem: "fihrist", sebep: sonuc ?? "indeks_yok" });
}

// --- kanunun kendi maddeleri ------------------------------------------------------------------------------------------------

/** Tırnaklar ve madde başlıkları, metin sırasıyla. 1: önek, 2: «Madde» sözü, 3: numara; 4: numarası okunmayan ya da öneki tanınmayan geçici madde sözü. Küçük harfli «geçici madde» cümle içidir, başlık sayılmaz. */
const SOZ = /[“„«”»"]|’’|(?:(GEÇİCİ|Geçici|EK|Ek)[ \t\u00a0]+)?(MADDE|Madde)[ \t\u00a0]*(\d{1,3})[ \t\u00a0]*[-–—‒‐‑−\u00ad]|(GEÇİCİ|GEÇICI|Geçici|MUVAKKAT|Muvakkat)[ \t\u00a0]+(?:MADDE|Madde)/g;
/** Satır ortasındaki başlık yalnız cümle ya da alıntı bittikten sonra ve büyük harflidir. */
const ONCESI = /[.;:”»’)]\s+$/;
/** Başlığın öncesine en çok bu kadar karakter bakılır: süre metnin boyuyla doğrusal kalır. */
const ONCESI_AZAMI = 40;
/** Sırada en çok bu kadar numara atlanırsa (ve beklenen numara ileride geçmiyorsa) sonraki başlık yine maddedir: arası tanınmamış demektir. */
const ATLAMA_AZAMI = 3;

/**
 * Kanunun kendi maddeleri: tırnak dışında başlayan ve sırası gelen (1, 2, 3 …; geçici ve ek ayrı sayılır) başlıklar. `acik`: kapanmayan tırnak var: son maddenin nerede bittiği ve sonrasında ne olduğu bilinmez,
 * son madde listeye alınmaz. `dengeli` değilse (açık ya da fazla tırnak, atlanan numara) listede olmayan madde için «yok» denemez. `geciciKusku`: tırnak dışında maddeye dönüşmemiş bir geçici madde sözü var.
 *
 * BİLİNEN SINIR: tırnaksız (ya da açılışı düşmüş) alıntıdaki yabancı madde kanunun sırasına tam oturuyorsa kendi maddesinden ayırt edilemez.
 */
export function kendiMaddeleri(metin: string): { maddeler: { ad: string; metin: string }[]; dengeli: boolean; acik: boolean; geciciKusku: boolean } {
  const adaylar: { onek: string; no: number; bas: number }[] = [];
  let derinlik = 0;
  let duzTirnak = false;
  let kusur = false;
  let geciciKusku = false;
  for (const m of metin.matchAll(SOZ)) {
    const [soz] = m;
    if (m[3] === undefined && m[4] === undefined) {
      if (soz === '"') duzTirnak = !duzTirnak;
      else if (soz === "“" || soz === "„" || soz === "«") derinlik++;
      else if (derinlik > 0) derinlik--;
      else if (soz !== "’’") kusur = true; // açılışı olmayan tırnak
      continue;
    }
    if (derinlik > 0 || duzTirnak) continue;
    if (m[4] !== undefined) {
      geciciKusku = true;
      continue;
    }
    const onceki = metin.slice(Math.max(0, m.index - ONCESI_AZAMI), m.index);
    const satirSonu = onceki.lastIndexOf("\n");
    const basta = onceki.slice(satirSonu + 1).trim() === ""; // bakılan yerin tamamı boşluksa uzun girintidir
    const onek = m[1] === undefined ? "" : trKucuk(m[1]);
    if (!basta && !(m[2] === "MADDE" && ONCESI.test(onceki))) {
      if (onek === "geçici") geciciKusku = true;
      continue;
    }
    adaylar.push({ onek, no: Number(m[3]), bas: basta ? m.index - (onceki.length - satirSonu - 1) : m.index });
  }

  const sonYeri = new Map(adaylar.map((a, i) => [`${a.onek} ${a.no}`, i]));
  const sira = new Map<string, number>();
  const baslar: { ad: string; bas: number }[] = [];
  for (const [i, { onek, no, bas }] of adaylar.entries()) {
    const beklenen = (sira.get(onek) ?? 0) + 1;
    if (no !== beklenen) {
      if (no > beklenen) kusur = true;
      // Beklenen numara ileride duruyorsa atlayan başlık yabancıdır.
      if (no < beklenen || no > beklenen + ATLAMA_AZAMI || (sonYeri.get(`${onek} ${beklenen}`) ?? -1) > i) {
        if (onek === "geçici" && no > beklenen) geciciKusku = true;
        continue;
      }
    }
    sira.set(onek, no);
    baslar.push({ ad: `${onek === "" ? "" : `${onek} `}${no}`, bas });
  }
  const acik = derinlik > 0 || duzTirnak;
  const maddeler = baslar.map(({ ad, bas }, i) => {
    const son = baslar[i + 1]?.bas ?? metin.length;
    return { ad, metin: metin.slice(bas, yurutmeSonu(metin, bas, son) ?? son).trim() };
  });
  return { maddeler: acik ? maddeler.slice(0, -1) : maddeler, dengeli: !acik && !kusur, acik, geciciKusku };
}

export type Secim = { tur: "metin"; metin: string; maddeler: string[] | null; notlar: string[]; belirsiz: boolean } | { tur: "yok"; kanitli: boolean; not: string };

function kapsamSozu(maddeler: readonly { ad: string }[]): string {
  const duz = maddeler.filter((m) => !m.ad.includes(" "));
  const obur = maddeler.filter((m) => m.ad.includes(" ")).map((m) => m.ad);
  return `kanunun kendi maddeleri 1–${duz.length}${obur.length === 0 ? "" : ` ve ${obur.join(", ")}`}`;
}

const AYRILAMADI = "kanunun maddeleri güvenle ayrılamadı (tırnaklar ya da başlıklar okunamadı): yok demek değildir, metni mevzuat_getir(tr_uri) ile madde ve sorgu yazmadan bölüm bölüm okuyun";
const EKSIK_OLABILIR = "maddeler güvenle ayrılamadı: sınırlar kesin değil, sonuç eksik olabilir; metni madde ve sorgu yazmadan bölüm bölüm okuyarak doğrulayın";

/** `madde` ya da `sorgu` ile istenen kısım, metnin bütününden. */
export function degisiklikMetni(metin: string, { madde, sorgu }: { madde?: string | undefined; sorgu?: string | undefined }): Secim {
  const { maddeler, dengeli, acik, geciciKusku } = kendiMaddeleri(metin);
  const sec = (l: readonly { ad: string; metin: string }[], notlar: string[] = []): Secim => ({
    tur: "metin",
    metin: l.map((m) => m.metin).join("\n\n"),
    maddeler: l.map((m) => m.ad),
    notlar: dengeli ? notlar : [...notlar, EKSIK_OLABILIR],
    belirsiz: !dengeli,
  });
  const ayrilamadi: Secim = { tur: "yok", kanitli: false, not: AYRILAMADI };
  if (madde !== undefined) {
    const hedef = maddeNoCoz(madde);
    const bulunan = hedef === null ? undefined : maddeler.find((m) => m.ad === maddeNoYaz(hedef));
    if (bulunan !== undefined) return sec([bulunan]);
    if (!dengeli || maddeler.length === 0 || (geciciKusku && hedef?.onek === "geçici")) return ayrilamadi;
    return { tur: "yok", kanitli: true, not: `madde ${madde} yok: ${kapsamSozu(maddeler)}; başka kanuna eklediği maddeler bunların metnindedir, sorgu ile arayın` };
  }
  const soru = trKucuk(sorgu ?? "");
  if (maddeler.length === 0) return { tur: "metin", metin, maddeler: null, notlar: [AYRILAMADI], belirsiz: true };
  if (/ge[çc]ici\s+madde/u.test(soru)) {
    const anilan = sorgudakiMaddeler(soru).maddeler.map(maddeNoYaz);
    const hepsi = maddeler.filter((m) => m.ad.startsWith("geçici "));
    const gecici = hepsi.filter((m) => anilan.length === 0 || anilan.includes(m.ad));
    // Kapanmayan tırnağın ardında başka geçici madde olabilir: yarım liste verilmez.
    if (acik || ((!dengeli || geciciKusku) && gecici.length === 0)) return ayrilamadi;
    if (gecici.length > 0) {
      const s = sec(gecici);
      return geciciKusku && dengeli && s.tur === "metin" ? { ...s, notlar: [...s.notlar, EKSIK_OLABILIR], belirsiz: true } : s;
    }
    if (hepsi.length === 0) {
      const duz = maddeler.filter((m) => !m.ad.includes(" "));
      const yururluk = duz.findLast((m) => /yürürlüğe\s+gir/u.test(trKucuk(m.metin)));
      const verilen = yururluk ?? duz.at(-1);
      if (verilen !== undefined) return sec([verilen], [`bu kanunun geçici maddesi yok; ${yururluk === undefined ? "son maddesi" : "yürürlük maddesi"}: m.${verilen.ad}`]);
    }
  }
  const sozler = [...new Set(soru.split(/[^\p{L}\p{N}]+/u).filter((s) => s.length >= 3))];
  const puanli = maddeler.map((m, i) => ({ ...m, i, puan: sozler.filter((s) => trKucuk(m.metin).includes(s)).length })).filter((m) => m.puan > 0);
  if (puanli.length === 0) {
    return dengeli ? { tur: "yok", kanitli: true, not: `sorgu kanunun maddelerinde geçmiyor; ${kapsamSozu(maddeler)}` } : ayrilamadi;
  }
  let boy = 0;
  const secilen = puanli.toSorted((a, b) => b.puan - a.puan || a.i - b.i).filter((m, i) => (boy += m.metin.length) <= SECIM_AZAMI || i === 0);
  return sec(secilen.sort((a, b) => a.i - b.i), secilen.length < puanli.length ? [`sorgu ${puanli.length} maddede geçiyor, ${secilen.length} tanesi verildi`] : []);
}

// --- geçiş hükmü notu -------------------------------------------------------------------------------------------------------

/** Maddenin son 36 ayda kanunla değiştiğini söyleyen notlarından tek satır (en yeni iki kanun); yoksa `null`. Anayasa Mahkemesi iptali yazılmaz: yürürlüğü dipnotundadır. */
export function gecisNotu(maddeMetni: string, bugun: string): string | null {
  const sinir = new Date(Date.parse(`${bugun}T00:00:00Z`));
  sinir.setUTCMonth(sinir.getUTCMonth() - NOT_AY);
  const alt = sinir.toISOString().slice(0, 10);
  const kanunlar = new Map<string, string>(); // notlar yeni tarih öncedir
  for (const n of degisiklikNotlari(maddeMetni, maddeMetni)) {
    if (kanunlar.size < 2 && n.tur !== "iptal" && n.kanun_no !== null && /^\d+$/.test(n.kanun_no) && n.tarih >= alt && !kanunlar.has(n.kanun_no)) kanunlar.set(n.kanun_no, n.tarih);
  }
  const [ilk, ikinci] = [...kanunlar];
  if (ilk === undefined) return null;
  const ne = degisiklikNotlari(maddeMetni, maddeMetni).some((n) => n.tur === "mulga" && n.kanun_no !== null && kanunlar.has(n.kanun_no)) ? "değişti ya da kaldırıldı" : "değişti";
  const ad = ([no, tarih]: [string, string]): string => `${no} (${gunKisa(tarih)})`;
  const cagri = ([no]: [string, string]): string => `mevzuat_getir(tr_uri: tr://kanun/${no}, sorgu: "geçici madde")`;
  return ikinci === undefined
    ? `bu madde ${ad(ilk)} sayılı Kanunla ${ne}; hangi olay ve davalara uygulanacağı o kanunun geçici maddesinde yazabilir: ${cagri(ilk)}`
    : `bu madde ${ad(ilk)} ve ${ad(ikinci)} sayılı Kanunlarla ${ne}; hangi olay ve davalara uygulanacağı o kanunların geçici maddesinde yazabilir: ${cagri(ilk)}; ${cagri(ikinci)}`;
}
