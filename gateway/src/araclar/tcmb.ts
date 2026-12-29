// `kurum_karari_ara, kurum: tcmb`. Sitenin araması yasak olduğundan sorgudan en çok üç bölüm seçilir (`../tcmb.ts`), sayfaları sırayla okunur (liste 12 saat önbellekten gelebilir) ve söz başlıklarda aranır.
// Okunmayan bölüm ve belge metni vardır: boş sonuç hiçbir zaman «yok» değildir (`indeks_yok`), hangi bölümlere bakılıp bakılmadığı her yanıtta yazar.

import { normalMetin } from "../arsiv/normal";
import { bolumAdresi } from "../kaynak/adaptorler/tcmb";
import { sinifAdi, type BelgeSinifi } from "../kurumlar";
import { trKucuk } from "../turkce";
import { BOLUM_AZAMI, BOLUM_KODLARI, bolumSec, mulgaMi, SONRAKI, type Bolum } from "../tcmb";
import type { KaynakSonucu } from "../tipler";
import { sozAgirligi } from "./baslik-uyumu";
import { durakMi } from "./konu-terimleri";
import { basligaUyanlar, dusen, eksikSatir, hatali, listeOku, SAYFA_ISTEGI_PAYI_MS, sureVar, yokSayildi, type Arama, type Satir, type Sonuclanan } from "./kurum-liste";

/** `tur` süzgecinin bu kaynakta karşılığı olan sınıfları: belgenin türü `TCMB_<SINIF>`dır. */
const SINIFLAR: ReadonlySet<BelgeSinifi> = new Set<BelgeSinifi>(["yonetmelik", "teblig", "genelge", "rehber", "karar"]);
const SAYFA_BOYU = 20;
/** Tam eşleşme yokken verilen en çok belge; ayırt edici hiçbir söz geçmiyorsa en çok iki. */
const GEVSEK_AZAMI = 20;
const ZAYIF_AZAMI = 2;
/** Gevşek listeye sözü ayırt etmese de giren yürürlükteki ana düzenlemeler, en çok. */
const ANA_AZAMI = 4;
/** Başlıkların dörtte birinden fazlasında geçen söz ayırt etmez (küçük listede üç başlığa dek eder). */
const ayirtEder = (gecen: number, toplam: number): boolean => gecen <= Math.max(3, toplam / 4);
/** Sorgudaki yazım → başlıklardaki yazım. */
const ESLERI: readonly (readonly [RegExp, string])[] = [
  [/(?<!\p{L})e[- ]?para/giu, "elektronik para"],
  [/(?<!\p{L})kare[- ]kod/giu, "karekod"],
  [/açık bankacılı[kğ]\p{L}*/giu, "veri paylaşım"],
  [/(?<!\p{L})iban(?!\p{L})/giu, "uluslararası banka hesap numarası"],
  [/(?<!\p{L})zk(?!\p{L})/giu, "zorunlu karşılık"],
  [/(?<!\p{L})yırtık(?!\p{L})/giu, "yıpranmış"],
];

/** Eşleştirmede sistemin sürüm numarası sayılmaz: «EFT3» de «EFT»dir. */
const baslik = (s: Satir): string => (s.tip === "kurum_belgesi" ? s.baslik.replace(/(?<!\p{L})(EFT|EMKT)[0-9](?![\p{L}\p{N}])/gu, "$1") : "");
const turu = (s: Satir): string => (s.tip === "kurum_belgesi" ? s.tur : "");
export { mulgaMi };
/** Bölümü seçtiren genel sözler: başlıkta geçmiyorsa aramayı boşa düşürmez. */
const GENEL = /^(?:kambiyo|ödeme|bankacılık|emisyon|piyasa|istatistik|operasyon)/u;

/** Ana düzenleme: yürürlükteki kanun ya da yönetmeliğin kendisi (eki değil). */
const anaMi = (s: Satir): boolean => /^TCMB_(?:KANUN|YONETMELIK)$/u.test(turu(s)) && !mulgaMi(baslik(s)) && !/ Ekleri/iu.test(baslik(s));

/** Mülga düzenlemenin yerini alan: aynı türden, başlık sözlerinin en az yarısı ortak olan yürürlükteki düzenleme. */
function halefi(satirlar: readonly Satir[], eski: Satir): Satir | undefined {
  const sozleri = (s: Satir): Set<string> => new Set(normalMetin(baslik(s).replace(/\(\s*mülga\s*\)/iu, "")).split(" "));
  const a = sozleri(eski);
  let en: { s: Satir; oran: number } | undefined;
  for (const s of satirlar) {
    if (turu(s) !== turu(eski) || mulgaMi(baslik(s)) || / Ekleri/iu.test(baslik(s))) continue;
    const b = sozleri(s);
    const ortak = [...b].filter((x) => a.has(x)).length;
    const oran = ortak / (a.size + b.size - ortak);
    if (oran >= 0.5 && oran > (en?.oran ?? 0)) en = { s, oran };
  }
  return en?.s;
}
/** Listedeki mülga kanun, yönetmelik ve tebliğlerin yürürlükteki karşılıkları. */
const halefler = (satirlar: readonly Satir[], liste: readonly Satir[]): Satir[] =>
  liste.filter((s) => mulgaMi(baslik(s)) && /^TCMB_(?:KANUN|YONETMELIK|TEBLIG)$/u.test(turu(s)) && !/ Ekleri/iu.test(baslik(s))).flatMap((s) => halefi(satirlar, s) ?? []);

/** `zayif`: ayırt edici hiçbir söz başlıkta geçmedi; `gecen`: eşleşmeyi taşıyan sözler; `eklenen`: o sözleri taşımadan listeye giren ana düzenleme sayısı. */
type Uyanlar = { uyan: Satir[]; tam: boolean; zayif: boolean; gecen: string[]; eklenen: number; yalnizMulga?: string };

/**
 * Bütün sözleri başlığında geçenler. Yoksa (`tam: false`) ayırt edici bir sözü tutanlar, seyrek söz ağır basar; en çok `GEVSEK_AZAMI`. İki sözü tutan ana düzenleme öndedir: konunun
 * kanunu ve yönetmeliği, sözü daha çok tekrarlayan dönemlik belgelerin ardında kalmaz. Tek sözü tutan yürürlükteki ana düzenlemeler de eklenir ve listedeki mülga metnin karşılığı hiçbir
 * zaman eksik kalmaz: yoksa aynı konuda yalnız yürürlükten kalkmış metin görünürdü.
 */
function uyanlar(satirlar: readonly Satir[], konu: string): Uyanlar {
  const sozler = ESLERI.reduce((m, [kalip, es]) => m.replace(kalip, es), konu)
    .split(/\s+/)
    .filter((s) => {
      const n = normalMetin(s);
      if (n.length <= 2 || /^(?:tcmb|merkez|bankası)$/u.test(n) || /^(?:mevzuat|düzenleme)/u.test(trKucuk(s)) || durakMi({ yazim: s, normal: n })) return false;
      return !GENEL.test(trKucuk(s)) || basligaUyanlar(satirlar, s, baslik).length > 0;
    });
  if (sozler.length === 0) return { uyan: [...satirlar], tam: true, zayif: false, gecen: [], eklenen: 0 };
  const hepsi = basligaUyanlar(satirlar, sozler.join(" "), baslik);
  // Sözlerin hepsi yalnız mülga belgede geçiyorsa bu tam eşleşme sayılmaz: güncel metnin başlığı çok değişmiş olabilir. «mülga» yazan sorgu onu arıyor demektir.
  if (hepsi.length > 0 && !/mülga/iu.test(konu) && hepsi.every((s) => mulgaMi(baslik(s)))) {
    const canli = uyanlar(satirlar.filter((s) => !mulgaMi(baslik(s))), konu);
    const yakin = [...new Set([...halefler(satirlar, hepsi), ...canli.uyan])].slice(0, GEVSEK_AZAMI - Math.min(hepsi.length, GEVSEK_AZAMI / 2));
    const yalnizMulga = yakin.length > 0 ? "; yürürlükteki yakın belgeler de verildi" : "";
    return { uyan: [...yakin, ...hepsi].slice(0, GEVSEK_AZAMI), tam: false, zayif: yakin.length === 0 || canli.zayif, gecen: sozler, eklenen: 0, yalnizMulga };
  }
  if (hepsi.length > 0) {
    const ek = [...new Set(halefler(satirlar, hepsi))].filter((s) => !hepsi.includes(s));
    return { uyan: [...hepsi, ...ek], tam: true, zayif: false, gecen: sozler, eklenen: ek.length };
  }
  const puan = new Map<Satir, number>();
  const tutan = new Map<Satir, number>();
  const ayirt = new Set<Satir>();
  const gecen: { soz: string; ayirt: boolean }[] = [];
  for (const soz of sozler) {
    const bulunan = basligaUyanlar(satirlar, soz, baslik);
    if (bulunan.length === 0) continue;
    const eder = ayirtEder(bulunan.length, satirlar.length);
    gecen.push({ soz, ayirt: eder });
    for (const s of bulunan) {
      puan.set(s, (puan.get(s) ?? 0) + sozAgirligi(bulunan.length, satirlar.length));
      tutan.set(s, (tutan.get(s) ?? 0) + 1);
      if (eder) ayirt.add(s);
    }
  }
  const sirali = satirlar.filter((s) => puan.has(s)).sort((x, y) => puan.get(y)! - puan.get(x)!);
  const ana = sirali.filter((s) => anaMi(s) && tutan.get(s)! >= 2).sort((x, y) => tutan.get(y)! - tutan.get(x)!).slice(0, ZAYIF_AZAMI);
  const zayif = ayirt.size === 0;
  const govde = [...new Set([...ana, ...(zayif ? sirali : sirali.filter((s) => ayirt.has(s)))])].slice(0, zayif ? ZAYIF_AZAMI : GEVSEK_AZAMI);
  const ek = [...new Set([...halefler(satirlar, sirali), ...sirali.filter(anaMi)])].filter((s) => !govde.includes(s)).slice(0, ANA_AZAMI - ana.length);
  const uyan = [...(zayif ? govde : govde.slice(0, GEVSEK_AZAMI - ek.length)), ...ek];
  const eklenen = uyan.filter((s) => !(zayif ? puan.has(s) : ayirt.has(s))).length;
  return { uyan, tam: false, zayif, gecen: gecen.filter((g) => zayif || g.ayirt).map((g) => g.soz), eklenen };
}

export async function tcmbAra(a: Arama): Promise<Sonuclanan> {
  const { g } = a;
  // Sorgunun tamamı bir bölümün adıysa (`Türkiye Cumhuriyet Merkez Bankası Kanunu`) kurum adı çıkarılmadan okunur.
  const ham = (g.sorgu ?? "").trim();
  const adi = bolumSec(ham);
  const { bolumler, konu } = ham !== "" && adi.konu === "" ? adi : bolumSec(a.sorgu);
  if (g.tarih_baslangic !== undefined || g.tarih_bitis !== undefined) yokSayildi(a, "tarih süzgeci uygulanmadı: tcmb listesinde tarih yazmaz");

  const satirlar = new Map<string, Satir>();
  const okunan: string[] = [];
  const bakilan = new Set<Bolum>();
  const eksikler: NonNullable<Arama["eksik"]>[] = [];
  let dusenParca: Extract<KaynakSonucu, { tamam: false }> | null = null;
  // Bölümü kullanıcı yazmadıysa (`konu` sorgunun kendisidir) ve ayırt edici eşleşme yoksa sıradaki bölümlere de bakılır; istek sayısı yine en çok üçtür.
  const genisler = konu !== "" && (konu === a.sorgu.trim() || konu === ham);
  const sira = genisler ? [...bolumler, ...SONRAKI.filter((k) => !bolumler.includes(k))] : bolumler;
  const bulunamadi = (): boolean => {
    const u = uyanlar([...satirlar.values()], konu);
    return u.uyan.length === 0 || u.zayif;
  };
  for (const [i, bolum] of sira.slice(0, BOLUM_AZAMI).entries()) {
    if (i >= bolumler.length && !(bulunamadi() && sureVar(a, SAYFA_ISTEGI_PAYI_MS))) break;
    if (bakilan.size > 0 && !sureVar(a, SAYFA_ISTEGI_PAYI_MS)) {
      a.notlar.push(`tcmb: süre yetmedi, ${bolum} bölümüne bakılmadı`);
      continue;
    }
    const l = await listeOku(a, bolum === "odeme" ? {} : { bolum });
    if (!l.parca.tamam) {
      dusenParca = l.parca;
      a.notlar.push(`tcmb: ${bolum} bölümü okunamadı (${l.parca.sebep}); resmî sayfa: ${bolumAdresi(bolum)}`);
      continue;
    }
    bakilan.add(bolum);
    okunan.push(`${bolum} (${l.satirlar.length} belge)`);
    const eksik = eksikSatir({ kurum: a.kurum, ayar: a.ayar, adres: bolumAdresi(bolum), bilgi: a.bilgi }, l.parca);
    if (eksik !== null) eksikler.push(eksik);
    for (const s of l.satirlar) satirlar.set(s.kimlik, s);
  }
  a.eksik = eksikler[0] ?? null;
  a.ihtiyat = true;
  if (bakilan.size === 0) return dusen(dusenParca!);
  // Seçilen bölümlerden biri okunmadıysa verilen, sonucun alt sınırıdır; `toplu_sorgu` da işi eksik sayar.
  const sureYetmedi = dusenParca !== null || bolumler.some((b) => !bakilan.has(b));
  if (sureYetmedi) a.uyarilar.push("sonuc_tavani_kesildi");

  a.notlar.unshift(
    `tcmb: bakılan bölümler: ${okunan.join(", ")}; bakılmayan: ${BOLUM_KODLARI.filter((k) => !bakilan.has(k)).join(", ")}. Yalnız başlıklarda arandı; bu, yokluk kanıtı değildir. Bölüm seçimi: "<bölüm>: konu"`,
  );
  const hepsi = [...satirlar.values()];
  let aday = hepsi;
  if (g.tur !== undefined) {
    if (SINIFLAR.has(g.tur)) aday = hepsi.filter((s) => turu(s) === `TCMB_${g.tur!.toUpperCase()}`);
    else yokSayildi(a, `tur süzgeci uygulanmadı: tcmb ${sinifAdi(g.tur)} türünü ayırmaz`);
  }
  const { uyan, tam, zayif, gecen, eklenen, yalnizMulga } = uyanlar(aday, konu);
  const eklendi = eklenen > 0 ? `bölümün yürürlükteki ana düzenlemeleri de eklendi: ${eklenen}` : "";
  if (yalnizMulga !== undefined) {
    a.uyarilar.push("eslesme_belirsiz");
    a.notlar.push(`tcmb: sözlerin hepsi yalnız mülga belgede geçiyor${yalnizMulga}`);
  } else if (!tam && uyan.length > 0) {
    a.uyarilar.push("eslesme_belirsiz");
    const verilen = zayif
      ? `tcmb: tam eşleşme yok, ayırt edici söz başlıklarda geçmedi; yalnız en yakın ${uyan.length - eklenen} belge verildi. "<bölüm>: konu" ile arayın`
      : `tcmb: tam eşleşme yok; başlığında ${gecen.map((s) => `«${s}»`).join(", ")} geçen ${uyan.length - eklenen} belge verildi`;
    a.notlar.push(eklendi === "" ? verilen : `${verilen}; ${eklendi}`);
  } else if (eklendi !== "") a.notlar.push(`tcmb: ${eklendi}`);
  // Mülga metin ve şirketlere ilişkin tek tek kararlar sona: sorulan çoğunlukla yürürlükteki genel düzenlemedir. Sıra bunun dışında sitenindir.
  const geri = (s: Satir): number => (mulgaMi(baslik(s)) ? 2 : turu(s) === "TCMB_KARAR" && g.tur !== "karar" ? 1 : 0);
  uyan.sort((x, y) => geri(x) - geri(y)); // kararlı sıralama: eşitlerde eşleşme sırası korunur

  if (uyan.length === 0) {
    const turDisi = aday === hepsi ? 0 : uyanlar(hepsi, konu).uyan.length;
    if (turDisi > 0) a.notlar.push(`tcmb: ${turDisi} belge var ama ${sinifAdi(g.tur!)} türünde değil; tur süzgecini kaldırın`);
    else {
      a.uyarilar.push("sorgu_dar_olabilir");
      a.notlar.push("tcmb: okunan başlıklarda bulunmadı; başka sözle ya da bölüm adıyla sorun");
    }
    return { parca: hatali(a, "indeks_yok"), sureYetmedi };
  }
  const { sayfa = 1, sayfa_boyutu = SAYFA_BOYU } = g;
  const ogeler = uyan.slice((sayfa - 1) * sayfa_boyutu, sayfa * sayfa_boyutu);
  if (uyan.length > sayfa * sayfa_boyutu) a.notlar.push(`tcmb: toplam ${uyan.length} belge; sonrası için sayfa: ${sayfa + 1}`);
  const mulgalar = ogeler.flatMap((s) => (mulgaMi(baslik(s)) ? [s.kimlik] : []));
  if (mulgalar.length > 0) a.notlar.push(`tcmb: «(Mülga)» yazan belge yürürlükten kalkmıştır: ${mulgalar.join(", ")}`);
  return { parca: { kaynak: a.kurum, tamam: true, ogeler, toplam: uyan.length, uyarilar: [] }, sayfalama: { sayfa, boyut: sayfa_boyutu }, sureYetmedi };
}
