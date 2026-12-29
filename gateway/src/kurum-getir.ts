// Listesi canlı okunan kurumun belgesini kimlikle getirme sırası (Tur 13 ve 17): künye deposu → kurumun listesi → belge. Çağrılar ve depo dışarıdan verilir; manifest kapısı, bütçe, günlük ve zarf
// `federasyon.ts: kurumMetniGetir`dedir.
//
// Belgenin adresi numarasından türetilemez, künyededir. Künye depoda (30 gün) yoksa liste okunur; numarası okunamayan Rekabet kararının adresi kimliğinde durur, ona liste gerekmez.
// Depodaki ya da önbellekteki listeden gelen künyenin adresi ölmüş olabilir (kurum dosyayı yeni adla yükler): belge `http_404` verirse liste canlıdan sorulur, adres değişmişse belge oradan açılır.
// Site numarayla arıyorsa (Rekabet, TBB, RTÜK) liste o aramanın ilk sayfasıdır; aramanın nasıl eşleştirdiği ölçülmedi. Karar döndürdüyse ve aranan numara aralarında değilse «yok» denmez (`bakilmadi`). TBB'nin
// araması esas numarasını da bulur: dönen kararın esas numarası aranan numaraysa not bunu söyler, karar «bulundu» sayılmaz (`esasiUyanlar`; aranan karar da geldiyse uyarıyı `araclar/kurum-liste.ts` yazar).
// Liste `ayristirma_kaymasi_olasi` taşıyorsa okunamayan satırı olabilir: orada çıkmayan belgeye «yok» denmez (`bakilmadi`).
// Sayfası yalnız en yeni belgeleri gösteren kurumda da (`LISTESI_KISMI`) «yok» denmez.
// Listede numarası yazmayan belge varsa bulunamayan numara onlardan birinin olabilir: ona da «yok» denmez. Yalnız ana numarası yazılan genelgenin (`5`) bölümleri (`5/1`, `5/2`) varsa istenen onlardan biri olabilir:
// belge açılmaz, adaylar kimlikleriyle sayılır (`listedeKuskulu`).
// Numarasız belgenin (`hsk:b…`) kimliği adresinden okunur. Adresi ölmüş ve kimliği listeden kalkmışsa belge yeni adla, yeni kimlikle yüklenmiş olabilir: başka belge açılmaz, not listeye gönderir.
// Liste önbellekten (12 saat) gelmişse yalnız içinde DURAN satıra kanıttır (`kaynak-onbellek.ts` KURAL): numara orada yoksa «yok»u canlı sayfa söyler, bülten arada yayımlanmış olabilir.

import type { TekSonuc } from "./federasyon";
import { BDDK_DISARIDA_NOTU, KARAR_BOLUMLERI } from "./bddk";
import { METIN_RESIMDE, NUMARA_RESIMDE, NUMARA_RESIMDE_SOZU } from "./govde-resim";
import { KOPYA_NOTU, KOPYA_YASAGI } from "./kaynak/kopya-uyarisi";
import { depoKunyesi } from "./kunye-onbellek";
import { DAMGA_GORULEMEZ, HIZMETE_OZEL, LISTESI_KISMI, oburYazim, sayiAnahtari, sayiKimligi, sinifAdi, type KurumKimligi, type ListeBelgeAyari, type ListeKurumu } from "./kurumlar";
import { istanbulZamani, type AramaSonucu, type Belge, type KurumBelgesi, type Kunye, type Sonuc } from "./tipler";

export type KurumGetirSonucu =
  | { tur: "metin"; kunye: Sonuc | null; belge: Belge; /** `bddk`: taslak ve mülga listelerine bakılamadı. */ durumBelirsiz?: true }
  /** Metni verilmiyor ya da okunamadı. */
  | { tur: "kunye"; kunye: Sonuc; not: string }
  /** `http_404`. */
  | { tur: "yok"; not: string }
  /** Yokluk kanıtlanmadı: liste isteği hakkı numaranın durabileceği bir sayfaya bakılmadan bitti, sitenin numara araması başka kararlar döndürdü ya da sayfanın okunamayan satırı olabilir. `adaylar`: istenen numaranın bölümleri. */
  | { tur: "bakilmadi"; not: string; adaylar?: readonly KurumBelgesi[] }
  /** `islem`: hatayı liste mi verdi, belge mi. */
  | { tur: "hata"; islem: "ara" | "getir"; sonuc: Extract<TekSonuc, { tamam: false }> };
type Bulunamadi = Extract<KurumGetirSonucu, { tur: "yok" | "bakilmadi" | "hata" }>;

export type Cagir = (islem: "ara" | "getir", govde: Record<string, unknown>) => Promise<TekSonuc>;
/** `canliSor` önbelleği okumaz. */
/** Belgeden sonra liste okumak için araç bütçesinde kalması gereken süre. */
const LISTE_PAYI_MS = 10_000;
/** `kalanMs`: araç bütçesinden kalan. */
type Bagimliliklar = { sor: Cagir; canliSor: Cagir; kunyeBul: (kimlik: string) => Promise<Sonuc | null>; kalanMs?: () => number };

/** Yanıtları Tur 13'te sabitlenen kurumlar (`kurum-yanitlari-sabit.test.ts`); sonraki dilimlerin genel kuralları onlara uygulanmaz. */
export const ILK_DILIM: ReadonlySet<ListeKurumu> = new Set<ListeKurumu>(["reklam", "rekabet", "spk"]);
/** Uyarlayıcının, sayfada okuyamadığı satır (ya da boş görünen sayfada kayma) olabileceğini söyleyen uyarısı. */
export const KAYMA_UYARISI = "ayristirma_kaymasi_olasi";

const OKUNAMADI_NOTU = "metni okunamadı; resmî bağlantıdan açın";
/** İstemcinin, gövde sınırını (`istemci.ts: GOVDE_AZAMI_BAYT`, 20 MB) aşan belgede verdiği ayrıntı: belge vardır, yalnız okunmamıştır. */
const GOVDE_BUYUK = "govde_cok_buyuk";
/** Hatanın ayrıntısı → not; öbür ayrıntılarda `OKUNAMADI_NOTU`. */
const METINSIZ_NOTLARI: Readonly<Record<string, string>> = {
  [KOPYA_YASAGI]: KOPYA_NOTU,
  [HIZMETE_OZEL]: "belgede «Hizmete Özel» ya da benzeri bir gizlilik sözü yazıyor, metni verilmedi; resmî bağlantıdan bakın",
  [DAMGA_GORULEMEZ]: "belgenin bir bölümü (resim sayfa ya da Word üst bilgisi) okunamıyor: gizlilik damgası denetlenemedi, metni verilmedi; resmî bağlantıdan açın",
  [METIN_RESIMDE]: "metni okunamadı: yazısı resimde kalmış olabilir; resmî bağlantıdan açın",
  [NUMARA_RESIMDE]: `metni okunamadı: ${NUMARA_RESIMDE_SOZU}; resmî bağlantıdan açın`,
  [GOVDE_BUYUK]: "belge 20 MB'tan büyük, metni okunmadı; resmî bağlantıdan açın",
};
/** Metni okunamayan belgenin notu; belgede resim varsa hatanın ayrıntısı bunu söyler. */
export const okunamadiNotu = (ayrinti?: string): string => METINSIZ_NOTLARI[ayrinti ?? ""] ?? OKUNAMADI_NOTU;
export const VERILMIYOR_NOTU = "metni verilmiyor; resmî bağlantıdan açın";
/**
 * Bir istekte siteye giden liste sayfalarının en çoğu (önbellekten okunanlar da ayrıca en çok bu kadardır). Sayfalı tek liste SPK'nınkidir: ilk sayfa numaranın yaklaşık yerini gösterir, numara atlanmışsa hesap ileri
 * kaçar ve geri dönülür. Öbür iki kurumda canlı liste zaten bir kez istenir.
 */
export const LISTE_ISTEGI_AZAMI = 3;
/** Uyarlayıcının, listenin son sayfasından sonrası istenince verdiği ayrıntı (`http_400`). */
const LISTENIN_SONRASI = "sayfa_toplamin_otesinde";
/** Ayarın belgeye verdiği durum. */
const METIN_DURUMU = { tam: "acilabilir", izinli_bolumler: "izinli_bolumler", yok: "verilmiyor" } as const satisfies Record<ListeBelgeAyari["metin"], KurumBelgesi["metin_durumu"]>;

type BelgeKunyesi = KurumBelgesi | Kunye;
const belgeKunyesiMi = (s: Sonuc | null): s is BelgeKunyesi => s !== null && (s.tip === "kurum_belgesi" || s.tip === "karar");
/**
 * Künyenin numarası istenen numara mı? Rekabet'te baştaki sıfırlar sayılmaz; künye sitenin yazdığı biçimde kalır, istenenden farklı olabilir. `tr://` adresi numaranın bütün harflerini yazmıyorsa (Bursa: `İ00.Y.001` →
 * `i00-y-001`) kimlikte adresin parçası durur, belge adresiyle tanınır.
 */
const istenenMi = (o: BelgeKunyesi, { kimlik, sayi }: KurumKimligi): boolean => o.kimlik === kimlik || (sayi === null && o.tr_uri === `tr://kurul/${kimlik.replace(":", "/")}`) || (o.tip === "karar" && o.karar_no !== null && sayi !== null && sayiAnahtari(o.karar_no) === sayiAnahtari(sayi));
/** Listenin istenen numarayı taşıyan satırları; belge ilkinden açılır. */
export const istenenSatirlar = (ogeler: readonly Sonuc[], hedef: KurumKimligi): BelgeKunyesi[] => ogeler.filter((o): o is BelgeKunyesi => belgeKunyesiMi(o) && istenenMi(o, hedef));
/** Aranan numarayı karar numarası değil ESAS numarası olarak taşıyan kararlar: numara tek başına hangisini istediğini söylemez. */
export const esasiUyanlar = (ogeler: readonly Sonuc[], hedef: KurumKimligi): Kunye[] =>
  hedef.sayi === null ? [] : ogeler.filter((o): o is Kunye => o.tip === "karar" && !istenenMi(o, hedef) && o.esas_no !== null && sayiAnahtari(o.esas_no) === sayiAnahtari(hedef.sayi!));
/** Kararın künyesinde `metin_durumu` alanı yoktur: onu yalnız not söyler. */
const durumuyla = (kunye: BelgeKunyesi, metin_durumu: KurumBelgesi["metin_durumu"]): BelgeKunyesi => (kunye.tip === "karar" ? kunye : { ...kunye, metin_durumu });
const islemHatasi = (islem: "ara" | "getir"): Bulunamadi => ({ tur: "hata", islem, sonuc: { tamam: false, sebep: "ayristirma", ayrinti: `islem_${islem}_degil` } });

/** Bir isteğin liste taraması. Aranan numara `alt` ile `ust` ARASINDAKİ sayfalardadır; ikisini de yalnız canlı sayfalar daraltır (önbellekteki sayfanın satırları bugün sonraki sayfaya kaymış olabilir). */
type Tarama = { alt: number; ust: number; siteyeGiden: number; bakilan: Set<number> };
const yeniTarama = (): Tarama => ({ alt: 0, ust: Infinity, siteyeGiden: 0, bakilan: new Set() });
type ListeSatiri = { tur: "satir"; kunye: BelgeKunyesi; sayfa: number; onbellekten: boolean };

/** Sitede karar numarasıyla süzme yoktur (29 Aralık 2026'da ölçüldü: sütun araması bütün kararları döndürür): numarayla istek atılmaz. */
export const sayistayNoNotu = (kimlik: string, adres: string): string =>
  `${kimlik}: sitede karar numarasıyla aranmaz; bu, kararın olmadığını göstermez. İlam numarasını biliyorsanız «İlam No: 409» biçiminde arayın; bilmiyorsanız konu sözüyle, kararın yılını tarih_baslangic ve tarih_bitis vererek arayın. Resmî arama: ${adres}`;

export async function kurumMetni(hedef: KurumKimligi, ayar: ListeBelgeAyari, d: Bagimliliklar): Promise<KurumGetirSonucu> {
  const obur = oburYazim(hedef);
  const kayit = (await d.kunyeBul(hedef.kimlik)) ?? (obur === null ? null : await d.kunyeBul(sayiKimligi(hedef.kurum, obur)!.kimlik));
  let kunye = belgeKunyesiMi(kayit) ? depoKunyesi(kayit) : null;
  if (hedef.adres !== null) return kunye === null && hedef.kurum === "bddk" ? bddkAdresle(hedef, ayar, d) : belgeyiAc(hedef, ayar, d, kunye);

  if (kunye === null && hedef.kurum === "bddk") return bddkNumarayla(hedef, ayar, d);
  if (kunye === null && hedef.kurum === "sayistay") return { tur: "bakilmadi", not: sayistayNoNotu(hedef.kimlik, ayar.adres) };

  const tarama = yeniTarama();
  let sayfa = 1;
  if (kunye === null) {
    const satir = await listedeBul(hedef, ayar, d, tarama, sayfa);
    if (satir.tur !== "satir") return satir;
    if (!satir.onbellekten) return belgeyiAc(hedef, ayar, d, satir.kunye);
    ({ kunye, sayfa } = satir);
  }

  // Künye bugünkü listeden değil: adresi ölmüşse canlı listeye bakılır.
  const sonuc = await belgeyiAc(hedef, ayar, d, kunye);
  if (sonuc.tur !== "hata" || sonuc.sonuc.sebep !== "http_404") return sonuc;
  const satir = await listedeBul(hedef, ayar, { ...d, sor: d.canliSor }, tarama, sayfa);
  if (satir.tur === "hata" || satir.tur === "bakilmadi") return satir; // belgenin taşınıp taşınmadığı bilinmiyor
  if (satir.tur === "yok" && hedef.sayi === null) return satir; // numarasız belgenin adresi değişince kimliği de değişir
  return satir.tur === "yok" || satir.kunye.resmi_link === kunye.resmi_link ? sonuc : belgeyiAc(hedef, ayar, d, satir.kunye);
}

/**
 * Belge numarası bilinen ama istenen kimlikle künyesi olmayan BDDK belgesi (resmî adres, `bddk:d…`). Taslak ve mülga olduğu yalnız LİSTEDEN bilinir: depodaki künyeler, yoksa 58 ve 63 listeleri
 * (önbellek, yoksa canlı). Listeler belgeden SONRA okunur, yavaş liste belgeyi düşürmez; süre kalmadıysa ya da liste alınamadıysa `durumBelirsiz` döner.
 */
async function bddkAdresle(hedef: KurumKimligi, ayar: ListeBelgeAyari, d: Bagimliliklar): Promise<KurumGetirSonucu> {
  const no = hedef.kimlik.replace(/^bddk:[dtm]/, "");
  for (const harf of ["t", "m", "d"]) {
    const kayit = await d.kunyeBul(`bddk:${harf}${no}`);
    if (belgeKunyesiMi(kayit)) return belgeyiAc(hedef, ayar, d, depoKunyesi(kayit));
  }
  const sonuc = await belgeyiAc(hedef, ayar, d, null);
  const okunamadi = sonuc.tur === "hata" && sonuc.sonuc.sebep === "pdf_donusturulemedi";
  if (sonuc.tur !== "metin" && !okunamadi) return sonuc;
  let bakilamadi = false;
  for (const bolum of ["taslak", "mulga"]) {
    const r = (d.kalanMs?.() ?? Infinity) < LISTE_PAYI_MS ? null : await d.sor("ara", { bolum });
    if (r === null || !r.tamam || r.islem !== "ara") {
      bakilamadi = true;
      continue;
    }
    const satir = r.veri.ogeler.find((o): o is KurumBelgesi => o.tip === "kurum_belgesi" && o.resmi_link === hedef.adres);
    if (satir === undefined) bakilamadi ||= r.veri.uyarilar.includes(KAYMA_UYARISI);
    else if (sonuc.tur === "metin") return { ...sonuc, kunye: satir };
    else return { tur: "kunye", kunye: durumuyla(satir, "okunamadi"), not: okunamadiNotu(sonuc.tur === "hata" ? sonuc.sonuc.ayrinti : undefined) };
  }
  return bakilamadi && sonuc.tur === "metin" ? { ...sonuc, durumBelirsiz: true } : sonuc;
}

/** BDDK'nın karar numarası iki listede aranır; kimliği belge numarası olduğundan kimlikle istenen belge buraya gelmez (adresi bellidir). Önbellekteki listede numara yoksa canlısı sorulur. */
async function bddkNumarayla(hedef: KurumKimligi, ayar: ListeBelgeAyari, d: Bagimliliklar): Promise<KurumGetirSonucu> {
  if (hedef.sayi === null) return { tur: "bakilmadi", not: `${hedef.kimlik}: bu kimlik yalnız aramadan sonra açılır; önce kurum_karari_ara(kurum: "bddk") ile bulun` };
  const bulunan: KurumBelgesi[] = [];
  for (const bolum of KARAR_BOLUMLERI) {
    let r = await d.sor("ara", { bolum });
    const uyanlar = (): KurumBelgesi[] => (r.tamam && r.islem === "ara" ? r.veri.ogeler.filter((o): o is KurumBelgesi => o.tip === "kurum_belgesi" && o.sayi === hedef.sayi) : []);
    if (r.tamam && r.alinma !== undefined && uyanlar().length === 0) r = await d.canliSor("ara", { bolum });
    if (!r.tamam) return { tur: "hata", islem: "ara", sonuc: r };
    bulunan.push(...uyanlar());
  }
  const [ilk, ikinci] = bulunan;
  if (ilk === undefined) return { tur: "bakilmadi", not: `${hedef.kimlik}: karar listelerinde bu numarayla satır görülmedi; bu, kararın olmadığını göstermez. Resmî liste: ${ayar.adres}` };
  if (ikinci !== undefined) return { tur: "bakilmadi", adaylar: bulunan, not: `${hedef.kimlik}: bu numarayı ${bulunan.length} belge taşıyor, kimliğiyle isteyin: ${bulunan.map((o) => o.kimlik).join(", ")}` };
  return belgeyiAc(hedef, ayar, d, ilk);
}

/** TİHEK'in metninin başında (`kaynak/tihek-karari.ts`; önünde yalnız «konusu ayrılamadı» satırı durabilir): kararın son cümlesinde yazan gün. */
const METINDEKI_TARIH = /^(?:Başvurunun konusu ayrılamadı[^\n]*\n\n)?Karar tarihi: ([0-9]{2})\.([0-9]{2})\.([0-9]{4})\n/;
/** Listesi gün yazmayan kurumda karar tarihi belgeden okunur. Yalnız yanıtın künyesine girer: liste ve künye deposu onu taşımaz. */
function tarihiyle(kunye: Sonuc | null, metin: string): Sonuc | null {
  const e = kunye?.tip === "karar" && kunye.kaynak === "tihek" && kunye.karar_tarihi === null ? METINDEKI_TARIH.exec(metin) : null;
  return e === null ? kunye : { ...(kunye as Kunye), karar_tarihi: `${e[3]}-${e[2]}-${e[1]}` };
}

/** `eldeki` yalnız adresi kimliğinde duran kararda `null` olabilir. */
async function belgeyiAc(hedef: KurumKimligi, ayar: ListeBelgeAyari, d: Bagimliliklar, eldeki: BelgeKunyesi | null): Promise<KurumGetirSonucu> {
  // Metnin verilip verilmediğini bugünkü ayar söyler: depodaki künye 30 gün önceki ayarla yazılmış olabilir. `okunamadi` ise belgenin kendisindendir.
  const okunamaz = eldeki?.tip === "kurum_belgesi" && eldeki.metin_durumu === "okunamadi";
  const kunye = eldeki === null || (okunamaz && ayar.metin !== "yok") ? eldeki : durumuyla(eldeki, METIN_DURUMU[ayar.metin]);
  if (ayar.metin === "yok") return kunye === null ? { tur: "yok", not: `${hedef.kimlik}: ${hedef.kurum === "sayistay" ? "varlığı doğrulanmadı; " : ""}${VERILMIYOR_NOTU} (${hedef.adres})` } : { tur: "kunye", kunye, not: VERILMIYOR_NOTU };
  if (okunamaz) return { tur: "kunye", kunye: eldeki, not: OKUNAMADI_NOTU };
  // BDDK listesinin dışarıya bağlanan satırı: istenecek belge yoktur, okunamamış da değildir.
  if (hedef.kurum === "bddk" && eldeki?.tip === "kurum_belgesi" && eldeki.metin_durumu === "verilmiyor") return { tur: "kunye", kunye: eldeki, not: BDDK_DISARIDA_NOTU };

  const adres = hedef.adres ?? kunye!.resmi_link;
  const sayi = hedef.sayi !== null && kunye?.tip === "karar" ? (kunye.karar_no ?? hedef.sayi) : (hedef.sayi ?? (kunye?.tip === "kurum_belgesi" ? kunye.sayi : null)); // sitenin yazdığı: numaranın iki yazımı da, `tr://` adresiyle sorulan belge de önbellekte tek metindir
  const r = await d.sor("getir", { adres, ...(sayi === null ? {} : { sayi }) });
  if (r.tamam) return r.islem === "getir" ? { tur: "metin", kunye: tarihiyle(r.veri.kunye ?? kunye, r.veri.metin), belge: r.veri } : islemHatasi("getir");
  if ((r.sebep === "pdf_donusturulemedi" || (r.ayrinti === GOVDE_BUYUK && !ILK_DILIM.has(hedef.kurum))) && kunye !== null) return { tur: "kunye", kunye: durumuyla(kunye, "okunamadi"), not: okunamadiNotu(r.ayrinti) };
  return { tur: "hata", islem: "getir", sonuc: r };
}

/**
 * Listenin istenen satırı; tarama `sayfa`dan başlar. Sayfalı listede sonraki sayfa eldeki sayfanın numaralarından hesaplanır ve `Tarama`nın sınırları arasında tutulur: hesap ileri kaçtıysa aradaki sayfaya, listenin
 * sonunu aştıysa son sayfaya dönülür. «Listede yok» ancak bakılacak sayfa kalmadıysa denir.
 */
async function listedeBul(hedef: KurumKimligi, ayar: ListeBelgeAyari, d: Pick<Bagimliliklar, "sor" | "canliSor">, t: Tarama, sayfa: number): Promise<ListeSatiri | Bulunamadi> {
  const saklananlar = new Set<number>();
  let tahmin = sayfa;
  let kayma = false;
  let satirlar: readonly Sonuc[] = [];
  for (;;) {
    const canli = saklananlar.has(sayfa) || saklananlar.size >= LISTE_ISTEGI_AZAMI;
    const r = await (canli ? d.canliSor : d.sor)("ara", listeGovdesi(hedef, ayar, sayfa));
    const onbellekten = r.tamam && r.alinma !== undefined;
    if (onbellekten) saklananlar.add(sayfa);
    else t.siteyeGiden += 1;

    if (r.tamam) {
      if (r.islem !== "ara") return islemHatasi("ara");
      const [kunye] = istenenSatirlar(r.veri.ogeler, hedef);
      if (kunye !== undefined) return { tur: "satir", kunye, sayfa, onbellekten };
      if (!onbellekten && !listeninTamami(hedef, ayar)) return aramadaCikmadi(hedef, ayar, r.veri);
      t.bakilan.add(sayfa);
      kayma ||= r.veri.uyarilar.includes(KAYMA_UYARISI);
      satirlar = r.veri.ogeler;
      const uzaklik = sayfaUzakligi(hedef, ayar, r.veri, sayfa);
      tahmin = sayfa + uzaklik;
      if (!onbellekten && uzaklik >= 0) t.alt = Math.max(t.alt, sayfa);
      if (!onbellekten && uzaklik <= 0) t.ust = Math.min(t.ust, sayfa);
    } else if (sayfa > 1 && r.ayrinti === LISTENIN_SONRASI) t.ust = Math.min(t.ust, sayfa);
    else return { tur: "hata", islem: "ara", sonuc: r };

    const bakilan = [...t.bakilan].sort((a, b) => a - b);
    const sayfalar = bakilan.length > 1 ? ` (bakılan sayfalar: ${bakilan.join(", ")})` : "";
    const kuskulu = t.ust - t.alt <= 1 ? listedeKuskulu(hedef, ayar, satirlar, { kayma, sayfalar }) : null;
    if (kuskulu !== null) return kuskulu;
    if (t.ust - t.alt <= 1) return { tur: "yok", not: `${hedef.kimlik}: listede yok${sayfalar}${hedef.sayi === null ? `; ${YENI_KIMLIK_SOZU}` : ""}` };
    sayfa = Math.min(Math.max(tahmin, t.alt + 1), t.ust - 1);
    if (t.siteyeGiden >= LISTE_ISTEGI_AZAMI) {
      const obur = bakilan.filter((n) => n !== sayfa); // önbellekten okunan sayfanın canlısına sıra gelmemiş olabilir
      const olmayan = obur.length === 0 ? "" : `${obur.map((n) => `${n}.`).join(", ")} sayfada yok, `;
      return { tur: "bakilmadi", not: `${hedef.kimlik}: ${olmayan}${sayfa}. sayfaya bakılmadı; yeniden sorun ya da resmî listeden bakın: ${listeAdresi(hedef, ayar, sayfa)}` };
    }
  }
}

/** Nota yazılan adayların en çoğu. */
const ADAY_AZAMI = 10;
/** Listede çıkmayan belgeye «yok» denememesinin nedeni varsa sonucu, yoksa `null`. */
function listedeKuskulu(hedef: KurumKimligi, ayar: ListeBelgeAyari, satirlar: readonly Sonuc[], { kayma, sayfalar }: { kayma: boolean; sayfalar: string }): Bulunamadi | null {
  const { kimlik, sayi } = hedef;
  const belgeler = sayi === null ? [] : satirlar.filter((o): o is KurumBelgesi => o.tip === "kurum_belgesi");
  const numarasiz = belgeler.filter((o) => o.sayi === null).length;
  const uri = sayi === null ? null : sayiKimligi(hedef.kurum, sayi)?.tr_uri;
  const adaylar = belgeler.filter((o) => o.sayi?.startsWith(`${sayi}/`) === true || (o.tr_uri !== null && o.tr_uri === uri)); // adresi aynı, numarası başka: `I00.Y.001` ile `İ00.Y.001`
  const neden = [...(hedef.kurum === "tcmb" ? ["yalnız bir bölüme bakıldı (kurum_karari_ara ile arayın)"] : []), ...(LISTESI_KISMI.has(hedef.kurum) ? ["sayfa yalnız en yeni belgeleri gösterir"] : []), ...(kayma ? ["listede okunamayan satır olabilir"] : []), ...(numarasiz > 0 ? [`listedeki ${numarasiz} belgede numara yazmıyor; sorgusuz çağrı hepsini verir`] : [])].join("; ");
  if (adaylar.length > 0) {
    const yazilan = adaylar.slice(0, ADAY_AZAMI);
    const kalan = adaylar.length > ADAY_AZAMI ? ` ve ${adaylar.length - ADAY_AZAMI} belge daha` : "";
    const not = `${sayi} numaralı ${ayar.sinif === null ? "belge" : sinifAdi(ayar.sinif)} ${neden === "" ? "listede" : "okunan satırlarda"} yok; ${yazilan.map((o) => o.sayi).join(", ")}${kalan} var (${yazilan.map((o) => o.kimlik).join(", ")})`;
    return { tur: "bakilmadi", adaylar, not: `${kimlik}: ${not}${neden === "" ? "" : `; ${neden}`}` };
  }
  return neden === "" ? null : { tur: "bakilmadi", not: `${kimlik}: listede görülmedi${sayfalar}, ama ${neden}; bu, belgenin olmadığını göstermez. Resmî liste: ${listeAdresi(hedef, ayar)}` };
}

const YENI_KIMLIK_SOZU = "kurum dosyayı yeni adla yüklediyse kimliği değişmiştir, listeyi sorgusuz isteyin";

/** Sitenin canlı numara araması (araması yoksa sayfalı listenin ilk sayfası) aranan kararı vermedi. Karar geldiyse site parça eşleştirmiş, süzgeci yok saymış ya da numaraların yazımını değiştirmiş olabilir. */
function aramadaCikmadi(hedef: KurumKimligi, ayar: ListeBelgeAyari, { ogeler, toplam, uyarilar }: AramaSonucu): Bulunamadi {
  const adres = new URL(listeAdresi(hedef, ayar));
  if (hedef.sayi !== null && ayar.arama?.yontem === "get" && ayar.arama.sayi !== null) adres.searchParams.set(ayar.arama.sayi, hedef.sayi); // formla arayan sitede numara adrese yazılamaz
  const resmiArama = `Resmî arama: ${adres.href}`;
  // BTK'nın araması karar numarasını buluyor (ölçüm: 29 Aralık 2026), ama sitede bütün kurul kararlarının bulunduğu bilinmiyor: boş sonuç «yok» değildir.
  if (hedef.kurum === "btk" && ogeler.length === 0) return { tur: "bakilmadi", not: `${hedef.kimlik}: sitenin aramasında çıkmadı; bütün kurul kararları sitede yayımlanmıyor olabilir, bu, kararın olmadığını göstermez. ${resmiArama}` };
  const esasi = esasiUyanlar(ogeler, hedef);
  if (esasi.length > 0) {
    const kararlar = esasi.map((o) => o.kimlik).join(", ");
    return { tur: "bakilmadi", not: `${hedef.kimlik}: ${hedef.sayi} ${esasi.length === 1 ? "bir" : esasi.length} kararın esas numarası: ${kararlar}; karar numarası ${hedef.sayi} olan karar okunan satırlarda yok, bu, öyle bir karar olmadığını göstermez. ${resmiArama}` };
  }
  if (ogeler.length > 0) {
    const kac = `${ogeler.length} karar döndürdü${toplam > ogeler.length ? ` (toplam ${toplam})` : ""}`;
    return { tur: "bakilmadi", not: `${hedef.kimlik}: site ${kac}, aranan numara okunan satırlarda yok; bu, kararın olmadığını göstermez. ${resmiArama}` };
  }
  if (uyarilar.includes(KAYMA_UYARISI)) {
    return { tur: "bakilmadi", not: `${hedef.kimlik}: sitenin araması sonuç vermedi, sayfa okunamamış da olabilir; bu, kararın olmadığını göstermez. ${resmiArama}` };
  }
  const obur = oburYazim(hedef);
  return { tur: "yok", not: `${hedef.kimlik}: listede yok${obur === null ? "" : `; sitede ${obur} yazılmış olabilir, öyle de sorun`}` };
}

/** Kimliğin listedeki satırı (`kurum_karari_ara`, sorgu bir numara); künye deposuna bakılmaz, belge açılmaz. */
export const kurumSatiri = (hedef: KurumKimligi, ayar: ListeBelgeAyari, d: Pick<Bagimliliklar, "sor" | "canliSor">): Promise<ListeSatiri | Bulunamadi> =>
  listedeBul(hedef, ayar, d, yeniTarama(), 1);

const yilliMi = (ayar: ListeBelgeAyari): boolean => ayar.adres.includes("{yil}");
const numarayla = (hedef: KurumKimligi, ayar: ListeBelgeAyari): boolean => hedef.sayi !== null && (ayar.arama?.sayi ?? null) !== null;
/** Site numarayla arıyorsa o arama, liste yıllara bölünmüşse yılın sayfası (SPK), yoksa listenin kendisi. */
function listeGovdesi(hedef: KurumKimligi, ayar: ListeBelgeAyari, sayfa: number): Record<string, unknown> {
  if (numarayla(hedef, ayar)) return { sayi: hedef.sayi };
  return yilliMi(ayar) ? { yil: yili(hedef), ...(sayfa === 1 ? {} : { sayfa }) } : {};
}
/** Okunan sayfalar listenin tamamını gösterebilir mi? Numara araması ve yılsız sayfalı listenin ilk sayfası gösteremez: orada olmayana «listede yok» denmez. */
const listeninTamami = (hedef: KurumKimligi, ayar: ListeBelgeAyari): boolean => !numarayla(hedef, ayar) && (yilliMi(ayar) || ayar.sayfa_satiri === null);
const yili = (hedef: KurumKimligi): number => Number(hedef.sayi!.split("/")[0]);

/** Yılın liste sayfası açılmadıysa yazılan not. «Yok» yalnız gelmemiş yıla denir: SPK'nın eski bültenleri sitede başka bir sayfadadır. */
export const yilSayfasiNotu = (yil: number, simdi: number): string => (yil > Number(istanbulZamani(simdi).slice(0, 4)) ? `${yil} yılının listesi yok` : `${yil} yılının liste sayfası açılmadı`);

/** Liste sayfasının okura gösterilen adresi. */
export function listeAdresi(hedef: Pick<KurumKimligi, "sayi">, ayar: ListeBelgeAyari, sayfa = 1): string {
  const adres = ayar.adres.replaceAll("{yil}", hedef.sayi?.split("/")[0] ?? "");
  if (sayfa === 1 || ayar.sayfa_parametresi === null) return adres;
  const url = new URL(adres);
  url.searchParams.set(ayar.sayfa_parametresi, String(sayfa));
  return url.href;
}

/**
 * Aranan numara kaç sayfa ileride (+) ya da geride (−)? `0`: başka sayfada olamaz (numaraların arasına düşüyor, liste tek sayfa ya da ilk sayfada yılın numarası yok). SPK listesi numaraya göre azalır; numara
 * atlanmışsa uzaklık olduğundan büyük çıkar. Sayfanın sırası bozuksa yönü satırların çoğunluğu söyler. Yalnız ilk ya da yalnız son satır ters yandaysa o satır komşu sayfadan kaymış olabilir (sayfa yine sıralı
 * görünür): komşuya da bakılır. İleri sayfada yılın en çok iki numarası varsa liste orada bitmiştir: yön tek satıra dayanacağından yalnız geriye bakılır.
 */
function sayfaUzakligi(hedef: KurumKimligi, ayar: ListeBelgeAyari, { ogeler, uyarilar }: AramaSonucu, sayfa: number): number {
  if (hedef.kurum !== "spk" || ayar.sayfa_satiri === null) return 0;
  const yil = `${yili(hedef)}/`;
  const aranan = Number(hedef.sayi!.slice(yil.length));
  const siralar = ogeler.flatMap((o) => (o.tip === "kurum_belgesi" && o.sayi?.startsWith(yil) ? [Number(o.sayi.slice(yil.length))] : []));
  if (siralar.length === 0) return sayfa > 1 ? -1 : 0;
  const listeninSonu = sayfa > 1 && siralar.length < 3 && !uyarilar.includes("sonuc_tavani_kesildi"); // bu uyarı sayfanın dolu olduğunu söyler: satırlar okunamamıştır
  const buyukler = siralar.filter((n) => n > aranan).length;
  const sirali = siralar.every((n, i) => i === 0 || n <= siralar[i - 1]!);
  if (!listeninSonu && sirali && buyukler > 0 && buyukler < siralar.length) return buyukler === 1 ? -1 : buyukler === siralar.length - 1 ? 1 : 0;
  return !listeninSonu && buyukler * 2 >= siralar.length ? Math.max(1, Math.ceil((siralar.at(-1)! - aranan) / ayar.sayfa_satiri)) : -Math.max(1, Math.ceil((aranan - siralar[0]!) / ayar.sayfa_satiri));
}
