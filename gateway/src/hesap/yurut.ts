// Süre hesabının akışı (tasarım §5–§7): girdi → süre ve ceza yolu → kural denetimleri → sayım (`oku`) → arşivdeki madde metniyle ve kaynak nöbetinin son okumasıyla karşılaştırma → açıklamalı sonuç.
//
// Tarih verilmeyen durumların nedenlerine §6.5'teki sırayla bakılır, ilk tutan döner. Önce saf hesap, sonra arşiv (Karar 12): arşiv yalnız hesap başarılıysa okunur.
// Kaynak siteye istek gitmez; sonuç bugünle karşılaştırılmaz (`bugun` yalnız kuralın doğrulama yaşı içindir). Cümleler `metinler.ts`tedir.
//
// BİLİNMEYEN KOŞUL. `teblig` ve `tatilde_gorulur` yazılmadıysa `oku`ya `bilinmiyor` gider. `teblig: null` yalnız tebliğe bağlı olmayan sürededir: bağlı sürede `null` fiziki sayılır, tek tarih
// çıkar ve kullanıcı yanlış güne güvenirdi.

import type { ArsivBaglami } from "../arsiv/baglam";
import { GirdiHatasi } from "../girdi-hatasi";
import type { UyumDayanagi } from "../tipler";
import { DOGRULAMA_TAZELIK_GUN, HUKUKI_GORUS_UYARISI } from "../uyum/motor";
import { dayanakBaglantisi } from "../uyum/resmi-link";
import { enEski } from "../uyum/nobet";
import type { Dayanak, Katalog } from "../uyum/tipler";
import { cezaYolu, enEskiDogrulama, kendiKanunu, sureCoz, type CozulmusSure } from "./katalog";
import { gunAdi, gunEkle } from "./gun";
import { izlemeOku } from "./izleme";
import { maddeleriKarsilastir } from "./karsilastir";
import { noktaliTarihOnerisi } from "../tipler";
import { maddeAdi } from "./madde-izi";
import { adimlariYaz, BELIRSIZLIK, cezaKanunuNotu, GIRDI_SORUNU, INCELEME_NOTU, KURALSIZ_INCELEME_NOTU, NE_YAPMALI, nitelikYaz, NOT, secenekAdi, SURE_BILGISI, VARSAYIM, type AdimBaglami } from "./metinler";
import { oku, type Okuma, type OkumaGirdisi, type OkumaSonucu } from "./oku";
import { gunTuru, isGunune } from "./takvim";
import type { CezaYolu, Gun, HesapAdimi, HesapCiktisi, HesapGirdisi, HesapKosulu, HesapNedeni, HesapSuresi, KaynakliUzunluk, SureKatalogu, SureSecenegi, Takvim } from "./tipler";

export type HesapBaglami = {
  katalog: SureKatalogu;
  kurallar: Katalog;
  /** İstanbul günü. */
  bugun: Gun;
  /** `null`: arşiv kapalı; hesap yine döner, metin karşılaştırılamaz. */
  ab: ArsivBaglami | null;
};
export type HesapYaniti = { sonuc: HesapCiktisi; uyarilar: string[]; notlar: string[] };

export const IKI_TARIH_UYARISI = "iki_tarih";
export const HESAPLANAMADI_UYARISI = "hesaplanamadi";
export const METIN_KARSILASTIRILAMADI_UYARISI = "metin_karsilastirilamadi";
/**
 * Maddeler arşivdekiyle aynı, ama birine `METIN_ESKI_GUN` gündür bakılmamış (ne arşiv metninin günü ne nöbetin kaynakta son baktığı gün daha yeni) ya da nöbetin gördüğü okunamamış. Yalnız arşivin günü sayılsaydı
 * uyarı, haftada bir okunan ve değişmeyen kanunda da iki hafta sonra hep çıkardı.
 */
export const METIN_ESKI_UYARISI = "metin_eski_olabilir";
export const METIN_ESKI_GUN = 14;

// --- girdi -------------------------------------------------------------------------------------------------------------

/** Bunların dışındaki yıl yazım yanlışı sayılır (ör. `0226`). Aradaki eski ve ileri yıllarda neden döner: `kural_o_tarihte_yoktu`, `tatil_listesi_yok`. */
const [ILK_GIRDI, SON_GIRDI]: [Gun, Gun] = ["1900-01-01", "2100-12-31"];
function gunSorunu(alan: "baslangic" | "yanit_tarihi", g: string): string | null {
  try {
    gunEkle(g, 0);
  } catch {
    return GIRDI_SORUNU.gun(alan, noktaliTarihOnerisi(g));
  }
  return g < ILK_GIRDI || g > SON_GIRDI ? GIRDI_SORUNU.yil(alan, ILK_GIRDI, SON_GIRDI) : null;
}

/** Girdinin gün ve numara sorunları (`alan: açıklama`); yoksa boş. Koşul eksikliği sorun değildir, `kosul_gerekli` nedenidir. */
export function girdiSorunlari(g: HesapGirdisi): string[] {
  const yanit = g.yanit_tarihi === "yok" ? undefined : g.yanit_tarihi;
  const sorunlar = [gunSorunu("baslangic", g.baslangic), yanit === undefined ? null : gunSorunu("yanit_tarihi", yanit)].filter((s) => s !== null);
  if (g.sure === "kvkk_kurula_sikayet" && sorunlar.length === 0 && yanit !== undefined && yanit < g.baslangic) sorunlar.push(GIRDI_SORUNU.yanitErken);
  if (g.kanun_no !== undefined && !/^[1-9][0-9]{0,8}$/u.test(g.kanun_no)) sorunlar.push(GIRDI_SORUNU.kanunNo);
  return sorunlar;
}

// --- hangi süre ----------------------------------------------------------------------------------------------------------

type Durdu = { neden: HesapNedeni; ne_yapmali: string };
/** `satir`: cezanın kanunu, listede varsa. */
type Hedef = { sure: HesapSuresi; satir: CezaYolu | null };

/** Nedenler 1–3 (ve ceza listesi yayında değilse 5): girdideki süreden sayılacak süre. */
function hedefBul(g: HesapGirdisi, k: SureKatalogu): Hedef | Durdu {
  const { sure, kanun_no } = g;
  if (sure === "listede_yok") return { neden: "sure_listede_yok", ne_yapmali: NE_YAPMALI.listedeYok };
  // Dava süresi cezanın kanunuyla sorulduysa tarih verilmez, o cezanın yolu aranır (§4.3). 8 ve 9 yalnız kendi kanununun numarasını kabul eder, idari dava hiçbirini.
  const davaCezayla = (sure === "idari_dava" || kendiKanunu(sure) !== undefined) && kanun_no !== undefined && kanun_no !== kendiKanunu(sure);
  const soru = sure === "ceza_indirimli_odeme" ? "odeme" : sure === "idari_para_cezasi" || sure === "kabahat_cezasina_basvuru" || davaCezayla ? "yol" : null;
  if (soru === null) return { sure: sure as HesapSuresi, satir: null };
  if (kanun_no === undefined) return { neden: "kanun_bilinmiyor", ne_yapmali: NE_YAPMALI.kanunSorun };

  const yol = cezaYolu(k, kanun_no, soru);
  if ("sure" in yol) {
    if (sure === "idari_para_cezasi" || sure === yol.sure) return yol;
    return { neden: "baska_yol_var", ne_yapmali: NE_YAPMALI.baskaSure(kanun_no, yol.sure, sure) };
  }
  const { neden, satir } = yol;
  if (neden === "kural_yayinda_degil" && davaCezayla) return { neden, ne_yapmali: NE_YAPMALI.yolListesiYok(kanun_no, sure) };
  if (neden === "kural_yayinda_degil") return { neden, ne_yapmali: NE_YAPMALI.yayindaDegil(SURE_BILGISI[soru === "yol" ? "kabahat_cezasina_basvuru" : "ceza_indirimli_odeme"].tr_uri) };
  if (satir === null) return { neden, ne_yapmali: NE_YAPMALI.kanunTaranmadi(kanun_no, sure) };
  return { neden, ne_yapmali: neden === "baska_yol_var" ? NE_YAPMALI.baskaYol(satir, soru, g) : NE_YAPMALI.yolBelirsiz(satir, soru, sure) };
}

/** Neden 4: süreyi değiştiren koşul eksik. Süre dosyası yayında olmasa da bakılır. */
function eksikKosul(sure: HesapSuresi, g: HesapGirdisi): Durdu | null {
  if (sure === "idari_dava" && g.mahkeme === undefined) return { neden: "kosul_gerekli", ne_yapmali: NE_YAPMALI.mahkeme(g) };
  if (sure === "kvkk_kurula_sikayet" && g.yanit_tarihi === undefined) return { neden: "kosul_gerekli", ne_yapmali: NE_YAPMALI.yanitTarihi(g) };
  return null;
}

// --- sayım ----------------------------------------------------------------------------------------------------------------

type Sayim = { okuma: OkumaGirdisi; adim: AdimBaglami; dayanaklar: Dayanak[] };

/** Sayımın girdisi, adımları anlatan bağlam ve hesabın dayandığı bütün maddeler. Vergi mahkemesinin süresi dosyada yoksa `null`: idare mahkemesinin süresi onun yerine geçmez. */
function sayimKur(s: CozulmusSure, g: HesapGirdisi, { sayim, takvim }: SureKatalogu): Sayim | null {
  const vergi = s.kosullar.includes("mahkeme") && g.mahkeme === "vergi";
  const uzunluk = vergi ? s.uzunluk_vergi : s.uzunluk;
  if (uzunluk === undefined) return null;
  const vergi_tebligi = vergi || s.sure === "hakem_heyeti_itiraz"; // 6502 m.70/2: 213 m.107/A'ya göre, yapılamazsa 7201'e göre
  const teblig = s.kosullar.includes("teblig") ? (g.teblig ?? "bilinmiyor") : null;
  const tatilde_gorulur = g.tatilde_gorulur ?? "bilinmiyor"; // adli tatili olmayan rejimde `oku` bakmaz
  // `iyuk` süresinde yazılması zorunludur; orada eksikse uzamanın uygulandığı varsayılmaz
  const ara_verme = s.ara_verme ?? (s.rejim === "iyuk" ? "tartismali" : "uygulanir");
  const rejim = sayim.rejimler.find((r) => r.kod === s.rejim);
  if (rejim === undefined) throw new RangeError(`eksik_rejim: ${s.rejim}`);

  // Kurula şikâyet: yanıt gününden ve başvuru gününden (`baslangic`) iki sınır; yanıt gelmediyse yalnız ikincisi
  const basvurudan = s.ikinci_uzunluk === null ? null : { baslangic: g.baslangic, uzunluk: s.ikinci_uzunluk };
  const yanittan = basvurudan === null || g.yanit_tarihi === undefined || g.yanit_tarihi === "yok" ? null : { baslangic: g.yanit_tarihi, uzunluk };
  const sinirlar: { baslangic: Gun; uzunluk: KaynakliUzunluk }[] = basvurudan === null ? [{ baslangic: g.baslangic, uzunluk }] : [...(yanittan === null ? [] : [yanittan]), basvurudan];

  const elektronik = teblig === "elektronik" || teblig === "bilinmiyor";
  return {
    okuma: { sinirlar, rejim: s.rejim, ara_verme, teblig, tatilde_gorulur },
    adim: { takvim, rejim: s.rejim, ara_verme, uzunluk: sinirlar[0]!.uzunluk, ikinci_sinir: sinirlar[1] ?? null, teblig, vergi_tebligi, tatilde_gorulur },
    dayanaklar: [
      ...s.dayanaklar,
      ...rejim.dayanaklar,
      ...(elektronik ? sayim.elektronik_teblig.genel : []),
      ...(elektronik && vergi_tebligi ? sayim.elektronik_teblig.vergi : []),
      ...takvim.dayanaklar,
    ],
  };
}

const bayatMi = (d: Dayanak, bugun: Gun): boolean => d.dogrulama_tarihi === null || d.metin_sha256 === null || gunEkle(d.dogrulama_tarihi, DOGRULAMA_TAZELIK_GUN) < bugun;

const adresler = (dayanaklar: readonly Dayanak[]): string[] => dayanaklar.map((d) => d.tr_uri);

// --- açıklama ---------------------------------------------------------------------------------------------------------------

type Tamam = Extract<OkumaSonucu, { tur: "tamam" }>;

/** Sonucu değiştirmiş olabilecek yarım günler: son gün en erken ile en geç arasındadır; iş günü sayımında sayılan bütün günlere bakılır. */
function yarimGunler(t: Takvim, bas: Gun, son: Gun): Gun[] {
  const gunler: Gun[] = [];
  for (let g = bas; g <= son; g = gunEkle(g, 1)) if (gunTuru(t, g) === "yarim") gunler.push(g);
  return gunler;
}

/** 2577 m.8/3'ün öbür okuması (Karar 6): uzama işlediyse ve 8 Eylül'den varılan gün başkaysa. */
function sekizEylulNotu({ en_gec }: Tamam, { rejim, takvim }: AdimBaglami): string | null {
  // uzama en erken okumada işlediyse en geçte de işlemiştir: işlemeyen okuma 7 Eylül'den sonraya varamaz. Aynı güne varabilir (5 Eylül 2026 cumartesi);
  // o zaman `oku` ilk birleşimi, yani uzamanın işlediği okumayı tutar
  if (rejim !== "iyuk" || en_gec.secim.tatil_donemi === "uzamaz") return null;
  const obur = isGunune(takvim, `${en_gec.gun.slice(0, 4)}-09-08`, en_gec.secim.yarim_gun);
  // `liste_yok` yalnız tip içindir: 7 Eylül'e varan hesap o yılın listesine bakmıştır
  return obur.tur === "liste_yok" || obur.gun === en_gec.gun ? null : BELIRSIZLIK.sekizEylul(obur.gun);
}

/** Neyin belirsiz olduğu yalnız `degistiren`den okunur; `Okuma.secim` günün nasıl çıktığını söyler. */
function belirsizlikler(s: CozulmusSure, r: Tamam, a: AdimBaglami, baslangic: Gun): string[] {
  const degistirdi = (kod: Tamam["degistiren"][number]): boolean => r.degistiren.includes(kod);
  const liste: string[] = [];
  if (degistirdi("teblig")) liste.push(BELIRSIZLIK.teblig);
  if (degistirdi("ilk_gun") || degistirdi("tatil_uzamasi")) liste.push(BELIRSIZLIK.sayim(s.uzunluk.tr_uri, { ilkGun: degistirdi("ilk_gun"), uzama: degistirdi("tatil_uzamasi") }));
  if (degistirdi("yarim_gun")) {
    const gunler = yarimGunler(a.takvim, a.uzunluk.birim === "is_gunu" ? baslangic : r.en_erken.gun, r.en_gec.gun);
    liste.push(BELIRSIZLIK.yarimGun(gunler, gunTuru(a.takvim, r.en_erken.gun) === "yarim"));
  }
  if (degistirdi("tatil_donemi")) {
    const [bilinmiyor, tartismali] = [a.tatilde_gorulur === "bilinmiyor", a.ara_verme === "tartismali"];
    if (bilinmiyor) liste.push(BELIRSIZLIK.donem(a.rejim, tartismali));
    if (tartismali) liste.push(BELIRSIZLIK.tartismaliDonem(a.rejim, s.uzunluk.tr_uri));
    if ((!bilinmiyor && !tartismali) || [r.en_erken, r.en_gec].some((o) => o.secim.tatil_donemi === "kayan_gun")) liste.push(BELIRSIZLIK.kayanGun(a.rejim));
  }
  if (r.en_erken.gun !== r.en_gec.gun) liste.push(BELIRSIZLIK.ikiTarih);
  const eylul = sekizEylulNotu(r, a);
  return eylul === null ? liste : [...liste, eylul];
}

/** Başlangıç gününün kaç gün yanlış yazılmış olabileceği: kapıya yapıştırma ile tebliğin yapılmış sayılması arası on beş gündür (7201 m.20), elektronik tebliğde beş (m.7/a). */
const BASLANGIC_PAYI_GUN = 15;

/**
 * Tatil dönemi uzaması sıralamayı bozar: 31 Ağustos'ta biten süre 7 Eylül'e uzar, 1 Eylül'de biten uzamaz. Erken günü yazan geç tarih alabilir, karşı tarafı bekleyen de
 * geç günü yazıp erken tarih alabilir. Yakındaki bir başlangıç böyle bir gün veriyorsa en yakını yazılır.
 */
function kaymaVarsayimlari(r: Tamam, okuma: OkumaGirdisi, takvim: Takvim, baslangic: Gun): string[] {
  const kaydir = (n: number): Tamam | null => {
    const s = oku({ ...okuma, sinirlar: okuma.sinirlar.map((x) => ({ ...x, baslangic: gunEkle(x.baslangic, n) })) }, takvim);
    return s.tur === "tamam" ? s : null;
  };
  const gecUzadi = r.en_gec.secim.tatil_donemi !== "uzamaz";
  const liste: string[] = [];
  // hiçbir okuma uzamadıysa geç başlayan süre erkene, en geç gün zaten uzamışsa erken başlayan süre geçe kaymaz
  for (let n = 1; n <= BASLANGIC_PAYI_GUN && r.donem_uygulandi; n++) {
    const gun = kaydir(n)?.en_erken.gun;
    if (gun === undefined || gun >= r.en_erken.gun) continue;
    liste.push(VARSAYIM.gecBaslarsa(okuma.rejim, gunEkle(baslangic, n), gun));
    break;
  }
  for (let n = 1; n <= BASLANGIC_PAYI_GUN && !gecUzadi; n++) {
    const gun = kaydir(-n)?.en_gec.gun;
    if (gun === undefined || gun <= r.en_gec.gun) continue;
    liste.push(VARSAYIM.erkenBaslarsa(okuma.rejim, gunEkle(baslangic, -n), gun));
    break;
  }
  return liste;
}

/** Girdideki koşulların sonuca etkisi; süre dosyasının varsayımlarından önce yazılır. */
function kosulVarsayimlari(r: Tamam, { okuma, adim }: Sayim, baslangic: Gun): string[] {
  const { rejim, teblig, tatilde_gorulur, takvim } = adim;
  const donemliRejim = rejim === "hmk" || rejim === "iyuk";
  const liste: string[] = [];
  if (teblig === "elektronik") liste.push(VARSAYIM.elektronik);
  if (teblig === "fiziki") liste.push(VARSAYIM.fiziki(donemliRejim));
  if (teblig === "bilinmiyor" && !r.degistiren.includes("teblig")) liste.push(VARSAYIM.tebligBilinmiyor);
  if (donemliRejim && tatilde_gorulur === "hayir" && r.donem_uygulandi && !r.degistiren.includes("tatil_donemi")) liste.push(VARSAYIM.uzamaVar(rejim));
  if (donemliRejim && tatilde_gorulur === "evet") {
    const uzasaydi = oku({ ...okuma, tatilde_gorulur: "hayir" }, takvim);
    if (uzasaydi.tur === "tamam" && uzasaydi.en_gec.gun !== r.en_gec.gun) liste.push(VARSAYIM.uzamaYok(rejim, adim.ara_verme === "tartismali", uzasaydi.en_gec.gun));
  }
  // yalnız dönemin uzattığı rejimde ve sonuç ağustos sonu ile eylül başı arasındayken olabilir
  if (donemliRejim && r.en_gec.gun.slice(5, 7) === "09") liste.push(...kaymaVarsayimlari(r, okuma, takvim, baslangic));
  return liste;
}

function adimlar(r: Tamam, a: AdimBaglami): HesapAdimi[] {
  const yaz = (etiket: HesapAdimi["okuma"], o: Okuma): HesapAdimi[] => adimlariYaz(o, a).map((x) => ({ okuma: etiket, ...x }));
  return r.en_erken.gun === r.en_gec.gun ? yaz("tek", r.en_erken) : [...yaz("en_erken", r.en_erken), ...yaz("en_gec", r.en_gec)];
}

const KOSULLAR: readonly HesapKosulu[] = ["teblig", "tatilde_gorulur", "mahkeme", "kanun_no", "yanit_tarihi"];
/** Verilen ama bu sürede kullanılmayan koşullar. `bilinmiyor` koşul vermek sayılmaz; 8 ve 9'da `kanun_no` sürenin doğru seçildiğini gösterir, kullanılmış sayılır. */
const kullanilmayanNotlari = (s: CozulmusSure, g: HesapGirdisi): string[] =>
  KOSULLAR.filter((alan) => g[alan] !== undefined && g[alan] !== "bilinmiyor" && !s.kosullar.includes(alan) && !(alan === "kanun_no" && kendiKanunu(s.sure) !== undefined)).map(NOT.kullanilmadi);

const yanitDayanagi = (d: Dayanak): UyumDayanagi => {
  const { tertip: _tertip, resmi_link: _acikBaglanti, ...gerisi } = d;
  return { ...gerisi, resmi_link: dayanakBaglantisi(d) };
};
const gunNesnesi = (tarih: Gun) => ({ tarih, gun_adi: gunAdi(tarih) });

// --- akış --------------------------------------------------------------------------------------------------------------------

/**
 * Süreyi hesaplar. Ağa çıkmaz; arşiv hatası hesabı düşürmez.
 * @throws GirdiHatasi gün ya da numara bozuksa (bkz. `girdiSorunlari`).
 * @throws RangeError katalog bozuksa (tanınmayan birim, eksik sayım rejimi…). Derleyici bunu engeller; araç yine de iç hata yakalayıcısıyla sarmalıdır.
 */
export async function sureHesapla(g: HesapGirdisi, { katalog, kurallar, bugun, ab }: HesapBaglami): Promise<HesapYaniti> {
  const sorunlar = girdiSorunlari(g);
  if (sorunlar.length > 0) throw new GirdiHatasi(sorunlar);

  const hedef = hedefBul(g, katalog);
  const sure: SureSecenegi = "sure" in hedef ? hedef.sure : g.sure;
  const s = "sure" in hedef ? sureCoz(katalog, kurallar, hedef.sure) : null;
  const notlar = "sure" in hedef && g.sure === "idari_para_cezasi" ? [NOT.yonlendirildi(g.kanun_no!, hedef.sure)] : [];

  const durdu = ({ neden, ne_yapmali }: Durdu, metin_karsilastirma: HesapCiktisi["metin_karsilastirma"] = { durum: "yapilmadi", arsiv_metin_tarihi: null }): HesapYaniti => ({
    sonuc: {
      sure,
      ad: s?.ad ?? secenekAdi(sure),
      durum: "hesaplanamadi",
      en_erken: null,
      en_gec: null,
      neden,
      ne_yapmali,
      baslangic: { tarih: g.baslangic, olay: s?.baslangic_olayi ?? null },
      kullanim: null,
      adimlar: [],
      belirsizlikler: [],
      varsayimlar: [],
      kapsamaz: [],
      nitelik: s === null ? null : nitelikYaz(s.nitelik),
      dayanaklar: [],
      surum: s?.surum ?? null,
      dogrulama_tarihi: s?.dogrulama_tarihi ?? null,
      inceleme_notu: s === null ? KURALSIZ_INCELEME_NOTU : INCELEME_NOTU,
      metin_karsilastirma,
      tatil_listesi: { yillar: [], kaynak: null, alinma_tarihi: null },
    },
    uyarilar: [HUKUKI_GORUS_UYARISI, HESAPLANAMADI_UYARISI],
    notlar,
  });

  if ("neden" in hedef) return durdu(hedef);
  const eksik = eksikKosul(hedef.sure, g);
  if (eksik !== null) return durdu(eksik);
  const sayim = s === null ? null : sayimKur(s, g, katalog);
  if (s === null || sayim === null) return durdu({ neden: "kural_yayinda_degil", ne_yapmali: NE_YAPMALI.yayindaDegil(SURE_BILGISI[hedef.sure].tr_uri) });

  const { dayanaklar } = sayim;
  const bayatlar = dayanaklar.filter((d) => bayatMi(d, bugun));
  if (bayatlar.length > 0) return durdu({ neden: "kural_bayat", ne_yapmali: NE_YAPMALI.bayat(adresler(bayatlar), enEskiDogrulama(bayatlar), DOGRULAMA_TAZELIK_GUN) });
  if (g.baslangic < s.gecerli_baslangic) return durdu({ neden: "kural_o_tarihte_yoktu", ne_yapmali: NE_YAPMALI.oTarihteYoktu(s.gecerli_baslangic, s.gecerli_baslangic_notu) });

  const r = oku(sayim.okuma, katalog.takvim);
  if (r.tur === "liste_yok") return durdu({ neden: "tatil_listesi_yok", ne_yapmali: NE_YAPMALI.listeYok(r.yil, Object.keys(katalog.takvim.dini), s.uzunluk.tr_uri) });

  const [arsiv, izleme] = await Promise.all([
    maddeleriKarsilastir(
      ab,
      dayanaklar.map(({ tr_uri, metin_sha256, tertip }) => ({ tr_uri, metin_sha256: metin_sha256!, tertip })),
    ),
    izlemeOku(ab, dayanaklar, { kurallar, katalog }),
  ]);
  const { arsiv_metin_tarihi } = arsiv;
  const kaynakta = izleme.degisen.filter(({ ad }) => !arsiv.degisen.includes(ad));
  const degisen = [...arsiv.degisen, ...kaynakta.map(({ ad }) => ad)];
  if (degisen.length > 0) {
    const ne_yapmali = NE_YAPMALI.degismis(arsiv.degisen, kaynakta, adresler(dayanaklar).filter((u) => degisen.includes(maddeAdi(u))));
    return durdu({ neden: "madde_degismis", ne_yapmali }, { durum: "degismis", arsiv_metin_tarihi });
  }

  const ikiTarih = r.en_erken.gun !== r.en_gec.gun;
  const karsilastirilamadi = arsiv.durum === "karsilastirilamadi";
  /** Gelecekteki gün (saat ya da veri bozulmuş) tazelik göstermez. */
  const taze = (gun: Gun | null | undefined): boolean => gun !== null && gun !== undefined && gun <= bugun && gunEkle(gun, METIN_ESKI_GUN) >= bugun;
  const eskiler = adresler(dayanaklar).filter((_, i) => izleme.okunamadi || !(taze(arsiv.gunler[i]) || taze(izleme.okumalar[i])));
  const bakilan = enEski(izleme.okumalar.map((gun) => (gun !== null && gun > bugun ? null : gun)));
  const dogrulama = enEskiDogrulama(dayanaklar)!; // bayat dayanak yok: hepsi dolu
  const cezaNotu = cezaKanunuNotu(hedef.satir);
  return {
    sonuc: {
      sure,
      ad: s.ad,
      durum: ikiTarih ? "iki_tarih" : "tek_tarih",
      en_erken: gunNesnesi(r.en_erken.gun),
      en_gec: gunNesnesi(r.en_gec.gun),
      neden: null,
      ne_yapmali: null,
      baslangic: { tarih: g.baslangic, olay: s.baslangic_olayi },
      kullanim: s.kullanim,
      adimlar: adimlar(r, sayim.adim),
      belirsizlikler: belirsizlikler(s, r, sayim.adim, g.baslangic),
      varsayimlar: [...kosulVarsayimlari(r, sayim, g.baslangic), ...s.varsayimlar],
      kapsamaz: [...(cezaNotu === null ? [] : [cezaNotu]), ...s.kapsamaz],
      nitelik: nitelikYaz(s.nitelik),
      dayanaklar: dayanaklar.map(yanitDayanagi),
      surum: s.surum,
      dogrulama_tarihi: dogrulama,
      inceleme_notu: INCELEME_NOTU,
      metin_karsilastirma: { durum: arsiv.durum, arsiv_metin_tarihi },
      tatil_listesi: { yillar: r.bakilan_yillar, kaynak: katalog.takvim.kaynak, alinma_tarihi: katalog.takvim.alinma_tarihi },
    },
    uyarilar: [HUKUKI_GORUS_UYARISI, ...(ikiTarih ? [IKI_TARIH_UYARISI] : []), ...(karsilastirilamadi ? [METIN_KARSILASTIRILAMADI_UYARISI] : eskiler.length > 0 ? [METIN_ESKI_UYARISI] : [])],
    notlar: [
      ...notlar,
      ...kullanilmayanNotlari(s, g),
      karsilastirilamadi ? NOT.karsilastirilamadi(s.uzunluk.tr_uri, dogrulama) : NOT.ayni(arsiv_metin_tarihi, izleme.okunamadi ? "okunamadi" : bakilan, eskiler, s.uzunluk.tr_uri),
      ...(izleme.bekleyen.length === 0 ? [] : [NOT.bekleyen(izleme.bekleyen)]),
    ],
  };
}
