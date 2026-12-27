// Hesap akışı testlerinin kataloğu, uyum kuralları ve arşivi.
//
// `ornekKatalog` elle yazılmıştır: sayı, rejim ve koşullar tasarım §4.3'ünkidir, cümleler kısadır, bayram günleri deneme takvimindendir (resmî değildir). Akış testleri `sureler/`
// dosyalarının cümlesine bağlanmasın diye ayrıdır. `gercekKatalog` ise `sureler/**/*.yaml` dosyalarını derleyiciden geçirmeden okur; sınav ve boy ölçümü onunla yapılır.
//
// Doğrulama alanları iki katalogda da buradan yazılır: testler dosyaların yenileme gününe bağlı kalmaz, taslağa çekilen dosyanın boş alanı da onları düşürmez.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { arsivBelgesi } from "../../src/hesap/karsilastir";
import { maddeAnahtari, maddeIzi } from "../../src/hesap/madde-izi";
import { HESAP_SURELERI, type CezaYolu, type Gun, type SayimKaydi, type SureKatalogu, type SureKaydi } from "../../src/hesap/tipler";
import type { Dayanak, Katalog } from "../../src/uyum/tipler";
import gomuluKurallar from "../../src/uretilen/kurallar.json";
import { denemeTakvimi } from "./deneme-takvimi";

/** Bütün dayanakların doğrulama günü; 180 gün sonrası 13 Haziran 2027'dir. */
export const DOGRULAMA: Gun = "2026-12-15";
export const BUGUN: Gun = "2026-12-24";

// --- örnek katalog ------------------------------------------------------------------------------------------------

/** İz `izleriYaz`da dolar. */
const d = (adres: string, alinti: string, tertip = "5"): Dayanak => ({ tr_uri: `tr://kanun/${adres}`, tertip, alinti, metin_sha256: null, dogrulama_tarihi: DOGRULAMA, dogrulama_kaynagi: "arsiv_tohum" });

type Ozgu = Pick<SureKaydi, "ad" | "rejim" | "kosullar" | "gecerli_baslangic"> & Partial<SureKaydi>;
const kayit = (sure: SureKaydi["sure"], ozgu: Ozgu): SureKaydi => ({
  sure,
  surum: 3,
  durum: "ajan_incelemeli",
  baslangic_olayi: `${ozgu.ad}: başlangıç olayının günü.`,
  gecerli_baslangic_notu: "Örnek yürürlük notu.",
  nitelik: null,
  kullanim: "Süre sizinse en erken tarihe, karşı tarafı bekliyorsanız en geç tarihe bakın.",
  varsayimlar: ["Örnek varsayım."],
  kapsamaz: ["Örnek ayrık."],
  dayanaklar: [],
  ...ozgu,
});
const kural = (kimlik: string, parametre: string, adres: string) => ({ kural: kimlik, parametre, tr_uri: `tr://kanun/${adres}` });
const uzunluk = (deger: number, birim: "gun" | "hafta" | "ay", adres: string) => ({ deger, birim, tr_uri: `tr://kanun/${adres}` });

const ILK_GUN = "2017-01-01";
const KESIN = { soz: "kesin süre", tr_uri: "tr://kanun/6100/m94/f1" };
const KESIN_DAYANAGI = d("6100/m94/f1", "Kanunun belirlediği süreler kesindir.");
const DAVA_SURESI = d("2577/m7/f1", "Dava açma süresi, Danıştayda ve idare mahkemelerinde altmış ve vergi mahkemelerinde otuz gündür.");

const SURELER: SureKaydi[] = [
  kayit("kvkk_basvuru_yaniti", { ad: "KVKK başvurusuna yanıt", sayi_kaynagi: kural("kvkk.ilgili_kisi.basvuru_sonuclandirma", "basvuru_sonuclandirma_suresi", "6698/m13/f2"), rejim: "kanun_susuyor", kosullar: [], gecerli_baslangic: ILK_GUN }),
  kayit("kvkk_kurula_sikayet", {
    ad: "KVKK Kuruluna şikâyet",
    sayi_kaynagi: kural("kvkk.ilgili_kisi.kurula_sikayet", "sikayet_suresi_cevaptan_itibaren", "6698/m14/f1"),
    ikinci_sinir: kural("kvkk.ilgili_kisi.kurula_sikayet", "sikayet_suresi_basvurudan_itibaren_azami", "6698/m14/f1"),
    rejim: "kanun_susuyor",
    kosullar: ["yanit_tarihi"],
    gecerli_baslangic: ILK_GUN,
  }),
  kayit("kvkk_kurula_belge", { ad: "KVKK Kurulunun istediği belgeyi gönderme", sayi_kaynagi: kural("kvkk.kurul_inceleme.bilgi_belge_gonderme", "bilgi_belge_gonderme_suresi", "6698/m15/f3"), rejim: "kanun_susuyor", kosullar: [], gecerli_baslangic: ILK_GUN }),
  kayit("kvkk_kurul_karari_uygulama", { ad: "KVKK Kurulu kararını yerine getirme", sayi_kaynagi: kural("kvkk.kurul_inceleme.karar_yerine_getirme", "karar_uygulama_suresi", "6698/m15/f5"), rejim: "kanun_susuyor", kosullar: ["teblig"], gecerli_baslangic: ILK_GUN }),
  kayit("kvkk_standart_sozlesme_bildirimi", { ad: "Yurt dışı aktarımda standart sözleşme bildirimi", sayi_kaynagi: kural("kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi", "bildirim_suresi", "6698/m9/f5"), rejim: "kanun_susuyor", kosullar: [], gecerli_baslangic: "2024-06-01" }),
  kayit("cayma", {
    ad: "İnternetten satışta cayma",
    sayi_kaynagi: kural("e_ticaret.mesafeli_sozlesme.cayma_hakki", "cayma_suresi", "6502/m48/f4"),
    rejim: "kanun_susuyor",
    kosullar: [],
    gecerli_baslangic: ILK_GUN,
    kullanim: "Cayacak tüketici iseniz bildirimi en erken tarihe kadar gönderin. Satıcı iseniz en geç tarihe kadar gönderilen bildirimi, size sonra ulaşsa bile, geri çevirmeyin (6502 m.48/4).",
  }),
  kayit("mal_teslimi", { ad: "İnternetten satışta malın teslimi", sayi_kaynagi: kural("e_ticaret.mesafeli_sozlesme.ifa_suresi", "mal_satisinda_ifa_suresi_ust_siniri", "6502/m48/f3"), rejim: "kanun_susuyor", kosullar: [], gecerli_baslangic: "2024-01-01" }),
  kayit("kvkk_cezasina_dava", {
    ad: "KVKK cezasına dava",
    uzunluk: uzunluk(60, "gun", "2577/m7/f1"),
    rejim: "iyuk",
    ara_verme: "uygulanir",
    kosullar: ["teblig", "tatilde_gorulur"],
    gecerli_baslangic: "2024-06-01",
    dayanaklar: [d("6698/m18/f3", "Kurulca verilen idari para cezalarına karşı, idare mahkemelerinde dava açılabilir."), DAVA_SURESI],
  }),
  kayit("tuketici_cezasina_dava", {
    ad: "Tüketici Kanunu cezasına ya da yaptırımına dava",
    uzunluk: uzunluk(30, "gun", "6502/m78/f2"),
    rejim: "iyuk",
    ara_verme: "tartismali",
    kosullar: ["teblig", "tatilde_gorulur"],
    gecerli_baslangic: "2024-01-01",
    dayanaklar: [d("6502/m78/f2", "İdare mahkemesinde dava, işlemin tebliğini izleyen günden itibaren otuz gün içinde açılır.")],
  }),
  kayit("kabahat_cezasina_basvuru", {
    ad: "Kabahat cezasına başvuru",
    uzunluk: uzunluk(15, "gun", "5326/m27/f1"),
    rejim: "kanun_susuyor",
    kosullar: ["teblig", "kanun_no"],
    gecerli_baslangic: ILK_GUN,
    kapsamaz: ["Aynı işlemde idari yargının görevine giren bir karar da verildiyse itiraz idari yargıda görülür (5326 m.27/8)."],
    dayanaklar: [d("5326/m27/f1", "Kararın tebliği veya tefhimi tarihinden itibaren en geç onbeş gün içinde, sulh ceza mahkemesine başvurulabilir."), d("5326/m3/f1/b-a", "İdarî yaptırım kararlarına karşı kanun yoluna ilişkin hükümleri, diğer kanunlarda aksine hüküm bulunmaması halinde,")],
  }),
  kayit("ceza_indirimli_odeme", {
    ad: "İdari para cezasını indirimli ödeme",
    uzunluk: uzunluk(1, "ay", "5326/m17/f6"),
    rejim: "kanun_susuyor",
    kosullar: ["teblig", "kanun_no"],
    gecerli_baslangic: "2022-08-01",
    dayanaklar: [d("5326/m17/f6", "Kanunlarında ödeme süresi düzenlenmemiş olan idari para cezaları, tebliğinden itibaren bir ay içinde ödenir.")],
  }),
  kayit("hukuk_cevap_dilekcesi", {
    ad: "Hukuk davasında cevap dilekçesi",
    uzunluk: uzunluk(2, "hafta", "6100/m127/f1"),
    rejim: "hmk",
    kosullar: ["teblig", "tatilde_gorulur"],
    gecerli_baslangic: ILK_GUN,
    nitelik: KESIN,
    dayanaklar: [d("6100/m127/f1", "Cevap dilekçesini verme süresi, dava dilekçesinin davalıya tebliğinden itibaren iki haftadır."), KESIN_DAYANAGI],
  }),
  kayit("hukuk_istinaf_temyiz", {
    ad: "Hukuk davasında istinaf ve temyiz",
    uzunluk: uzunluk(2, "hafta", "6100/m345/f1"),
    rejim: "hmk",
    kosullar: ["teblig", "tatilde_gorulur"],
    gecerli_baslangic: "2024-06-01",
    nitelik: KESIN,
    dayanaklar: [d("6100/m345/f1", "İstinaf yoluna başvuru süresi iki haftadır."), KESIN_DAYANAGI],
  }),
  kayit("idari_dava", {
    ad: "İdare ya da vergi mahkemesinde dava",
    uzunluk: uzunluk(60, "gun", "2577/m7/f1"),
    uzunluk_vergi: uzunluk(30, "gun", "2577/m7/f1"),
    rejim: "iyuk",
    ara_verme: "uygulanir",
    kosullar: ["teblig", "tatilde_gorulur", "mahkeme"],
    gecerli_baslangic: ILK_GUN,
    dayanaklar: [DAVA_SURESI],
  }),
  kayit("idari_istinaf_temyiz", {
    ad: "İdari yargıda istinaf ve temyiz",
    uzunluk: uzunluk(30, "gun", "2577/m45/f1"),
    rejim: "iyuk",
    ara_verme: "uygulanir",
    kosullar: ["teblig", "tatilde_gorulur"],
    gecerli_baslangic: ILK_GUN,
    dayanaklar: [d("2577/m45/f1", "Kararın tebliğinden itibaren otuz gün içinde istinaf yoluna başvurulabilir.")],
  }),
  kayit("odeme_emrine_itiraz", {
    ad: "Ödeme emrine itiraz",
    uzunluk: uzunluk(7, "gun", "2004/m62/f1"),
    rejim: "iik",
    kosullar: ["teblig"],
    gecerli_baslangic: ILK_GUN,
    dayanaklar: [d("2004/m62/f1", "İtiraz etmek istiyen borçlu, itirazını, ödeme emrinin tebliği tarihinden itibaren yedi gün içinde bildirmeye mecburdur.", "3")],
  }),
  kayit("ise_iade_arabuluculuk", {
    ad: "İşe iade için arabulucuya başvuru",
    uzunluk: uzunluk(1, "ay", "4857/m20/f1"),
    rejim: "kanun_susuyor",
    kosullar: ["teblig"],
    gecerli_baslangic: "2018-01-01",
    dayanaklar: [d("4857/m20/f1", "Fesih bildiriminin tebliği tarihinden itibaren bir ay içinde işe iade talebiyle arabulucuya başvurmak zorundadır.")],
  }),
  kayit("ise_iade_davasi", {
    ad: "İşe iade davası",
    uzunluk: uzunluk(2, "hafta", "4857/m20/f1"),
    rejim: "hmk",
    ara_verme: "uygulanmaz",
    kosullar: [],
    gecerli_baslangic: "2018-01-01",
    dayanaklar: [d("4857/m20/f1", "Son tutanağın düzenlendiği tarihten itibaren, iki hafta içinde iş mahkemesinde dava açılabilir."), d("6100/m103/f1", "Hizmet akdi veya iş sözleşmesi sebebiyle işçilerin açtıkları davalar.")],
  }),
  kayit("hakem_heyeti_itiraz", {
    ad: "Tüketici hakem heyeti kararına itiraz",
    uzunluk: uzunluk(2, "hafta", "6502/m70/f3"),
    rejim: "hmk",
    ara_verme: "tartismali",
    kosullar: ["teblig", "tatilde_gorulur"],
    gecerli_baslangic: "2024-06-01",
    dayanaklar: [d("6502/m70/f3", "Taraflar, tüketici hakem heyetinin kararlarına karşı tebliğ tarihinden itibaren iki hafta içinde tüketici mahkemesine itiraz edebilir.")],
  }),
];

const SAYIM: SayimKaydi = {
  surum: 3,
  durum: "ajan_incelemeli",
  rejimler: [
    {
      kod: "hmk",
      aciklama: "SAYIM AÇIKLAMASI YANITA GİRMEZ",
      dayanaklar: [
        d("6100/m92/f1", "Süreler gün olarak belirlenmiş ise tebliğ veya tefhim edildiği gün hesaba katılmaz."),
        d("6100/m92/f2", "Süre; hafta, ay veya yıl olarak belirlenmiş ise başladığı güne karşılık gelen günün tatil saatinde biter."),
        d("6100/m93/f1", "Sürenin son gününün resmî tatil gününe rastlaması hâlinde, süre tatili takip eden ilk iş günü çalışma saati sonunda biter."),
        d("6100/m102/f1", "Adli tatil, her yıl yirmi temmuzda başlar, otuz bir ağustosta sona erer."),
        d("6100/m104/f1", "Bu süreler adli tatilin bittiği günden itibaren bir hafta uzatılmış sayılır."),
      ],
    },
    {
      kod: "iyuk",
      aciklama: "SAYIM AÇIKLAMASI YANITA GİRMEZ",
      dayanaklar: [
        d("2577/m8/f1", "Süreler, tebliğ, yayın veya ilan tarihini izleyen günden itibaren işlemeye başlar."),
        d("2577/m8/f2", "Sürenin son günü tatil gününe rastlarsa, süre tatil gününü izleyen çalışma gününün bitimine kadar uzar."),
        d("2577/m8/f3", "Bu Kanunda yazılı süreler, ara vermenin sona erdiği günü izleyen tarihten itibaren yedi gün uzamış sayılır."),
        d("2577/m61/f1", "Mahkemeler yirmi temmuzdan otuz bir ağustosa kadar çalışmaya ara verirler."),
      ],
    },
    {
      kod: "iik",
      aciklama: "SAYIM AÇIKLAMASI YANITA GİRMEZ",
      dayanaklar: [d("2004/m19/f1", "Gün olarak tayin olunan müddetlerde ilk gün hesaba katılmaz.", "3"), d("2004/m19/f3", "Bir müddetin sonuncu günü resmi bir tatil gününe rastlarsa, müddet tatili takibeden günde biter.", "3")],
    },
    { kod: "kanun_susuyor", aciklama: "SAYIM AÇIKLAMASI YANITA GİRMEZ", dayanaklar: [] },
  ],
  elektronik_teblig: {
    genel: [d("7201/m7-a/f4", "Elektronik yolla tebligat, muhatabın elektronik adresine ulaştığı tarihi izleyen beşinci günün sonunda yapılmış sayılır.", "3")],
    vergi: [d("213/m107-a/f5", "Elektronik ortamda tebligat, muhatabına iletildiği tarihi izleyen beşinci günün sonunda yapılmış sayılır.", "4")],
  },
};

const ceza = (kanun_no: string, ad: string, yol: CezaYolu["yol"], odeme: CezaYolu["odeme"], madde: string | null, not: string | null): CezaYolu => ({ kanun_no, ad, yol, odeme, madde, not });
const CEZA_YOLLARI: CezaYolu[] = [
  ceza("2918", "Karayolları Trafik Kanunu", "genel", "kendi", "m.115, m.35", "Ödeme süresi bir ay (m.115). Belge de geri alındıysa itiraz idari yargıda görülür (5326 m.27/8)."),
  ceza("3194", "İmar Kanunu", "belirsiz", "genel", "m.42", "Kanun başvuru yolu yazmıyor."),
  ceza("4458", "Gümrük Kanunu", "baska", "kendi", "m.242 (başvuru), m.232 (ödeme)", "Kanun ödeme için gün sayısı vermiyor."),
  ceza("4854", "Bazı Kanunlardaki Cezaların İdari Para Cezasına Dönüştürülmesine Dair Kanun", "baska", "genel", "ek m.1", "Yedi gün içinde idare mahkemesine itiraz."),
  ceza("5326", "Kabahatler Kanunu", "genel", "genel", null, null),
  ceza("6502", "Tüketicinin Korunması Hakkında Kanun", "baska", "kendi", "m.78", "Ödeme süresi bir aydır (m.78/3)."),
  ceza("6698", "Kişisel Verilerin Korunması Kanunu", "baska", "genel", "m.18/3", "İdare mahkemesinde dava; kanun süre yazmıyor."),
];

const TAKVIM_DAYANAKLARI = [
  d("2429/m1", "Bayram 28 Ekim günü saat 13.00'ten itibaren başlar ve 29 Ekim günü devam eder."),
  d("2429/m2", "Ramazan Bayramı; Arefe günü saat 13.00'ten itibaren 3,5 gündür."),
  d("657/m99/f2", "Bu süre Cumartesi ve Pazar günleri tatil olmak üzere düzenlenir."),
];

/** 1–7'nin bağlandığı uyum kuralları. Yalnız `sureCoz`un ve nöbetin baktığı alanlar doludur. */
type OrnekKural = Pick<Katalog["kurallar"][number], "kimlik" | "surum" | "durum" | "parametreler" | "dayanaklar">;
const uyumKurali = (kimlik: string, sayilar: [ad: string, deger: number, birim?: string][], dayanaklar: Dayanak[]): OrnekKural => ({
  kimlik,
  surum: 1,
  durum: "ajan_incelemeli",
  parametreler: sayilar.map(([ad, deger, birim = "gun"]) => ({ ad, deger, birim, olcum_baslangici: null })),
  dayanaklar,
});
const KURALLAR: OrnekKural[] = [
  uyumKurali("kvkk.ilgili_kisi.basvuru_sonuclandirma", [["basvuru_sonuclandirma_suresi", 30]], [d("6698/m13/f2", "Veri sorumlusu talepleri en kısa sürede ve en geç otuz gün içinde sonuçlandırır.")]),
  uyumKurali("kvkk.ilgili_kisi.kurula_sikayet", [["sikayet_suresi_cevaptan_itibaren", 30], ["sikayet_suresi_basvurudan_itibaren_azami", 60]], [d("6698/m14/f1", "Cevabı öğrendiği tarihten itibaren otuz ve her hâlde başvuru tarihinden itibaren altmış gün içinde Kurula şikâyette bulunabilir.")]),
  uyumKurali("kvkk.kurul_inceleme.bilgi_belge_gonderme", [["bilgi_belge_gonderme_suresi", 15]], [d("6698/m15/f3", "Kurulun istemiş olduğu bilgi ve belgeleri on beş gün içinde göndermek zorundadır.")]),
  uyumKurali("kvkk.kurul_inceleme.karar_yerine_getirme", [["karar_uygulama_suresi", 30]], [d("6698/m15/f5", "Bu karar, tebliğden itibaren gecikmeksizin ve en geç otuz gün içinde yerine getirilir.")]),
  uyumKurali("kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi", [["bildirim_suresi", 5, "is_gunu"]], [d("6698/m9/f5", "Standart sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir.")]),
  uyumKurali("e_ticaret.mesafeli_sozlesme.cayma_hakki", [["cayma_suresi", 14]], [d("6502/m48/f4", "Tüketici, on dört gün içinde sözleşmeden cayma hakkına sahiptir.")]),
  uyumKurali("e_ticaret.mesafeli_sozlesme.ifa_suresi", [["mal_satisinda_ifa_suresi_ust_siniri", 30]], [d("6502/m48/f3", "Mal satışlarında bu süre her hâlükârda otuz günü geçemez.")]),
];

// --- madde metinleri ve izleri --------------------------------------------------------------------------------------

const katalogDayanaklari = (k: SureKatalogu, kurallar: readonly { dayanaklar: Dayanak[] }[]): Dayanak[] => [
  ...k.sureler.flatMap((s) => s.dayanaklar),
  ...k.sayim.rejimler.flatMap((r) => r.dayanaklar),
  ...k.sayim.elektronik_teblig.genel,
  ...k.sayim.elektronik_teblig.vergi,
  ...k.takvim.dayanaklar,
  ...kurallar.flatMap((r) => r.dayanaklar),
];

type OrnekMadde = { belge: string; tr_uri: string; tertip: string; madde: string; metin: string };
/** Alıntıları aynı maddede toplayan kısaltılmış madde metinleri; anahtar arşiv kimliği ile madde numarasıdır. */
function ornekMaddeler(dayanaklar: readonly Dayanak[]): Map<string, OrnekMadde> {
  const maddeler = new Map<string, OrnekMadde>();
  for (const { tr_uri, tertip = "5", alinti } of dayanaklar) {
    const { belge, madde } = maddeAnahtari(tr_uri)!;
    const kimlik = arsivBelgesi({ tr_uri, tertip })!;
    const onceki = maddeler.get(`${kimlik} ${madde}`);
    if (onceki?.metin.includes(alinti)) continue;
    maddeler.set(`${kimlik} ${madde}`, { belge: kimlik, tr_uri: belge, tertip, madde, metin: onceki ? `${onceki.metin}\n${alinti}` : `MADDE ${madde.replace("_", "/")} – ${alinti}` });
  }
  return maddeler;
}
async function izleriYaz(dayanaklar: readonly Dayanak[]): Promise<void> {
  const maddeler = ornekMaddeler(dayanaklar);
  for (const x of dayanaklar) x.metin_sha256 = await maddeIzi(maddeler.get(`${arsivBelgesi(x)} ${maddeAnahtari(x.tr_uri)!.madde}`)!.metin);
}

const ornek: SureKatalogu = { surum: "0123456789ab", sureler: SURELER, sayim: SAYIM, takvim: { ...denemeTakvimi, dayanaklar: TAKVIM_DAYANAKLARI }, ceza_yollari: CEZA_YOLLARI };
await izleriYaz(katalogDayanaklari(ornek, KURALLAR));

/** Her çağrıda yeni kopya: testler alanlarını değiştirebilir. */
export const ornekKatalog = (): SureKatalogu => structuredClone(ornek);
export const ornekKurallar = (): Katalog => structuredClone({ katalog_surumu: "0123456789ab", kurallar: KURALLAR }) as unknown as Katalog;

/** Katalogdaki bir dayanağı bulur (adresin başıyla): alanı değiştirilecek dayanaklar için. */
export const dayanakBul = (k: SureKatalogu, adres: string): Dayanak[] => katalogDayanaklari(k, []).filter((x) => x.tr_uri.startsWith(`tr://kanun/${adres}`));

/**
 * Örnek kataloğun maddelerini taşıyan sahte arşiv. Deyimleri çalıştırmaz: `belge` okuyan deyime istenen kanunları, `parca` okuyana maddeleri, `is_durumu` okuyana `satirlar`ı (adı → değeri; dizge olduğu gibi) döner.
 * `degistir`: madde metnini değiştirir. `alinma`: metinlerin günü; işlevse kanunun adresine göre. `deyimler`: çalışan deyimler buraya yazılır.
 * Gerçek D1'le karşılaştırma `karsilastir.workers.test.ts`tedir.
 */
export function ornekArsiv(
  degistir: (m: { tr_uri: string; madde: string; metin: string }) => string = (m) => m.metin,
  { satirlar: durumlar = {}, alinma = "2026-12-20T09:00:00+03:00", deyimler = [] }: { satirlar?: Record<string, unknown>; alinma?: string | ((tr_uri: string) => string); deyimler?: string[] } = {},
): ArsivBaglami {
  const maddeler = [...ornekMaddeler(katalogDayanaklari(ornek, KURALLAR)).values()];
  const belgeler = new Map(maddeler.map((m) => [m.belge, m]));
  const satirlar = (sql: string, degerler: unknown[]): unknown[] => {
    deyimler.push(sql);
    if (/FROM is_durumu\b/u.test(sql)) return degerler.flatMap((ad) => (Object.hasOwn(durumlar, String(ad)) ? [{ ad, deger_json: typeof durumlar[String(ad)] === "string" ? durumlar[String(ad)] : JSON.stringify(durumlar[String(ad)]) }] : []));
    const istenen = JSON.parse(String(degerler[0] ?? "[]")) as string[];
    if (/FROM belge\b/u.test(sql))
      return istenen.flatMap((kimlik) => {
        const m = belgeler.get(kimlik);
        if (m === undefined) return [];
        const eski = m.tertip === "3";
        const kunye = { tip: "mevzuat", kaynak: "bedesten", kimlik: eski ? kimlik : "bedesten_mevzuat:1", mevzuat_no: m.tr_uri.split("/").at(-1), ad: "ÖRNEK KANUN", tur: "KANUN", tertip: m.tertip, resmi_link: "https://ornek.invalid/", tr_uri: eski ? null : m.tr_uri };
        return [{ kimlik, kunye_json: JSON.stringify(kunye), tamlik: "tam", kaynak_kolu: "canli", alinma_zamani: typeof alinma === "string" ? alinma : alinma(m.tr_uri), goruntu_tarihi: null }];
      });
    if (/FROM parca\b/u.test(sql)) return maddeler.filter((m) => istenen.includes(m.belge)).map((m) => ({ belge_kimlik: m.belge, madde_no: m.madde, sira: 1, ham: degistir(m) }));
    return [];
  };
  const deyim = (sql: string, degerler: unknown[] = []): unknown => ({
    bind: (...x: unknown[]) => deyim(sql, x),
    all: async () => ({ results: satirlar(sql, degerler), meta: { rows_read: 1, changes: 1 } }),
    run: async () => ({ results: [], meta: { changes: 1 } }),
  });
  const db = { prepare: (sql: string) => deyim(sql), batch: async (x: unknown[]) => x.map(() => ({ results: [], meta: { changes: 1 } })) };
  return { env: { ARSIV_SICAK: db }, saat: () => new Date("2026-12-24T09:00:00Z") } as unknown as ArsivBaglami;
}

// --- gerçek dosyalar ------------------------------------------------------------------------------------------------

const TEST_DIZINI = dirname(fileURLToPath(import.meta.url));
/** Depodaki dosya; yol `gateway/test/hesap/`ye göredir. */
export const dosya = (yol: string): string => readFileSync(join(TEST_DIZINI, yol), "utf-8");
export const SURELER_DIZINI = join(TEST_DIZINI, "..", "..", "..", "sureler");
export const sureDosyasi = <T>(ad: string): T => parse(readFileSync(join(SURELER_DIZINI, `${ad}.yaml`), "utf-8")) as T;

/** `sureler/` dosyalarından kurulan katalog; `durum`a bakmaz, taslak da içindedir. Doğrulama alanlarının üzerine yazılır, izler gerçek değildir. */
export function gercekKatalog(): SureKatalogu {
  const { sabit, dini, kaynak, alinma_tarihi, dayanaklar } = sureDosyasi<SureKatalogu["takvim"]>("ortak/tatil-gunleri");
  const katalog: SureKatalogu = {
    surum: "0123456789ab",
    sureler: HESAP_SURELERI.map((ad) => sureDosyasi<SureKaydi>(ad)),
    sayim: sureDosyasi<SayimKaydi>("ortak/sayim"),
    takvim: { sabit, dini, kaynak, alinma_tarihi, dayanaklar },
    ceza_yollari: sureDosyasi<{ kanunlar: CezaYolu[] }>("ortak/ceza-yollari").kanunlar,
  };
  for (const x of katalogDayanaklari(katalog, [])) Object.assign(x, { metin_sha256: "0".repeat(64), dogrulama_tarihi: DOGRULAMA, dogrulama_kaynagi: "arsiv_tohum" });
  return katalog;
}
/** Kapıya gömülü uyum kataloğu. */
export const gercekKurallar = (): Katalog => structuredClone(gomuluKurallar) as unknown as Katalog;
