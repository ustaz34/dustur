// `kurum_karari_ara, kurum: bddk`. Sorgudan okunacak listeler seçilir (`../bddk.ts`), sayfaları sırayla okunur (liste 12 saat önbellekten gelebilir); konu sözü başlıklarda, karar numarası ve gün aralığı satırda aranır.
// Okunmayan liste ve belge metni vardır: boş sonuç hiçbir zaman «yok» değildir (`indeks_yok`), hangi listelere bakılıp bakılmadığı her yanıtta yazar.

import { BDDK_KODLARI, bddkBolumleri, bddkListeAdresi, KARAR_BOLUMLERI, KUCUK_LISTELER, type BddkBolumu } from "../bddk";
import { normalMetin } from "../arsiv/normal";
import { onbellektekiYanit } from "../federasyon";
import { kurumKimligiCoz, sinifAdi } from "../kurumlar";
import { trKucuk } from "../turkce";
import { mulgaMi } from "../tcmb";
import { anlamKat, anlamNotu, sayfaOkuyucu, type AnlamDurumu } from "./baslik-listesi";
import { AZ_TAM, enYakinlar, sozAgirligi } from "./baslik-uyumu";
import { durakMi } from "./konu-terimleri";
import { basligaUyanlar, dusen, hatali, tarihli, tariheGore, yokSayildi, type Arama, type Satir, type Sonuclanan, tariheUyanlar } from "./kurum-liste";

const SAYFA_BOYU = 20;
/** `tur` süzgecinin karşılığı olan sınıflar: belgenin türü `BDDK_<tür>`dür. */
const TUR_ADLARI: Readonly<Record<string, string>> = { karar: "KURUL_KARARI", yonetmelik: "YONETMELIK", teblig: "TEBLIG", genelge: "GENELGE", rehber: "REHBER" };
const baslik = (s: Satir): string => (s.tip === "kurum_belgesi" ? s.baslik : "");
const sayisi = (s: Satir): string | null => (s.tip === "kurum_belgesi" ? s.sayi : null);
/** Mülga listesinden gelen ya da adında mülga yazan belge. */
const mulga = (s: Satir): boolean => s.kimlik.startsWith("bddk:m") || mulgaMi(baslik(s));
/** Günlük söz → başlıkların yazımı. */
const ESLERI: readonly (readonly [RegExp, string])[] = [
  [/nakit avans/giu, "nakit çekim"],
  [/peşinat\p{L}*/giu, "kredi değer oranı"],
];
/** Konu söylemeyen sözler: tür ve dolgu sözleri, «en yenisi» ve «liste» isteği. */
const KONU_DEGIL = /^(?:kurul|kararı?|kararlar[ıi]?|mevzuat|düzenlemesi?|taslaklar[ıi]?|son|yeni|güncel|verilen|alınan|yılı?|yılında|list\p{L}*|şirket\p{L}*|hakkında|ilişkin|dair)$/u;
const sozleri = (konu: string): string[] =>
  ESLERI.reduce((m, [kalip, es]) => m.replace(kalip, es), konu).split(/\s+/).filter((s) => {
    const n = normalMetin(s);
    const duz = trKucuk(s).replace(/[.,;:?]+$/u, "");
    return (n.length > 2 || /^(?:iç|dış)$/u.test(duz)) && !KONU_DEGIL.test(duz) && !durakMi({ yazim: s, normal: n });
  });
/** Sorgudaki yalın yıl (`2024`, `2024'te`); `2022/1`, «sayılı» ve tutar (`2000 TL`, `%2000`) yıl değildir. */
const YIL = /(?<![\p{L}\p{N}./%₺-])((?:19|20)[0-9]{2})(?![\p{L}\p{N}]|[./-][0-9])(?!\s*(?:sayılı|tl(?!\p{L})|lira|türk lira|₺|%|euro|avro|dolar|usd))(?:['’]\p{L}+)?/iu;
/** Konuyla birlikte yazılınca tam eşleşenler yeniden eskiye dizilir. */
const EN_YENI = /(?<!\p{L})(?:son|yeni|güncel)(?!\p{L})/iu;
/** Sorgu düzenleme türü adı taşıyorsa («yeni … yönetmeliği») aranan düzenlemedir: güne göre dizmek günsüz metni kararların arkasına atar. */
const DUZENLEME_TURU = /yönetmeli|tebliğ|genelge|rehber/iu;
/** `2011/2`: sorulan belge numarasıyla bellidir, mülga olsa da yakınları önüne geçmez. */
const BELGE_NUMARASI = /(?<![\p{N}])(?:19|20)[0-9]{2}\/[0-9]/u;
/** Gömülen başlık: listeye bağlı «(taslak; …)» eki olmadan. */
const yalinBaslik = (s: Satir): string => baslik(s).replace(/ \((?:taslak|mülga); yürürlük[^)]*\)$/u, "");
/** Sorguda yazılan `YYYY/N` numaralarını başlığında tam taşıyan satırlar (`2007/2`; `2007/21` ve `12007/2` değil). */
function numarasiYazili(konu: string, satirlar: readonly Satir[]): Satir[] {
  const no = [...konu.matchAll(/(?<![\p{N}])(?:19|20)[0-9]{2}\/[0-9]+/gu)].map((m) => new RegExp(`(?<![\\p{N}])${m[0]}(?![\\p{N}])`, "u"));
  return no.length === 0 ? [] : satirlar.filter((s) => no.some((r) => r.test(baslik(s))));
}
/** Sorgu Kurul kararını istiyor. */
const KARAR_ISTEYEN = /(?<!\p{L})(?:karar|izin|izni|yetki|onay|lisans|iptal)/iu;
const kurulKarariMi = (s: Satir): boolean => s.tip === "kurum_belgesi" && s.tur === "BDDK_KURUL_KARARI";
const duzenlemeMi = (s: Satir): boolean => s.tip === "kurum_belgesi" && /^BDDK_(?:YONETMELIK|TEBLIG|GENELGE|REHBER)$/u.test(s.tur) && !mulga(s);
const yonetmelikMi = (s: Satir): boolean => s.tip === "kurum_belgesi" && s.tur === "BDDK_YONETMELIK";
/** Eklenen en çok yakın düzenleme. */
const DUZENLEME_AZAMI = 3;
/**
 * Sözlerin hepsini yalnız Kurul kararları taşıyorsa ve bunlar yakın belgeleri dışarıda bırakacak kadar çoksa (`AZ_TAM`; konu sorusunda aranan çoğunlukla düzenlemedir) en çok bir sözü eksik, en az iki sözü tutan yürürlükteki düzenlemeler. Sözlerden biri yalnız birkaç
 * kararda geçiyorsa şirket adıdır: aranan karardır.
 */
function yakinDuzenlemeler(adaylar: readonly Satir[], sozler: readonly string[]): { tam: number; yakin: Satir[] } | null {
  const bulunan = sozler.map((soz) => new Set(basligaUyanlar(adaylar, soz, baslik)));
  const sayi = (s: Satir): number => bulunan.filter((b) => b.has(s)).length;
  const tam = adaylar.filter((s) => sayi(s) === sozler.length);
  if (tam.length <= AZ_TAM || !tam.every(kurulKarariMi)) return null;
  if (bulunan.some((b) => b.size <= Math.max(3, adaylar.length / 20) && [...b].every(kurulKarariMi))) return null;
  const puan = (s: Satir): number => bulunan.reduce((t, b) => t + (b.has(s) ? sozAgirligi(b.size, adaylar.length) : 0), 0);
  const enAz = Math.max(Math.min(2, sozler.length), sozler.length - 1);
  const yakin = adaylar.filter((s) => duzenlemeMi(s) && sayi(s) >= enAz).sort((x, y) => sayi(y) - sayi(x) || puan(y) - puan(x) || Number(yonetmelikMi(y)) - Number(yonetmelikMi(x))).slice(0, DUZENLEME_AZAMI);
  return yakin.length === 0 ? null : { tam: tam.length, yakin };
}
const gunu = (s: Satir): string => (s.tip === "kurum_belgesi" ? (s.tarih ?? "") : "");

/** «2007 yılı 2 numaralı genelge», «2007-2», «2007 / 02» başlıkta `2007/2`dir. */
const GENELGE_NUMARASI = /(?<![\p{N}./-])((?:19|20)[0-9]{2})\s*(?:tarihli|yıl(?:ı(?:nın)?)?)?\s+([0-9]{1,3})\s*(?:numaralı|sayılı|no\.?\s?(?:['’]?lu)?)\s+(?=genelge)/giu;
/** `2007 / 02`. Tarih aralığı, gün, tutar, dönem ve madde numara değildir. */
const BOLULU_NUMARA = /(?<![\p{N}./-])((?:19|20)[0-9]{2})\s?\/\s?0?([1-9][0-9]{0,2})(?![0-9]|\s?[./-]\s?[0-9]|,[0-9]|\.?\s*(?:%|₺|(?:tl|lira|bin|milyon|milyar)(?!\p{L})|madde|yılları|dönem|sezon|arası))/giu;
/** `2007-2`. Tire yıl aralığı da yazar (`2023-24 kredi`, `2024-30 gün`): yalnız sorgunun tamamıysa ya da yanında «genelge», «sayılı» varsa numaradır. */
const TIRELI_NUMARA = /(?<![\p{N}./-])((?:19|20)[0-9]{2})-([1-9][0-9]{0,2})(?![0-9]|\s?[./-]\s?[0-9]|,[0-9])/gu;
const NUMARA_ARDI = /^\s*(?:sayılı|numaralı|no\.?\s?(?:['’]?lu)?(?!\p{L})|genelge)/iu;
const NUMARA_ONU = /genelge\p{L}{0,4}[\s:]{1,3}$/iu;
const tireli = (e: string, yil: string, no: string, yer: number, metin: string): string =>
  metin.trim() === e || NUMARA_ARDI.test(metin.slice(yer + e.length, yer + e.length + 16)) || NUMARA_ONU.test(metin.slice(Math.max(0, yer - 16), yer)) ? `${yil}/${no}` : e;
export const genelgeNumarasi = (metin: string): string => metin.replace(GENELGE_NUMARASI, "$1/$2 sayılı ").replace(BOLULU_NUMARA, "$1/$2").replace(TIRELI_NUMARA, tireli);

export async function bddkAra(a: Arama): Promise<Sonuclanan> {
  const { g } = a;
  const sorgu = genelgeNumarasi(a.sorgu);
  const hedef = sorgu === "" ? null : kurumKimligiCoz("bddk", sorgu);
  if (hedef !== null && hedef.sayi === null) {
    a.notlar.push(`bddk: «${a.sorgu}» bir belge kimliğidir; metni kurum_karari_getir(kurum: "bddk", karar_id: "${hedef.kimlik}") ile açın`);
    return { parca: hatali(a, "indeks_yok") };
  }
  const no = hedef?.sayi ?? null;
  // Sorgunun tamamı bir listenin adıysa kurum adı çıkarılmadan okunur.
  const ham = genelgeNumarasi((g.sorgu ?? "").trim());
  const adi = bddkBolumleri(ham);
  const secim = no !== null ? { bolumler: [...KARAR_BOLUMLERI], konu: "" } : ham !== "" && adi.konu === "" ? adi : bddkBolumleri(sorgu);
  const { bolumler } = secim;
  let yil = no === null && !tarihli(a) ? (YIL.exec(secim.konu)?.[1] ?? null) : null;
  let konu = yil === null ? secim.konu : secim.konu.replace(YIL, " ");

  const okuyucu = sayfaOkuyucu<BddkBolumu>(a, {
    adi: { yalin: "listesi", yonelme: "listesine" },
    govde: (bolum) => ({ bolum }),
    adres: bddkListeAdresi,
    yazim: (bolum, belge) => `${bolum} (${belge})`,
    // Önbellekteki liste yalnız içinde duran şeye kanıttır: numara orada yoksa canlı sayfa sorulur.
    canli: (l) => no !== null && !l.satirlar.some((s) => sayisi(s) === no),
  });
  const { satirlar, okunan, bakilan, ekle: listeyiEkle } = okuyucu;
  for (const bolum of bolumler) await listeyiEkle(bolum);
  a.eksik = okuyucu.eksikler[0] ?? null;
  a.ihtiyat = true;
  if (bakilan.size === 0) return dusen(okuyucu.dusen!);
  // Yıl gibi görünen numara hiçbir satırda yoksa yıl sorulmuştur.
  let numara = no;
  if (no !== null && !tarihli(a) && /^(?:19|20)[0-9]{2}$/.test(no) && ![...satirlar.values()].some((s) => sayisi(s) === no)) {
    [yil, numara, konu] = [no, null, ""];
    a.notlar.push(`bddk: ${no} numaralı satır görülmedi, yıl sayıldı`);
  }

  const tur = g.tur === undefined ? undefined : TUR_ADLARI[g.tur];
  const turde = (x: Satir[]): Satir[] => (tur === undefined ? x : x.filter((s) => s.tip === "kurum_belgesi" && s.tur === `BDDK_${tur}`));
  // Konu varken başka yılın GÜNLÜ belgesi elenir; yürürlükteki düzenlemeler gün yazmaz, kalır.
  const yilda = (x: Satir[], konulu: boolean): Satir[] => (yil === null ? x : x.filter((s) => (konulu && gunu(s) === "") || gunu(s).startsWith(yil!)));
  // Hiçbir yürürlükteki başlık sözlerin hepsini taşımıyorsa aranan küçük listelerde olabilir. Toplu işte pay ilk tura ayrılmıştır: yalnız önbellekteki liste okunur.
  let topluKaldi = false;
  if (secim.genisler === true && numara === null) {
    const aranan = sozleri(konu);
    const yururlukte = (s: Satir): boolean => !mulga(s) && !s.kimlik.startsWith("bddk:t");
    const tamVar = (): boolean => {
      const x = turde([...satirlar.values()]).filter(yururlukte);
      return basligaUyanlar(yilda(tarihli(a) ? tariheUyanlar(a, x) : x, true), aranan.join(" "), baslik).length > 0;
    };
    if (aranan.length > 0 && !tamVar()) {
      for (const bolum of KUCUK_LISTELER.filter((k) => !bolumler.includes(k))) {
        if (a.ctx.eldeki !== undefined && (await onbellektekiYanit(a.ctx, a.butce, a.onbellek, { kaynak: a.kurum, islem: "ara", parametreler: { bolum } })) === null) {
          topluKaldi = true;
          continue;
        }
        await listeyiEkle(bolum);
      }
    }
  }
  const sureYetmedi = okuyucu.sureBitti || bolumler.some((b) => !bakilan.has(b));
  if (sureYetmedi) a.uyarilar.push("sonuc_tavani_kesildi");
  if (topluKaldi) a.notlar.push('bddk: tam eşleşme yok; toplu sorguda kalan listelere gidilmez, kurum_karari_ara(kurum: "bddk") ile tek başına sorun');
  a.notlar.unshift(
    `bddk: bakılan listeler: ${okunan.join(", ")}; bakılmayan: ${BDDK_KODLARI.filter((k) => !bakilan.has(k)).join(", ") || "yok"}. Yalnız başlıklarda arandı; bu, yokluk kanıtı değildir. Liste seçimi: "<liste>: konu"`,
  );
  if (!bolumler.includes("mulga") && /(?<!\p{L})kanun(?!\p{L}*\s+hükmünde)/iu.test(ham)) a.notlar.push("bddk: kanun metni (5411, 5464, 6361) burada aranmaz; mevzuat_getir ile açın");
  if (/aidat|üyelik ücret/iu.test(ham)) a.notlar.push('bddk: kart aidatı ve banka ücretleri TCMB\'nin finansal tüketici ücret tebliğindedir: kurum_karari_ara(kurum: "tcmb")');

  const hepsi = [...satirlar.values()];
  let aday = numara === null ? hepsi : hepsi.filter((s) => sayisi(s) === numara);
  if (g.tur !== undefined && tur === undefined) yokSayildi(a, `tur süzgeci uygulanmadı: bddk ${sinifAdi(g.tur)} türünü ayırmaz`);
  aday = turde(aday);
  if (tarihli(a)) aday = tariheGore(a, aday);
  const aranan = sozleri(konu);
  // Yıl sorulup düzenleme türü yazılmadıysa aranan o yılın kararıdır: eşit puanda günsüz metin arkadadır (`"0"` en eski gün sayılır).
  const sira = yil !== null && !DUZENLEME_TURU.test(konu) ? (s: Satir): string => gunu(s) || "0" : gunu;
  const esle = (satirlari: Satir[], anlam?: (s: Satir) => number) => enYakinlar(satirlari, aranan, baslik, sira, bolumler.includes("mulga") || /mülga/iu.test(sorgu) || BELGE_NUMARASI.test(konu) ? undefined : mulga, anlam);
  let adaylar = yilda(aday, aranan.length > 0);
  let eslesen = esle(adaylar);
  if (yil !== null) {
    if (eslesen.uyan.length > 0) a.notlar.push(aranan.length > 0 ? `bddk: sorgudaki ${yil} yıl süzgeci: başka yılın günlü belgeleri elendi; tarihi yazmayan belgeler duruyor` : `bddk: sorgudaki ${yil} yıl süzgeci olarak uygulandı; tarihi yazmayan belgeler dışarıda`);
    else {
      a.notlar.push(`bddk: ${yil} yılında eşleşme yok, yıl süzgeci uygulanmadı`);
      adaylar = aday;
      eslesen = esle(adaylar);
    }
  }
  // Anlam kolu yalnız konu aranırken ve tam eşleşen azken çalışır; numara ve liste sorusunda konu yoktur.
  let anlamDurumu: AnlamDurumu = null;
  if (aranan.length > 0 && eslesen.dar === true && adaylar.length > 0) {
    const k = await anlamKat(a, adaylar, yalinBaslik, ham, (anlam: (s: Satir) => number) => esle(adaylar, anlam));
    anlamDurumu = k.durum;
    eslesen = k.sonuc ?? eslesen;
  }
  const { uyan, tam, ek, yalnizMulga, yok, belirsiz, sozIlk } = eslesen;
  const enYeni = EN_YENI.test(ham);
  // Taslakta gün yazmaz: güne göre dizmek sorulan taslakları yürürlükteki kararların arkasına atardı.
  if (enYeni && (bolumler.includes("taslak") || uyan.some((s) => s.kimlik.startsWith("bddk:t")))) a.notlar.push("bddk: taslaklarda gün yazmaz; sıralama en yeniyi göstermez, sitenin sırasıdır");
  if (enYeni && aranan.length > 0 && !bolumler.includes("taslak") && !DUZENLEME_TURU.test(konu)) {
    const tamSayisi = ek?.tam ?? (tam ? uyan.length : 0);
    uyan.splice(0, tamSayisi, ...uyan.slice(0, tamSayisi).sort((x, y) => gunu(y).localeCompare(gunu(x))));
  }
  // Konu yoksa istenen en yenilerdir: birkaç liste birlikte güne göre dizilir.
  if (aranan.length === 0) uyan.sort((x, y) => gunu(y).localeCompare(gunu(x)));
  // Numarasıyla sorulan belge her zaman öndedir; anlam ve söz yalnız kalanı dizer.
  const numarali = numarasiYazili(konu, adaylar);
  if (numarali.length > 0) uyan.splice(0, uyan.length, ...[...uyan.filter((s) => numarali.includes(s)), ...numarali.filter((s) => !uyan.includes(s)), ...uyan.filter((s) => !numarali.includes(s))].slice(0, Math.max(uyan.length, numarali.length)));
  // Uyarı söz koluna göredir: anlamca yakın başlık sözü taşımayabilir.
  const supheli = yalnizMulga !== undefined || (uyan.length > 0 && aranan.length > 0 && (sozIlk === null || belirsiz(sozIlk ?? uyan[0]!)));
  if (supheli) a.uyarilar.push("eslesme_belirsiz");
  // Uyarıdan sonra eklenir: uyarı söz koluna göredir.
  const konuSorusu = secim.genisler === true && aranan.length > 0 && numara === null && g.tur === undefined && yil === null && !tarihli(a) && !BELGE_NUMARASI.test(konu) && !KARAR_ISTEYEN.test(ham);
  const duzenleme = konuSorusu ? yakinDuzenlemeler(adaylar, aranan) : null;
  if (duzenleme !== null) uyan.splice(0, uyan.length, ...duzenleme.yakin, ...uyan.filter((s) => !duzenleme.yakin.includes(s)));
  anlamNotu(a, anlamDurumu, supheli || uyan.length === 0, sozIlk === null ? uyan.length : undefined);
  if (yok.length > 0) a.notlar.push(`bddk: hiçbir başlıkta geçmeyen: ${yok.map((s) => `«${s}»`).join(", ")}; başka sözle de sorabilirsiniz`);
  if (duzenleme !== null) {
    a.notlar.push(`bddk: sözlerin hepsini yalnız Kurul kararı taşıyor (${duzenleme.tam}); konuya en yakın yürürlükteki ${duzenleme.yakin.length} düzenleme de başta verildi`);
  } else if (ek !== undefined) {
    a.notlar.push(`bddk: ${ek.tam} belge sözlerin hepsini taşıyor; en yakın ${ek.yakin} belge de verildi`);
  } else if (yalnizMulga !== undefined) {
    a.notlar.push(`bddk: sözlerin hepsi yalnız mülga belgede geçiyor${yalnizMulga}`);
  } else if (!tam && uyan.length > 0) {
    a.notlar.push(`bddk: sözlerin hepsi tek başlıkta yok; en yakın ${uyan.length} belge verildi`);
  }
  if (uyan.length === 0) {
    if (numara !== null) a.notlar.push(`bddk: okunan karar listelerinde ${numara} numaralı satır görülmedi; bu, kararın olmadığını göstermez`);
    else {
      a.uyarilar.push("sorgu_dar_olabilir");
      a.notlar.push("bddk: okunan başlıklarda bulunmadı; başka sözle ya da liste adıyla sorun");
    }
    return { parca: hatali(a, "indeks_yok"), sureYetmedi };
  }
  const { sayfa = 1, sayfa_boyutu = SAYFA_BOYU } = g;
  const ogeler = uyan.slice((sayfa - 1) * sayfa_boyutu, sayfa * sayfa_boyutu);
  if (uyan.length > sayfa * sayfa_boyutu) a.notlar.push(`bddk: toplam ${uyan.length} belge; sonrası için sayfa: ${sayfa + 1}`);
  const durumlu = (harf: string): string[] => ogeler.flatMap((s) => (s.kimlik.startsWith(`bddk:${harf}`) ? [s.kimlik] : []));
  if (durumlu("t").length > 0) a.notlar.push(`bddk: taslak, yürürlükte değildir: ${durumlu("t").join(", ")}`);
  const mulgalar = ogeler.filter(mulga).map((s) => s.kimlik);
  if (mulgalar.length > 0) a.notlar.push(`bddk: mülga, yürürlükten kalkmıştır: ${mulgalar.join(", ")}`);
  const disarida = ogeler.flatMap((s) => (s.tip === "kurum_belgesi" && s.metin_durumu === "verilmiyor" ? [s.kimlik] : []));
  if (disarida.length > 0) a.notlar.push(`bddk: bağlantısı BDDK sitesinin dışında: ${disarida.join(", ")} (metin verilmez; resmî bağlantıdan ya da mevzuat_getir ile açın)`);
  return { parca: { kaynak: a.kurum, tamam: true, ogeler, toplam: uyan.length, uyarilar: [] }, sayfalama: { sayfa, boyut: sayfa_boyutu }, sureYetmedi };
}
