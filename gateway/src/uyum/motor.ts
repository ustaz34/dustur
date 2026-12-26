// Uyum motoru (spec §5.3, §5.4, §6): derlenmiş kural kataloğunu ve bir proje profilini alır, yükümlülükleri çıkarır.
//
// Saf modül: ağ yok, ortam yok, günlük yok, saat yok (`simdi` çağıranca verilir). Aynı katalog + profil + girdi her zaman bayt bayt aynı çıktıyı verir:
// kurallar kimliğe göre (UTF-16 kod birimi sırası; kimlikler yalnız ASCII olduğundan kod noktası sırasıyla aynı) işlenir, bütün listeler sıralıdır, nesne anahtar sırası sabittir ve çıktı katalogla bellek paylaşmaz.
//
// Karar vermez, "uygundur" demez: hiçbir çıktı yükümlülük yokluğunu uygunluk olarak sunmaz (`veri_yeri` yokluktan `belirlenemedi` üretir) ve her çıktı
// `hukuki_gorus_degildir` uyarısını taşır.
//
// `alanlar` süzgeci: `yukumlulukler[]` ve `kosullu[]` süzgeçteki kurallara göre hesaplanır; `kapsam_disi` ile `veri_yeri` İSE süzgeçten bağımsız, bütün (taslak
// olmayan) kurallar üzerinden hesaplanır (son inceleme R2 I-2: süzgeç yalnız GÖRÜNÜMÜ daraltır, "katalogda bu alan için kural yok" demek değildir). Böylece süzgeç
// yüzünden başka alandaki daha kısıtlayıcı bir veri yeri kuralı görülmeyip yanlış güvence verilmez (`veri_yeri.gerekce` bu yüzden `yukumlulukler[]` dışındaki kuralları da anabilir).
//
// Taslak kural HİÇBİR ÇIKTIDA görünmez (kimlik, başlık, içerik, tetik); tek istisna dolaylıdır ve içeriksizdir (son inceleme R2 I-3): `veri_nerede_durabilir` sorulduğunda tetiği
// doğru olan bir taslak veri yeri kuralı (tetiği bilinmeyen taslak sayılmaz), hesaplanan değerden DAHA KISITLAYICIYSA değer `belirlenemedi` olur, `veri_yeri.dogrulanmamis_kisit: true` işaretlenir ve ipucu
// `require_human_review` olur; taslağın kimliği ya da metni yanıta girmez.
//
// Profil içi çelişkiler (R2 I-6): `profil_celiskisi:<a>+<b>` uyarıları yalnız uyarıdır; yükümlülük/koşullu/veri yeri sonucunu DEĞİŞTİRMEZ (profil olduğu gibi değerlendirilir).
//
// Çağıranın sorumlulukları (motor savunmacı davranır ama doğrulamayı üstlenmez): `alanlar` adları `KURAL_ALANLARI` kapalı sözlüğüne göre doğrulanır (motor
// tanınmayan adı sessizce "hiçbir kural" sayar, uyarı üretmez; `[]` süzgeç yok demektir); katalog yüklenirken `Katalog.parse` çalıştırılır. Bozuk bir tetik
// motorda `TypeError` ile durur (kural atlanmaz); geçersiz `simdi` `RangeError` verir.

import { bilinenDeger, tetikAlanlari, tetikDegerlendir } from "./tetik";
import { DONEN_DURUMLAR, PROFIL_ALANLARI, type Istisna, type Katalog, type Kural, type ProfilAlani, type ProjeProfili, type Tetik, type VeriYeri } from "./tipler";

/** Dayanak doğrulamasının tazelik sınırı (gün); aşılırsa kural `bayat_kural:<kimlik>` uyarısıyla döner. */
export const DOGRULAMA_TAZELIK_GUN = 180;

export const HUKUKI_GORUS_UYARISI = "hukuki_gorus_degildir";
export const bayatKuralUyarisi = (kimlik: string): string => `bayat_kural:${kimlik}`;

/** `uyum_kontrol`ün yanıtladığı sorular (kapalı sözlük). `veri_nerede_durabilir` burada, `ne_kadar_saklanir` `uyum/saklama.ts`te yanıtlanır ve `kapsam_disi`na hiç girmez. */
export const SORULAR = ["veri_nerede_durabilir", "ne_kadar_saklanir"] as const;
export type Soru = (typeof SORULAR)[number];

export type Ipucu = "require_human_review" | "proceed_with_caveat";

export type YukumlulukKaydi = Pick<
  Kural,
  "kimlik" | "surum" | "baslik" | "alan" | "yukumluluk" | "parametreler" | "dayanaklar" | "durum" | "lisans_gerektirir" | "celiski_taramasi" | "celiski_notu"
> & { bayat: boolean; istisnalar: Istisna[] };

/**
 * Tetiği "bilinmiyor" olan kural. `netlestiren_alanlar`: bilinirse sonucu belirleyebilecek profil alanları; `tetik`: kuralın tetiği olduğu gibi (kopya), yani
 * çağıran hangi değerin kuralı geçerli kıldığını görebilir.
 */
export type KosulluYukumluluk = YukumlulukKaydi & { netlestiren_alanlar: ProfilAlani[]; tetik: Tetik };

export type UyumDegerlendirmesi = {
  katalog_surumu: string;
  /** Tetiği "dogru" olan, durumu `taslak` olmayan kurallar; kimliğe göre sıralı. */
  yukumlulukler: YukumlulukKaydi[];
  /** Tetiği "bilinmiyor" olan kurallar; `netlestiren_alanlar` bilinirse kuralın geçerli olup olmadığı belli olur, `tetik` hangi değerin geçerli kıldığını gösterir. */
  kosullu: KosulluYukumluluk[];
  /**
   * Yalnız `sorular` içinde `veri_nerede_durabilir` varsa; yoksa `null`. `gerekce` kural kimlikleridir (kimliğe göre sıralı).
   * Değer yalnız tetiklenen kurallardan gelir ve bekleyen (tetiği bilinmiyor) daha kısıtlayıcı bir kural varsa `belirlenemedi` olur; bkz. `uyumDegerlendir`.
   * `dogrulanmamis_kisit: true`: değeri `belirlenemedi` yapan (ya da `belirlenemedi`yi pekiştiren) daha kısıtlayıcı bir kuralın kaynağı henüz doğrulanmadığı için kural yanıtta GÖRÜNMEZ (kimliği `gerekce`de de yoktur).
   */
  veri_yeri: { deger: VeriYeri; gerekce: string[]; dogrulanmamis_kisit?: true } | null;
  /**
   * Profilde dolu olup (taslak olmayan) hiçbir kuralın tetiğinde geçmeyen alanlar + yanıtlanamayan sorular; sıralı. `alanlar` süzgecinden BAĞIMSIZDIR (R2 I-2):
   * başka bir alandaki kuralın kapsadığı alan "kapsam dışı" değildir.
   */
  kapsam_disi: string[];
  /**
   * `hukuki_gorus_degildir` her zaman (ilk sırada); ardından döndürülen kurallar için `bayat_kural:<kimlik>` (kimliğe göre sıralı); ardından profil içi çelişkiler
   * için `profil_celiskisi:<a>+<b>` (sıralı; yalnız uyarı, sonucu değiştirmez).
   */
  uyarilar: string[];
  ipucu: Ipucu;
};

export type DegerlendirmeGirdisi = {
  /**
   * Kural alanı süzgeci (`kvkk`, `e_ticaret`, …). Yok ya da boşsa süzgeç yoktur. Süzgeç dışı kural `yukumlulukler[]`/`kosullu[]` içine girmez. `kapsam_disi` ve
   * `veri_yeri` süzgeçten BAĞIMSIZDIR: ikisi de bütün kurallar üzerinden hesaplanır (dosya başlığına ve `UyumDegerlendirmesi.kapsam_disi` notuna bak).
   */
  alanlar?: readonly string[];
  sorular?: readonly Soru[];
  /** Bayatlık hesabının "şimdi"si; motor saati kendisi okumaz. */
  simdi: Date;
};

// --- yardımcılar -------------------------------------------------------------------------------------------------------

/** Dönebilen kural durumları (allowlist): `taslak` ve tanınmayan her durum asla dönmez. Liste `tipler.ts` `DONEN_DURUMLAR`ın tek kaynağıdır. */
const DONEN_DURUM_KUMESI: ReadonlySet<string> = new Set<string>(DONEN_DURUMLAR);

const VERI_YERI_SIRASI = { serbest: 0, kosullu: 1, yurt_ici_zorunlu: 2 } as const;
type VeriYeriEtkisi = keyof typeof VERI_YERI_SIRASI;

const GUN_MS = 86_400_000;
const TARIH_DESENI = /^(\d{4})-(\d{2})-(\d{2})$/u;

/**
 * `YYYY-AA-GG` → UTC takvim günü numarası (1970-01-01 = 0); gerçek bir takvim günü değilse `null`. `Date.UTC` imkânsız tarihleri ileri kaydırır (2026-02-30 → 03-02,
 * 2026-13-01 → 2027-01-01) ve 0–99 yıllarını 1900'lere çevirir; bu yüzden sonuç ISO dizeye geri çevrilip girdiyle karşılaştırılır, tutmuyorsa `null`.
 */
const gunNumarasi = (tarih: string | null): number | null => {
  if (tarih === null) return null;
  const e = TARIH_DESENI.exec(tarih);
  if (e === null) return null;
  const ms = Date.UTC(Number(e[1]), Number(e[2]) - 1, Number(e[3]));
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== tarih) return null;
  return Math.round(ms / GUN_MS);
};

/**
 * Bayatlık: kuralın HERHANGİ bir dayanağının (istisnalarının dayanakları dâhil) doğrulaması UTC takvim günü olarak 180 günden fazla önceyse (`+180` bayat değil, `+181` bayat).
 * Doğrulama tarihi yok ya da çözülemiyorsa (taslak olmayan kuralda olmaması gerekir) ya da dayanak yoksa bayat sayılır: doğrulanmamış tazelik iddia edilmez.
 */
const bayatMi = (kural: Kural, bugun: number): boolean =>
  kural.dayanaklar.length === 0 ||
  [...kural.dayanaklar, ...(kural.istisnalar ?? []).map((i) => i.dayanak)].some((d) => {
    const gun = gunNumarasi(d.dogrulama_tarihi);
    return gun === null || bugun - gun > DOGRULAMA_TAZELIK_GUN;
  });

/** Kural, `simdi`nin UTC gününde bayat mı: yanıtta süzgeç dışından kullanılan kural için (motor yalnız döndürdüğü kuralların uyarısını yazar). */
export const kuralBayatMi = (kural: Kural, simdi: Date): boolean => bayatMi(kural, Math.floor(simdi.getTime() / GUN_MS));

const kimligeGore = (a: Kural, b: Kural): number =>
  a.kimlik < b.kimlik ? -1 : a.kimlik > b.kimlik ? 1 : a.surum - b.surum;

const kodBirimineGore = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const kayitUret = (k: Kural, bayat: boolean): YukumlulukKaydi => ({
  kimlik: k.kimlik,
  surum: k.surum,
  baslik: k.baslik,
  alan: k.alan,
  yukumluluk: k.yukumluluk,
  parametreler: structuredClone(k.parametreler),
  dayanaklar: structuredClone(k.dayanaklar),
  durum: k.durum,
  lisans_gerektirir: k.lisans_gerektirir,
  celiski_taramasi: k.celiski_taramasi,
  celiski_notu: structuredClone(k.celiski_notu),
  bayat,
  istisnalar: structuredClone(k.istisnalar ?? []),
});

const veriYeriEtkisiVarMi = (k: Kural): k is Kural & { veri_yeri_etkisi: VeriYeriEtkisi } =>
  k.veri_yeri_etkisi !== null && k.veri_yeri_etkisi !== undefined && Object.hasOwn(VERI_YERI_SIRASI, k.veri_yeri_etkisi);

// --- profil içi çelişkiler (R2 I-6) -------------------------------------------------------------------------------------------

/** `profil_celiskisi:<a>+<b>` (`a` ve `b` profil alan adlarıdır). Bkz. `tipler.ts` `BILINEN_UYARI_ONEKLERI`. */
export const profilCeliskisiUyarisi = (a: ProfilAlani, b: ProfilAlani): string => `profil_celiskisi:${a}+${b}`;

const doluDizi = (v: unknown): boolean => Array.isArray(v) && v.length > 0;

/**
 * Profilde AÇIKÇA bildirilmiş değerlerin birbiriyle bağdaşmadığı çiftler (tanım gereği çelişkiler; bir alan eksik ya da "bilinmiyor" ise çelişki sayılmaz). Motor çelişkiyi çözmez, profili
 * olduğu gibi değerlendirir; yalnız `profil_celiskisi:<a>+<b>` uyarısı verir ki ajan profili düzeltsin (örn. `yurt_disi_aktarim: false` iken `aktarim_dayanagi` yazılıysa aktarım kuralları dönmez).
 *
 * YALNIZ KESİN çelişkiler vardır (son inceleme turu 2, N-M2: yanlış pozitif ajanı doğru profili "düzeltmeye" iter): alan tanımları ya da hukuk bunu kesin yapıyorsa. Bu yüzden `odeme_alma` ↔
 * `odeme_hizmeti_sunma` (kendi satışı olmayan ödeme kuruluşu meşrudur) ve `kamu_kurumu_musterisi` ↔ `sektor: kamu` (kamu sektörü projesinin müşterisi kamu kurumu olmayabilir) çiftleri
 * YOKTUR; yurt dışı sunucu ↔ `yurt_disi_aktarim: false` çifti yalnız kişisel veri YOKTUR denmediğinde çelişkidir (kişisel veri yoksa aktarım da yoktur).
 *
 * `elektronik_ticaret: false` + `aracilik_hizmeti: true` tanım gereği çelişkidir: aracı, başkalarının ticaretine elektronik ticaret ortamını sağlayandır (6563 m.2/1-d) ve ortam sağlamak da
 * çevrim içi ticari faaliyettir (m.2/1-a); kendisi satmayan ilan platformu da `true` yazar. Tersi (kendi mağazası, aracılık yok) çelişki değildir.
 *
 * `isletme_turu: yok` ile satış (`elektronik_ticaret`, `aracilik_hizmeti`, `b2c_satis`) bağdaşmaz: e-ticaret iktisadi ve ticari faaliyettir (6563 m.2/1-a). `yok` yazana saklama kuralları
 * dönmez; uyarı bunu sessiz bırakmaz. Reklam geliri olan kişisel site de uyarı alır: orada da `yok` doğru yanıt olmayabilir.
 */
const PROFIL_CELISKILERI: ReadonlyArray<readonly [ProfilAlani, ProfilAlani, (p: ProjeProfili) => boolean]> = [
  ["kisisel_veri", "ozel_nitelikli_veri", (p) => bilinenDeger(p, "kisisel_veri") === false && bilinenDeger(p, "ozel_nitelikli_veri") === true],
  ["kisisel_veri", "yurt_ici_aktarim", (p) => bilinenDeger(p, "kisisel_veri") === false && bilinenDeger(p, "yurt_ici_aktarim") === true],
  ["kisisel_veri", "isleme_sartlari", (p) => bilinenDeger(p, "kisisel_veri") === false && doluDizi(bilinenDeger(p, "isleme_sartlari"))],
  ["yurt_disi_aktarim", "aktarim_dayanagi", (p) => bilinenDeger(p, "yurt_disi_aktarim") === false && bilinenDeger(p, "aktarim_dayanagi") !== undefined],
  ["yurt_disi_aktarim", "aktarim_kurul_izni", (p) => bilinenDeger(p, "yurt_disi_aktarim") === false && bilinenDeger(p, "aktarim_kurul_izni") === true],
  [
    "yurt_disi_aktarim",
    "sunucu_ulkeleri",
    (p) => {
      const ulkeler = bilinenDeger(p, "sunucu_ulkeleri");
      // kişisel veri açıkça YOK ise yurt dışı sunucu bir aktarım doğurmaz (çelişki değil); eksik ya da "bilinmiyor" ise aktarım olabilir
      return bilinenDeger(p, "kisisel_veri") !== false && bilinenDeger(p, "yurt_disi_aktarim") === false && Array.isArray(ulkeler) && ulkeler.some((u) => u !== "TR");
    },
  ],
  ["sektor", "banka_hizmet_saglayicisi", (p) => bilinenDeger(p, "sektor") === "bankacilik" && bilinenDeger(p, "banka_hizmet_saglayicisi") === true], // iki rol aynı değildir (SEKTOR_ACIKLAMASI)
  ["elektronik_ticaret", "aracilik_hizmeti", (p) => bilinenDeger(p, "elektronik_ticaret") === false && bilinenDeger(p, "aracilik_hizmeti") === true], // 6563 m.2/1-a, d
  ["isletme_turu", "elektronik_ticaret", (p) => bilinenDeger(p, "isletme_turu") === "yok" && bilinenDeger(p, "elektronik_ticaret") === true],
  ["isletme_turu", "aracilik_hizmeti", (p) => bilinenDeger(p, "isletme_turu") === "yok" && bilinenDeger(p, "aracilik_hizmeti") === true],
  ["isletme_turu", "b2c_satis", (p) => bilinenDeger(p, "isletme_turu") === "yok" && bilinenDeger(p, "b2c_satis") === true],
];

/** Profildeki çelişki uyarıları (sıralı, tekrarsız); çelişki yoksa boş. Saf ve belirlenimcidir. */
export function profilCeliskileri(p: ProjeProfili): string[] {
  return PROFIL_CELISKILERI.filter(([, , celisiyor]) => celisiyor(p))
    .map(([a, b]) => profilCeliskisiUyarisi(a, b))
    .sort(kodBirimineGore);
}

// --- motor -------------------------------------------------------------------------------------------------------------

export function uyumDegerlendir(k: Katalog, p: ProjeProfili, g: DegerlendirmeGirdisi): UyumDegerlendirmesi {
  if (!(g.simdi instanceof Date) || Number.isNaN(g.simdi.getTime())) {
    throw new RangeError("uyumDegerlendir: 'simdi' geçerli bir Date olmalı");
  }
  const bugun = Math.floor(g.simdi.getTime() / GUN_MS);
  const suzgec = g.alanlar !== undefined && g.alanlar.length > 0 ? new Set<string>(g.alanlar) : null;
  const sorular = new Set<string>(g.sorular ?? []);

  const veriSorusu = sorular.has("veri_nerede_durabilir");

  // Yalnız dönebilen durumdaki kurallar işlenir (taslak ve tanınmayan durum asla). Kimliğe göre sıra: katalogdaki sıra çıktıyı etkilemez.
  const uygunlar = k.kurallar.filter((r) => DONEN_DURUM_KUMESI.has(r.durum)).sort(kimligeGore);

  const dogrular: Kural[] = []; // süzgeçteki, tetiği doğru kurallar
  const yukumlulukler: YukumlulukKaydi[] = [];
  const kosulluKayitlari: KosulluYukumluluk[] = [];
  const kapsananAlanlar = new Set<ProfilAlani>(); // bütün (taslak olmayan) kuralların tetiklerinde geçen alanlar: `alanlar` süzgecinden BAĞIMSIZ (R2 I-2)
  const veriDogrulari: Array<Kural & { veri_yeri_etkisi: VeriYeriEtkisi }> = []; // süzgeçten BAĞIMSIZ (aşağıdaki nota bak)
  const veriBilinmeyenleri: Array<Kural & { veri_yeri_etkisi: VeriYeriEtkisi }> = []; // tetiği bilinmiyor olanlar (bekleyen)
  // Taslak veri yeri kuralları: ASLA yanıta girmez (kimlik, içerik); yalnız "daha kısıtlayıcı doğrulanmamış bir hüküm olabilir" bilgisini (içeriksiz) üretir (R2 I-3).
  const taslakVeriKurallari = veriSorusu ? k.kurallar.filter((r) => r.durum === "taslak" && veriYeriEtkisiVarMi(r)) : [];

  for (const kural of uygunlar) {
    for (const alan of tetikAlanlari(kural.tetik)) kapsananAlanlar.add(alan);
    const suzgecte = suzgec === null || suzgec.has(kural.alan);
    const veriAdayi = veriSorusu && veriYeriEtkisiVarMi(kural);
    if (!suzgecte && !veriAdayi) continue;

    const sonuc = tetikDegerlendir(kural.tetik, p);
    if (veriAdayi) {
      if (sonuc.sonuc === "dogru") veriDogrulari.push(kural as Kural & { veri_yeri_etkisi: VeriYeriEtkisi });
      else if (sonuc.sonuc === "bilinmiyor") veriBilinmeyenleri.push(kural as Kural & { veri_yeri_etkisi: VeriYeriEtkisi });
    }
    if (!suzgecte) continue;

    if (sonuc.sonuc === "dogru") {
      dogrular.push(kural);
      yukumlulukler.push(kayitUret(kural, bayatMi(kural, bugun)));
    } else if (sonuc.sonuc === "bilinmiyor") {
      kosulluKayitlari.push({
        ...kayitUret(kural, bayatMi(kural, bugun)),
        netlestiren_alanlar: sonuc.bilinmeyenAlanlar,
        tetik: structuredClone(kural.tetik),
      });
    }
  }

  // kapsam dışı: profilde dolu ama hiçbir tetikte geçmeyen alanlar; kuralı olmayan sorular
  const kapsamDisi = new Set<string>(PROFIL_ALANLARI.filter((alan) => bilinenDeger(p, alan) !== undefined && !kapsananAlanlar.has(alan)));
  for (const soru of sorular) {
    if (!(SORULAR as readonly string[]).includes(soru)) kapsamDisi.add(soru);
  }

  // Veri yeri: yalnız sorulursa. `alanlar` süzgeci veri yerini DARALTMAZ (dosya başlığına bak).
  //   - Daha kısıtlayıcı TASLAK kural (tetiği doğru; etkisi `maks`tan, hiçbir kural tetiklenmediyse `serbest`ten kısıtlayıcı) varsa değer `belirlenemedi` olur ve
  //     `dogrulanmamis_kisit` işaretlenir (R2 I-3): taslağın içeriği/kimliği gösterilmez, `gerekce` yalnız taslak olmayan kuralları söyler.
  //   - Değer yalnız TETİKLENEN (tetiği doğru) kurallardan gelir: `maks` = bunların en kısıtlayıcısı (yurt_ici_zorunlu > kosullu > serbest).
  //   - Tetiği "bilinmiyor" olan bir veri yeri kuralı `maks`tan DAHA kısıtlayıcıysa değer verilmez: o kural doğru çıkarsa sonuç değişir. Bu durumda ve hiçbir
  //     kural tetiklenmediyse `belirlenemedi` döner; asla "serbest" ya da başka bir değer değil. `maks`tan eşit ya da daha az kısıtlayıcı bekleyen kural değeri bozmaz.
  //   - `gerekce`: değer verildiyse tetiklenen kurallar; `belirlenemedi` ise tetiklenenler + bekleyenler (kimliğe göre sıralı).
  //   - Tetiklenen de bekleyen de yoksa konu katalogda karşılıksızdır: `veri_nerede_durabilir` `kapsam_disi`ne girer.
  let veriYeri: UyumDegerlendirmesi["veri_yeri"] = null;
  if (veriSorusu) {
    // eşik: tetiklenen taslak olmayan kuralların en kısıtlayıcısı (hiçbiri yoksa `serbest`: taslak `serbest` hüküm kısıtlayıcı değildir)
    const maks = veriDogrulari.reduce<VeriYeriEtkisi>((en, r) => (VERI_YERI_SIRASI[r.veri_yeri_etkisi] > VERI_YERI_SIRASI[en] ? r.veri_yeri_etkisi : en), "serbest");
    const taslakKisit = taslakVeriKurallari.some((r) => {
      // yalnız tetiği DOĞRU olan (profilin kapsamında olduğu bilinen) taslak sayılır: tetiği bilinmeyen taslak için "neyi netleştirin" demek taslağın içeriğini sızdırırdı ve
      // hemen her profili belirlenemediye çekerdi; bilinmeyen tetikli taslak, taslak olmayanlardan farklı olarak değeri bozmaz (bilinçli, R2 I-3).
      return tetikDegerlendir(r.tetik, p).sonuc === "dogru" && VERI_YERI_SIRASI[r.veri_yeri_etkisi!] > VERI_YERI_SIRASI[maks];
    });
    if (veriDogrulari.length === 0) {
      veriYeri = { deger: "belirlenemedi", gerekce: veriBilinmeyenleri.map((r) => r.kimlik) };
      if (veriBilinmeyenleri.length === 0 && !taslakKisit) kapsamDisi.add("veri_nerede_durabilir");
      if (taslakKisit) veriYeri.dogrulanmamis_kisit = true;
    } else {
      const dahaKisitlayiciBekleyenVar = veriBilinmeyenleri.some((r) => VERI_YERI_SIRASI[r.veri_yeri_etkisi] > VERI_YERI_SIRASI[maks]);
      veriYeri =
        dahaKisitlayiciBekleyenVar || taslakKisit
          ? {
              deger: "belirlenemedi",
              gerekce: (dahaKisitlayiciBekleyenVar ? [...veriDogrulari, ...veriBilinmeyenleri] : [...veriDogrulari]).sort(kimligeGore).map((r) => r.kimlik),
              ...(taslakKisit ? { dogrulanmamis_kisit: true as const } : {}),
            }
          : { deger: maks, gerekce: veriDogrulari.map((r) => r.kimlik) };
    }
  }

  const uyarilar = [
    HUKUKI_GORUS_UYARISI,
    ...[...yukumlulukler, ...kosulluKayitlari]
      .filter((y) => y.bayat)
      .map((y) => bayatKuralUyarisi(y.kimlik))
      .sort(kodBirimineGore),
    ...profilCeliskileri(p),
  ];

  // Yanıtta görünen bir yurt içi zorunluluğu ya da lisans gerektiren, tetiklenmiş kural varsa insan incelemesi (tetiği yalnız "bilinmiyor" olan kural tetiklenmiş sayılmaz).
  const insanIncelemesi =
    dogrular.some((r) => r.lisans_gerektirir || r.veri_yeri_etkisi === "yurt_ici_zorunlu") || veriYeri?.deger === "yurt_ici_zorunlu" || veriYeri?.dogrulanmamis_kisit === true;

  return {
    katalog_surumu: k.katalog_surumu,
    yukumlulukler,
    kosullu: kosulluKayitlari,
    veri_yeri: veriYeri,
    kapsam_disi: [...kapsamDisi].sort(kodBirimineGore),
    uyarilar,
    ipucu: insanIncelemesi ? "require_human_review" : "proceed_with_caveat",
  };
}
