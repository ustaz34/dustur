// `kaynak_saglik` arşiv ögesinin uyarıları ve notları: `saglik.ts`in okuduğu iç durumdan çıkarılır. Saf işlevler: okuma, yazma ve istek yok; eksik alan uyarı üretmez. Satırlardaki adları yazıcılar süzer (`hataAdi`, sabit nedenler).
//
// Uyarılar (`tipler.ts` adları; `nobet_guncel_degil` dışında hepsi caveat):
//   arsiv_bos               sıcak arşivde hiç metin yok.
//   takip_geride:<gün>      gece takibi `GERIDE_GUN`den fazla geride, koştuğu hâlde hiç gün okuyamamış, ya da okunamamış gün/mükerrer var; değer en eskisinin günü. Kısmen okunan sayı yalnız nottur.
//                           Geride olmak durmak değildir: takip her gece birkaç gün okuyarak birikmişi kapatır. Not, son koşunun ilerleyip ilerlemediğini, düştüyse düştüğünü söyler (`sonKosu`).
//   arsiv_is_dustu:<iş>     zamanlanmış iş ömrü boyunca (`is-izi.ts`) başarıyla bitmedi; hiç başarmamışsa ömür ilk koşusundan, izi olmayan günlük işte en eski izden sayılır. Eksik ayar düşme değildir (not).
//                           Nedenini başka uyarı söylüyorsa iş ayrıca uyarmaz (`ortulu`). `kuyruk_ilerlemiyor` ömrün dolmasını beklemez: ölçü zaten bir günlük duruşu söyler.
//   arsiv_yukleme_durdu     karar ya da kanun yüklemesi `durdu:*`, devam günü bir günden çok geçtiği hâlde sürmemiş, ya da `calisiyor` satırı bir gündür yenilenmemiş. Kota yüzünden günü gelmemiş bekleyiş durma DEĞİLDİR.
//   arsiv_olu_ileti:<sayı>  dört denemede bitmeyen arka plan iletileri. Belge eksik demek değildir: vektörü sonradan üretilmiş olabilir.
//   nobet_guncel_degil      uyum kurallarının ya da sürelerin dayandığı kanunlardan biri `NOBET_ESKI_GUN`den uzun süredir okunamadı (hiç okunamayan, düşmeye başladığı geceden sayılır). Ad caveat listesinde olmadığından `ihtiyat` döner.
// Bu uyarıların okuduğu satır bozuksa ya da günü biçimsizse sorun olup olmadığı bilinmez: `ihtiyat`.
// Kota: tavanı dolan kalem `kota_dolu:<kalem>` (caveat), yüzde 80'e ulaşan `kota_yuzde_80:<kalem>` (işletme bilgisi); ikisi birden çıkmaz.
// `d1_yazilan_satir`da yüzde 80 tavanın değil gündelik payındır (`kotaPayi`): toplu yükleme tavana varmadan bilerek durur, o andan sonra sayaç hep %95'in üstündedir.
//
// METİNLER KISA TUTULUR: pakette her Türkçe harf 6 bayttır (`\u0131`).

import { gunFarki, gunMu, istanbulZamani } from "../gun";
import type { ArsivSagligi } from "../tipler";
import { IS_IZI_ONEKI, ZAMANLI_ISLER } from "./is-izi";
import { donemBasi, KALICI_DONEM_BASI, sonrakiDonemBasi, type AkisKalemi, type KotaKalemi } from "./kota";
import { OLU_ILETI_AZAMI, OLU_ILETILER_ADI } from "./olu-ileti-izi";
import { D1_OKUMA_TAHMINI_FTS, KORPUS_YAZMA_TAVANI } from "./tipler";

/** Okunabilir bir `is_durumu` satırı: değer JSON NESNESİdir. */
export type DurumSatiri = { deger: Record<string, unknown>; guncelleme: string };
export type Uyarilar = {
  uyarilar: string[];
  notlar: string[];
  /** Uyarı adı caveat olmasa da ipucu `auto_proceed` olamaz. */
  ihtiyat: boolean;
  /** Okunan ama günü ya da durumu biçimsiz satırların adları. */
  bicimsiz: string[];
};
export type ArsivDurumu = Pick<ArsivSagligi, "sicak_parca" | "dlq"> & { /** Vektörü üretilmeyecek belge (Resmî Gazete dışında); sayılmadıysa null. */ yalnizFts: number | null; kotaUyarilari: readonly string[] };
/** `bozuk`: var ama JSON nesnesi olmayan satırların adları. `okundu` yanlışsa tablo okunamamıştır, satır yokluğundan sonuç çıkarılmaz. */
export type DurumSatirlari = { satirlar: ReadonlyMap<string, DurumSatiri>; bozuk: readonly string[]; okundu: boolean };
/** `is_durumu` adları: yazıcılarla aynıdır (`saglik.ts` `IS_DURUMU_ADLARI`). */
export type DurumAdlari = { ice_aktarma: string; tohum: string; takip_son_gun: string; takip_son_ozet: string; takip_hatalar: string };

/** Takip bundan fazla gün gerideyse uyarı düşer (`mevzuat_takip` ile aynı ölçü). */
const GERIDE_GUN = 3;
/** Takibin son koşusu bundan eskiyse sürdüğü söylenmez: her gece koşar. */
const SON_KOSU_MS = 36 * 3_600_000;
/** `takip.ts` `TAKIP_BASLANGIC_GUNU`, `uyum/nobet.ts` `NOBET_ADI` ve `NOBET_ESKI_GUN` ile aynıdır (sınanır; o modüller buradan çağrılmayacak kadar büyüktür). */
export const TAKIP_BASLANGIC = "2026-12-01";
export const NOBET_DURUM_ADI = "nobet:uyum";
export const NOBET_ESKI_GUN = 14;
/** Ölü iletilerin nedenleri son kayıttan sonra bu kadar gün notta kalır: ileti kuyruktan çok önce düşer. */
const OLU_ILETI_GUN = 30;
const GUN_MS = 86_400_000;
/** Kuyruk tüketicisi durdu (`kuyruk.ts` `AtlamaNedeni`). */
const KUYRUK_DURDU = "kuyruk_ilerlemiyor";
const GUNLUK_SAAT = ZAMANLI_ISLER.takip;
/** Nottaki gün ya da kanun listesinin sınırı. */
const LISTE_AZAMI = 5;
/** Kaynak nöbetinin bir kanunu okuyamama nedeni (`uyum/nobet.ts` `OKUMA_NEDENLERI`; sınanır), «… gecesinden beri»nin ardına. Öbür nedenler kaynağın hata adıdır. */
export const DUSME_SOZU: ReadonlyMap<unknown, string> = new Map([
  ["kunye_yok", "künyesi bulunamıyor"],
  ["kunye_belirsiz", "numarasını birden çok künye taşıyor"],
  ...["bicimsiz", "ayristirma", "ayristirma_kaymasi"].map((ad) => [ad, "kaynağın yanıtı çözülemiyor"] as const),
  ["metin_yarim", "metninin sonu görülemiyor"],
  ["madde_yok", "dayanılan maddeler metninde bulunamıyor"],
]);

const nesneler = (x: unknown): Record<string, unknown>[] => Object.values(Object(x) as object).filter((y) => Object(y) === y) as Record<string, unknown>[];
/** Zaman yoksa NaN: hiçbir karşılaştırma tutmaz. */
const zaman = (x: unknown): number => Date.parse(String(x));

/**
 * Geride kalan takibin son koşusu (`takip:son_ozet`): sürüyor mu, kaç gecede yetişir. Hedef koşunun bir gün öncesidir ve her gece bir gün ilerler: `n` gün okuyan gece açığı `n - 1` kapatır; gecede bir gün okunuyorsa
 * açık hiç kapanmaz. Özet yoksa ya da biçimsizse boştur: sürdüğü de durduğu da bilinmiyor. `iz`: takibin izi (`is-izi.ts`), özetten sonra yazılır: koşu düştüyse özet ya önceki gecenindir ya da yarıda kalan işin.
 */
function sonKosu(iz: Record<string, unknown>, { zaman: z, gun_ilk, gun_son }: Record<string, unknown>, sonGun: string, ms: number): string {
  const an = zaman(z);
  const izAni = zaman(iz.son_kosu);
  if (iz.sonuc === "dustu" && !(izAni < an)) return ` (son koşu ${Number.isNaN(izAni) ? "" : `${istanbulZamani(izAni).slice(0, 10)} `}düştü)`;
  const n = gunMu(gun_ilk) && gunMu(gun_son) ? gunFarki(gun_ilk, gun_son) + 1 : gun_ilk === null ? 0 : NaN;
  if (Number.isNaN(an) || !(n >= 0)) return "";
  const gun = istanbulZamani(an).slice(0, 10);
  if (n === 0 || ms - an > SON_KOSU_MS) return ` (son koşu ${gun}, ilerlemiyor)`;
  const gece = Math.ceil((gunFarki(sonGun, gun) - 1) / (n - 1));
  return ` ama durmadı (son koşu ${gun}, ${n} gün ilerledi${n === 1 ? "; bu hızla açık kapanmıyor" : gece > 0 ? `; bu hızla yaklaşık ${gece} gecede yetişir` : ""})`;
}

/** Uyarılar önem sırasıyla. */
export function durumUyarilari(a: ArsivDurumu, { satirlar, bozuk, okundu }: DurumSatirlari, adlar: DurumAdlari, simdi: Date): Uyarilar {
  const uyarilar: string[] = [];
  const notlar: string[] = [];
  const bicimsiz: string[] = [];
  let ihtiyat = false;
  const ms = simdi.getTime();
  const bugun = istanbulZamani(ms).slice(0, 10);
  const deger = (ad: string): Record<string, unknown> => satirlar.get(ad)?.deger ?? {};
  /** Olmadığı bilinen satır: bozuk ya da okunamamış satır «yok» değildir. */
  const yok = (ad: string): boolean => okundu && !satirlar.has(ad) && !bozuk.includes(ad);

  if (a.sicak_parca === 0) {
    uyarilar.push("arsiv_bos");
    notlar.push("Arşiv boş: konu aranamaz; kanun tohumunu yükleyin.");
  } else if (a.sicak_parca !== null && yok(adlar.tohum)) {
    ihtiyat = true;
    notlar.push("Kanun tohumu yok: konu araması eksik kalır.");
  }

  // Gece takibi. Okuyamadığı günü listeye alıp ilerler: `son_gun` taze görünürken gün eksik olabilir. `eksik` taşıyan sayı okunmuştur, tanınmayan bağlantısı vardır: ayrı sayılır, «geride» demek değildir.
  const h = deger(adlar.takip_hatalar);
  const sayilar = (kismi: boolean): string[] =>
    nesneler(h.gunler_okunamadi).flatMap(({ gun, sayi, eksik }) => (gunMu(gun) && (eksik !== undefined) === kismi ? [typeof sayi === "number" ? `${gun} (${sayi}. mükerrer)` : gun] : [])).sort();
  const okunmamis = sayilar(false);
  const kismi = sayilar(true);
  const ozet = Object(h.eksik_ozet) as Record<string, unknown>;
  const duser = Object.entries(Object(h.sayac) as object).flatMap(([ad, s]) => (ad.startsWith("kaynak:") ? [Number(Object(s).n)] : [])); // sayfa başına yanıt alınamayan gece
  if (nesneler(h.gunler_okunamadi).some(({ gun }) => !gunMu(gun))) bicimsiz.push(adlar.takip_hatalar);
  const sonGun = deger(adlar.takip_son_gun).gun;
  if (satirlar.has(adlar.takip_son_gun) && !gunMu(sonGun)) bicimsiz.push(adlar.takip_son_gun);
  // Takip koşmuş ama hiç gün geçememiş: satırı yoktur, izi «tamam» olabilir.
  const hic = yok(adlar.takip_son_gun) && satirlar.has(`${IS_IZI_ONEKI}takip`);
  const geride = hic ? [TAKIP_BASLANGIC] : gunMu(sonGun) && gunFarki(sonGun, bugun) > GERIDE_GUN ? [sonGun] : [];
  const enEski = [...geride, ...okunmamis].sort()[0];
  if (enEski !== undefined) uyarilar.push(`takip_geride:${enEski.slice(0, 10)}`);
  for (const gun of geride) notlar.push(`Gece takibi ${hic ? "hiç gün okuyamadı" : `${gunFarki(gun, bugun)} gün geride`}${sonKosu(deger(`${IS_IZI_ONEKI}takip`), deger(adlar.takip_son_ozet), gun, ms)}: ${gun} sonrası için resmi_gazete_ara kullanın.`);
  const liste = (l: string[]): string => `sayı (${l.slice(0, LISTE_AZAMI).join(", ")})`;
  const eksikler = (
    [
      [okunmamis.length, `okunmamış ${liste(okunmamis)}`],
      [kismi.length, `eksik okunan ${liste(kismi)}`],
      [ozet.sayfa, `izlenmeyen eksik sayı (${ozet.ilk}, ${ozet.son})`],
      [duser.length, `yanıt vermeyen sayfa (en çok ${Math.max(...duser)} gece)`],
      [nesneler(h.mukerrer_yok).length, "bırakılan mükerrer"],
      [nesneler(h.islenmeyen).length, "işlenmemiş değişiklik"],
      [nesneler(h.anlasilamayan).length, "metne işlenip işlenmediği anlaşılamayan kararname değişikliği"],
      [(Array.isArray(h.metin_birakilan) ? h.metin_birakilan : []).length, "metni okunmadan bırakılan kanun ya da kararname"],
      [nesneler(h.bakilamayan).length, "güncel metnine bakılamayan yönetmelik/tebliğ değişikliği (işlenmiş olabilir)"],
    ] as [number, string][]
  ).flatMap(([n, ad]) => (n > 0 ? [`${n} ${ad}`] : []));
  if (eksikler.length > 0) notlar.push(`Gece takibinde ${eksikler.join(", ")}.`);

  const izler = Object.entries(ZAMANLI_ISLER).map(([ad, omur]) => ({ ad, omur, iz: satirlar.get(IS_IZI_ONEKI + ad)?.deger }));
  const ilkKosu = Math.min(...izler.map(({ iz }) => zaman(iz?.ilk_kosu)).filter((x) => x > 0)); // iz yoksa sonsuz: hiçbir ömür dolmamıştır
  const durduran = izler.filter(({ iz }) => iz?.sonuc === "dustu" && iz.hata_adi === KUYRUK_DURDU);
  const kuyrukDurdu = (ad: string): boolean => durduran.some((x) => x.ad === ad);
  /** Aynı arızayı başka uyarı söylüyor. Kuyruğu gece işi gibi doldurma da ölçer, hem de on dakikada bir: ölçüm kalıcı olarak düşüyorsa uyarıyı doldurma verir. */
  const ortulu = (ad: string, neden: string): boolean =>
    (neden === "basarisiz_birikti" && (a.dlq ?? 0) > 0) || (neden === "kuyruk_olculemedi" && ad === "gece_vektor") || (neden === KUYRUK_DURDU && ad === "gece_vektor" && kuyrukDurdu("vektor_doldurma")) || (neden.startsWith("kota:") && a.kotaUyarilari.some((u) => u.endsWith(neden.slice(4))));
  const bitmeyen: string[] = [];
  const izsiz: string[] = [];
  for (const { ad, omur, iz } of izler) {
    const doldu = (bas: number): boolean => !(ms - bas <= omur * 3_600_000);
    if (iz === undefined) {
      if (yok(IS_IZI_ONEKI + ad)) (omur <= GUNLUK_SAAT && doldu(ilkKosu) ? bitmeyen : izsiz).push(ad);
      continue;
    }
    const neden = iz.sonuc === "dustu" ? String(iz.hata_adi) : "";
    if (neden.startsWith("ayar:")) {
      notlar.push(`${ad} koşmuyor: ${neden.slice(5)} eksik ya da geçersiz.`);
      continue;
    }
    const basari = zaman(iz.son_basari);
    const eski = neden === KUYRUK_DURDU || doldu(basari > 0 ? basari : zaman(iz.ilk_kosu));
    if (eski && !ortulu(ad, neden)) uyarilar.push(`arsiv_is_dustu:${ad}`);
    // Son koşusu düşen günlük iş ömrü dolmadan da söylenir; on dakikada bir koşan bir tur düşebilir, aylık iş ayın ilk günlerinde ertelenir.
    if (eski || (neden !== "" && omur === GUNLUK_SAAT)) {
      notlar.push(`${ad}: son başarı ${basari > 0 ? istanbulZamani(basari).slice(0, 10) : "yok"}${neden === "" ? "" : `; son koşu düştü: ${neden}`}.`);
    }
  }
  // Gece işinin ölçüsü ertesi geceye dek durur, kuyruk o arada düzelmiş olabilir: not ölçümün saatini söyler.
  const olcum = Math.max(...durduran.map(({ iz }) => zaman(iz!.son_kosu)).filter((x) => x > 0));
  if (durduran.length > 0) notlar.push(`Arşiv kuyruğu ilerlemiyor${olcum > 0 ? ` (${istanbulZamani(olcum).slice(0, 16).replace("T", " ")} ölçümü)` : ""}: en eski iş bir günden uzun süredir bekliyor, okunan yeni belgeler arşive girmiyor.`);
  uyarilar.push(...bitmeyen.map((ad) => `arsiv_is_dustu:${ad}`));
  if (bitmeyen.length > 0) notlar.push(`Hiç bitmeyen iş: ${bitmeyen.join(", ")}.`);
  if (izsiz.length > 0) notlar.push(`Koştuğu bilinmeyen iş: ${izsiz.join(", ")}.`);

  const duran = ([["Karar", adlar.ice_aktarma], ["Kanun", adlar.tohum]] as const).flatMap(([ad, satir]) => {
    const s = satirlar.get(satir);
    const d = String(s?.deger.durum);
    if (s === undefined || d.startsWith("tamam")) return [];
    const calisiyor = d === "calisiyor";
    const gecen = ms - zaman(calisiyor ? s.guncelleme : s.deger.devam);
    if (d.startsWith("durdu:") || gecen > GUN_MS || (calisiyor && Number.isNaN(gecen))) return [`${ad} yüklemesi ilerlemiyor (${d}): yeniden başlatın.`];
    if (Number.isNaN(gecen)) bicimsiz.push(satir);
    return [];
  });
  if (duran.length > 0) uyarilar.push("arsiv_yukleme_durdu");
  notlar.push(...duran);

  if ((a.dlq ?? 0) > 0) {
    uyarilar.push(`arsiv_olu_ileti:${a.dlq}`);
    notlar.push(`${a.dlq} arka plan işi dört denemede bitmedi; belge sonradan tamamlanmış olabilir.`);
  }
  // Neden sayıları listedendir (`sebepler` baştan beri toplamdır, eski arızayı yeniymiş gibi gösterirdi); 30 gün listeyi dolduruyorsa sığmayanlar vardır.
  const olu = deger(OLU_ILETILER_ADI);
  const yeniler = nesneler(olu.son).filter((x) => ms - zaman(x.zaman) <= OLU_ILETI_GUN * GUN_MS);
  if (yeniler.length > 0) {
    const say = new Map<unknown, number>();
    for (const { sebep } of yeniler) say.set(sebep, (say.get(sebep) ?? 0) + 1);
    const toplam = Object.values(Object(olu.sebepler) as object).reduce((t, n) => t + Number(n), 0);
    notlar.push(
      `Son ${OLU_ILETI_GUN} günde bitmeyen işler: ${yeniler.length >= OLU_ILETI_AZAMI ? "en az " : ""}${[...say].map(([ad, n]) => `${ad} ${n}`).join(", ")} (sonuncusu ${istanbulZamani(zaman(yeniler.at(-1)!.zaman)).slice(0, 10)}); ` +
        `${typeof olu.sifirlandi === "string" ? `${olu.sifirlandi.slice(0, 10)} gününden` : "baştan"} beri toplam ${toplam}.`,
    );
  }

  // Kaynak nöbetinin kanunları. Hiç okunamayan kanun, düşmeye başladığı geceden sayılır.
  const nobet = Object.entries(Object(deger(NOBET_DURUM_ADI).kanunlar) as object).flatMap(([no, k]) => (Object(k) === k ? [{ no: /^\d{1,5}$/.test(no) ? no : "?", son: (k as Record<string, unknown>).son_okuma, dusme: Object(Object(k).dusme) as Record<string, unknown> }] : []));
  if (satirlar.has(NOBET_DURUM_ADI) && !(nobet.length > 0 && nobet.every(({ son }) => son === null || gunMu(son)))) bicimsiz.push(NOBET_DURUM_ADI);
  const kanunlar = nobet.map(({ no, son, dusme }) => {
    const neden = typeof dusme.neden === "string" && gunMu(dusme.ilk) ? `${dusme.ilk} gecesinden beri ${DUSME_SOZU.get(dusme.neden) ?? "kaynaktan alınamıyor"}` : null;
    const ayrinti = [gunMu(son) ? `son okuma ${son}` : null, neden].filter((x) => x !== null).join("; ");
    return { gun: gunMu(son) ? son : son === null && neden !== null ? String(dusme.ilk) : null, hic: son === null, yazi: `${no}${ayrinti === "" ? "" : ` (${ayrinti})`}` };
  });
  const listele = (l: readonly { yazi: string }[]): string => `${l.slice(0, LISTE_AZAMI).map((k) => k.yazi).join(", ")}${l.length > LISTE_AZAMI ? ` ve ${l.length - LISTE_AZAMI} kanun daha` : ""}`;
  const eskiMi = (k: (typeof kanunlar)[number]): boolean => k.gun !== null && gunFarki(k.gun, bugun) > NOBET_ESKI_GUN;
  const eskiler = kanunlar.filter(eskiMi).sort((a, b) => a.gun!.localeCompare(b.gun!));
  if (eskiler.length > 0) {
    uyarilar.push("nobet_guncel_degil");
    ihtiyat = true;
    notlar.push(`Kaynak nöbetinin ${NOBET_ESKI_GUN} günden uzun süredir okuyamadığı kanun: ${listele(eskiler)}.`);
  }
  const okunmayan = kanunlar.filter((k) => k.hic && !eskiMi(k));
  if (okunmayan.length > 0) notlar.push(`Kaynak nöbetinde henüz hiç okunmayan kanun: ${listele(okunmayan)}.`);
  if ((a.yalnizFts ?? 0) > 0) notlar.push(`${a.yalnizFts} belge anlam aramasında çıkmaz.`);
  const kaynaklar = [adlar.ice_aktarma, adlar.tohum, adlar.takip_son_gun, adlar.takip_hatalar, NOBET_DURUM_ADI];
  ihtiyat ||= bicimsiz.length > 0 || bozuk.some((ad) => kaynaklar.includes(ad) || ad.startsWith(IS_IZI_ONEKI));
  return { uyarilar, notlar, ihtiyat, bicimsiz };
}

/** Aylık kalemler `KOTA_DONEM_GUNU`nde sıfırlanır (sınanır). */
const AYLIK = "; ayın 18'inde yenilenir";
const ANLAMSIZ = "yeni belge anlam aramasında çıkmaz";
const GIRMEZ = "arşive yeni belge girmez";
const SIFIRLANMAZ = "sıfırlanmaz";
/** Kalemin dolu sayıldığı kalan pay, en küçük işin ayırdığı miktardır: sayaç parça parça ayrıldığından tavana çoğu kez tam değmez, kalan bu paydan azken de iş yapılmaz. Ardından doluluğun sonucu. */
const DOLU: Record<KotaKalemi, readonly [pay: number, sonuc: string]> = {
  vektor_saklanan: [100, `${ANLAMSIZ}; ${SIFIRLANMAZ}`],
  d1_yazilan_satir: [1_000, `${GIRMEZ}, gece takibi ilerlemez${AYLIK}`],
  vektor_sorgu_gunluk: [1, "arşiv yarına kadar yalnız sözcükle aranır"],
  r2_bayt: [2 * 2 ** 20, `${GIRMEZ}; ${SIFIRLANMAZ}`],
  d1_okunan_satir: [D1_OKUMA_TAHMINI_FTS, `arşivde metin aranmaz${AYLIK}`],
  gomme_parca_aylik: [100, ANLAMSIZ + AYLIK],
};

/** Kalem dolu mu; doluysa notu. */
export function kotaDoluNotu(kalem: KotaKalemi, kullanilan: number, tavan: number): string | null {
  const [pay, sonuc] = DOLU[kalem];
  return tavan - kullanilan < pay ? `kota_dolu: ${kalem}: ${sonuc}.` : null;
}

const sayiYaz = (n: number): string => n.toLocaleString("tr-TR");
const yuzde = ({ kullanilan, tavan }: { kullanilan: number; tavan: number }): string => `%${Math.floor((kullanilan * 100) / tavan)}`;
/** Sayacın sıfırlanacağı gün (İstanbul); stok kalemi sıfırlanmaz. */
const sifirlanma = (kalem: KotaKalemi, simdi: Date): string =>
  donemBasi(kalem, simdi) === KALICI_DONEM_BASI ? SIFIRLANMAZ : `${istanbulZamani(sonrakiDonemBasi(kalem as AkisKalemi, simdi)).slice(0, 10)} günü sıfırlanır`;

/** Yüzde 80 uyarısının ölçüsü: yazma sayacında toplu yüklemenin durduğu yerden (`KORPUS_YAZMA_TAVANI`) tavana kalan gündelik pay (yükleme oraya varmadıysa eksidir), öbür kalemlerde tavanın kendisi. */
export const kotaPayi = (kalem: KotaKalemi, kullanilan: number, tavan: number): { kullanilan: number; tavan: number } =>
  kalem === "d1_yazilan_satir" ? { kullanilan: kullanilan - KORPUS_YAZMA_TAVANI, tavan: tavan - KORPUS_YAZMA_TAVANI } : { kullanilan, tavan };

/** `kota_yuzde_80` alan kalemin notu. */
export const kotaYuzdeNotu = (kalem: KotaKalemi, kullanilan: number, tavan: number, simdi: Date): string =>
  `${kalem}${kalem === "d1_yazilan_satir" ? " gündelik payı" : ""} ${yuzde(kotaPayi(kalem, kullanilan, tavan))} (kalan ${sayiYaz(tavan - kullanilan)}, ${sifirlanma(kalem, simdi)})`;

/** Toplu yükleme sınırına varmış yazma sayacının notu: yüksek yüzde tek başına «dolmak üzere» diye okunur. */
export const yuklemeSiniriNotu = (kalem: KotaKalemi, kullanilan: number, tavan: number, simdi: Date): string | null =>
  kalem !== "d1_yazilan_satir" || kullanilan < KORPUS_YAZMA_TAVANI
    ? null
    : `${kalem} ${yuzde({ kullanilan, tavan })}, olağan: toplu yükleme ${sayiYaz(KORPUS_YAZMA_TAVANI)} satırda bilerek durdurulur; gündelik yazıma ${sayiYaz(tavan - kullanilan)} satır kaldı, sayaç ${sifirlanma(kalem, simdi)}.`;
