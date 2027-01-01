// `hesap` yanıtının bütün sabit cümleleri (tasarım §6.4, §6.5). Hangi cümlenin ne zaman yazılacağına `yurut.ts` karar verir.
//
// YAZMA KURALI. Her cümleyi iki kişi okur: süresi olan (erken güne bakar) ve karşı tarafı bekleyen (geç güne bakar). Birine doğru olan öbürüne zarar vermemelidir.
//   - Kesin söz yok: sonuç bugünle karşılaştırılmaz, sürenin dolduğu ya da yetiştiği söylenmez. En erken gün «doğru» değil «güvenli» gündür: elektronik okuma daha erken bitebilir.
//   - Kanunun açık bıraktığı yerde neyin varsayıldığı yazılır, bir okuma seçilmez.
//   - Süre dosyasının zaten söylediği (ör. 7201 m.7/a'nın bugünkü metni) burada yinelenmez.
//   - Tarihe ek getirilmez («7 Eylül 2026 gününe»): ünlü uyumu yanlış çıkmasın.

import { adresMaddesi, maddeNoCoz, maddeNoYaz } from "../araclar/madde-ayikla";
import { ayristir, uret } from "../tr-uri";
import { trBuyuk } from "../turkce";
import type { DegisenMadde } from "../uyum/nobet";
import { gunAdi, haftaGunu } from "./gun";
import type { BekleyenKalem } from "./izleme";
import { ESKI_SERI_BELGELERI } from "./karsilastir";
import { kendiKanunu } from "./katalog";
import { maddeAdi } from "./madde-izi";
import type { Okuma } from "./oku";
import { gunTuru } from "./takvim";
import type { AraVerme, CezaYolu, Gun, HesapAdimi, HesapGirdisi, HesapKosulu, HesapSuresi, KaynakliUzunluk, Rejim, SureSecenegi, Takvim, Teblig, UcDeger } from "./tipler";

// --- adlar ve yazım ---------------------------------------------------------------------------------------------------

/** Süre dosyası yayında değilken de yazılabilsin diye buradadır; `sabit-metinler.test.ts` dosyalardakiyle aynı olduğunu sınar. `tr_uri`: sayının geçtiği madde. */
export const SURE_BILGISI: Record<HesapSuresi, { ad: string; tr_uri: string }> = {
  kvkk_basvuru_yaniti: { ad: "KVKK başvurusuna yanıt", tr_uri: "tr://kanun/6698/m13/f2" },
  kvkk_kurula_sikayet: { ad: "KVKK Kuruluna şikâyet", tr_uri: "tr://kanun/6698/m14/f1" },
  kvkk_kurula_belge: { ad: "KVKK Kurulunun istediği belgeyi gönderme", tr_uri: "tr://kanun/6698/m15/f3" },
  kvkk_kurul_karari_uygulama: { ad: "KVKK Kurulu kararını yerine getirme", tr_uri: "tr://kanun/6698/m15/f5" },
  kvkk_standart_sozlesme_bildirimi: { ad: "Yurt dışı aktarımda standart sözleşme bildirimi", tr_uri: "tr://kanun/6698/m9/f5" },
  cayma: { ad: "İnternetten satışta cayma", tr_uri: "tr://kanun/6502/m48/f4" },
  mal_teslimi: { ad: "İnternetten satışta malın teslimi", tr_uri: "tr://kanun/6502/m48/f3" },
  kvkk_cezasina_dava: { ad: "KVKK cezasına dava", tr_uri: "tr://kanun/2577/m7/f1" },
  tuketici_cezasina_dava: { ad: "Tüketici Kanunu cezasına ya da yaptırımına dava", tr_uri: "tr://kanun/6502/m78/f2" },
  kabahat_cezasina_basvuru: { ad: "Kabahat cezasına başvuru", tr_uri: "tr://kanun/5326/m27/f1" },
  ceza_indirimli_odeme: { ad: "İdari para cezasını indirimli ödeme", tr_uri: "tr://kanun/5326/m17/f6" },
  hukuk_cevap_dilekcesi: { ad: "Hukuk davasında cevap dilekçesi", tr_uri: "tr://kanun/6100/m127/f1" },
  hukuk_istinaf_temyiz: { ad: "Hukuk davasında istinaf ve temyiz", tr_uri: "tr://kanun/6100/m345/f1" },
  idari_dava: { ad: "İdare ya da vergi mahkemesinde dava", tr_uri: "tr://kanun/2577/m7/f1" },
  idari_istinaf_temyiz: { ad: "İdari yargıda istinaf ve temyiz", tr_uri: "tr://kanun/2577/m45/f1" },
  odeme_emrine_itiraz: { ad: "Ödeme emrine itiraz", tr_uri: "tr://kanun/2004/m62/f1" },
  ise_iade_arabuluculuk: { ad: "İşe iade için arabulucuya başvuru", tr_uri: "tr://kanun/4857/m20/f1" },
  ise_iade_davasi: { ad: "İşe iade davası", tr_uri: "tr://kanun/4857/m20/f1" },
  hakem_heyeti_itiraz: { ad: "Tüketici hakem heyeti kararına itiraz", tr_uri: "tr://kanun/6502/m70/f3" },
};
export const secenekAdi = (s: SureSecenegi): string => (s === "idari_para_cezasi" ? "İdari para cezası" : s === "listede_yok" ? "Listede olmayan süre" : SURE_BILGISI[s].ad);

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"] as const;
/** `7 Eylül 2026`. */
const gunYaz = (g: Gun): string => `${Number(g.slice(8))} ${AYLAR[Number(g.slice(5, 7)) - 1]} ${g.slice(0, 4)}`;
/** `7 Eylül 2026 Pazartesi`. */
const gunluYaz = (g: Gun): string => `${gunYaz(g)} ${gunAdi(g)}`;

const BIRIM_ADI = { gun: "gün", is_gunu: "iş günü", hafta: "hafta", ay: "ay" } as const;
const uzunlukYaz = ({ deger, birim }: KaynakliUzunluk): string => `${deger} ${BIRIM_ADI[birim]}`;

const kanunNo = (tr_uri: string): string => ayristir(tr_uri)?.parcalar["no"] ?? "";

/** `tr://kanun/5326/m3/f1/b-a` → `5326 m.3/1-a`. */
export function kisaAtif(tr_uri: string): string {
  const { fikra, bent } = ayristir(tr_uri)?.parcalar ?? {};
  return `${maddeAdi(tr_uri)}${fikra === undefined ? "" : `/${fikra}`}${bent === undefined ? "" : `-${bent}`}`;
}

/**
 * Maddeyi okuyan araç çağrısı. 1960 öncesi serinin kanunu (2004, 7201) `tr://` adresiyle arşivden okunamaz, numarasıyla okunur; öbürlerinde numara eski serinin aynı numaralı kanunuyla karışabileceği için adres yazılır.
 * Fıkra yazılmaz: `mevzuat_getir` maddenin tamamını verir.
 */
export function okumaCagrisi(tr_uri: string): string {
  const { no = "", onek, madde } = ayristir(tr_uri)?.parcalar ?? {};
  const maddeNo = maddeNoCoz(adresMaddesi({ ...(onek !== undefined && { onek }), ...(madde !== undefined && { madde }) }));
  const girdi =
    Object.hasOwn(ESKI_SERI_BELGELERI, no) && maddeNo !== null
      ? { mevzuat_no: no, madde: maddeNoYaz(maddeNo) }
      : { tr_uri: madde === undefined ? tr_uri : uret({ tur: "kanun", parcalar: { no, ...(onek !== undefined && { onek }), madde } }) };
  return `mevzuat_getir ${JSON.stringify(girdi)}`;
}
const kanunuOku = (kanun_no: string): string => `mevzuat_getir ${JSON.stringify({ mevzuat_no: kanun_no })}`;

/** Girdinin eksiği tamamlanmış hâli; `undefined` alan yazılmaz. Bilinmeyen alana değer değil tarif yazılır: aynen gönderilirse araç reddeder, daha geç bir son gün vermez. */
const hesapCagrisi = (g: HesapGirdisi, ek: { [K in keyof HesapGirdisi]?: string | undefined }): string => `Örnek çağrı: hesapla ${JSON.stringify({ ...g, ...ek })}`;

const ve = (parcalar: (string | false)[], ayrac = " ve "): string => parcalar.filter((p) => p !== false).join(ayrac);
const cumleBasi = (s: string): string => `${trBuyuk(s.slice(0, 1))}${s.slice(1)}`;

export const nitelikYaz = (n: { soz: string; tr_uri: string } | null): string => (n === null ? "niteliği maddede yazmıyor" : `${n.soz} (${kisaAtif(n.tr_uri)})`);

export const INCELEME_NOTU = "ajan incelemeli; hukukçu onaylı değil";
/** Uygulanacak süre kuralı belli değilken ya da yayında değilken: inceleme görmüş bir kural varmış gibi yazılmaz. */
export const KURALSIZ_INCELEME_NOTU = "uygulanan bir süre kuralı yok; hukukçu onaylı değil";

// --- adımlar ------------------------------------------------------------------------------------------------------------

const DONEM = "20 Temmuz–31 Ağustos";
/** Sayım kurallarının kısa atıfları (`ortak/sayim.yaml` dayanaklarıyla aynı maddeler). `donem_adi`: gün bu dönemin içindedir. */
const REJIMLER: Record<Rejim, { ilk_gun: string; tatil: string | null; donem: string | null }> = {
  hmk: { ilk_gun: "6100 m.92/1", tatil: "6100 m.93", donem: "6100 m.104" },
  iyuk: { ilk_gun: "2577 m.8/1", tatil: "2577 m.8/2", donem: "2577 m.8/3" },
  iik: { ilk_gun: "2004 m.19/1", tatil: "2004 m.19/3", donem: null },
  kanun_susuyor: { ilk_gun: "", tatil: null, donem: null },
};
const HAFTA_VE_AY_KURALI = "6100 m.92/2";

export type AdimBaglami = {
  takvim: Takvim;
  rejim: Rejim;
  ara_verme: AraVerme;
  /** İlk sınırın uzunluğu; sayıldığı gün okumanın ilk adımındadır. */
  uzunluk: KaynakliUzunluk;
  /** Yalnız `kvkk_kurula_sikayet`, yanıt geldiyse: başvuru gününden sayılan üst sınır. */
  ikinci_sinir: { baslangic: Gun; uzunluk: KaynakliUzunluk } | null;
  teblig: Teblig | null;
  /** Vergi mahkemesi ya da hakem heyeti kararı: elektronik tebliğin iki dayanağı birden yazılır. */
  vergi_tebligi: boolean;
  tatilde_gorulur: UcDeger;
};

const tatilAdi = (t: Takvim, g: Gun): string => ([0, 6].includes(haftaGunu(g)) ? "hafta sonu" : gunTuru(t, g) === "yarim" ? "yarım gün tatil" : "resmî tatil");
const tatilde = (t: Takvim, g: Gun): string => ({ "hafta sonu": "hafta sonuna", "yarım gün tatil": "yarım gün tatile", "resmî tatil": "resmî tatile" })[tatilAdi(t, g)]!;

/** Ham gün. `sayilir` yalnız kanun ilk günü yazmıyorken denenir. */
function hamGunMetni({ rejim, uzunluk }: AdimBaglami, { ilk_gun, yarim_gun }: Okuma["secim"], bas: Gun): string {
  const { deger, birim } = uzunluk;
  const sayilir = ilk_gun === "sayilir";
  const gun = gunYaz(bas);
  switch (birim) {
    case "is_gunu":
      return `${sayilir ? `Sayım ${gun} gününden başlatılırsa` : `${gun} gününden sonraki`} ${deger}. iş günü.${yarim_gun === "tatil" ? " Aradaki yarım gün tatil sayıldı." : ""}`;
    case "gun":
      if (sayilir) return `${gun} birinci gün sayılırsa ${deger}. gün.`;
      return rejim === "kanun_susuyor" ? `${gun} gününden ${deger} gün sonrası.` : `${gun} sayılmadan ${deger} gün sayıldı (${REJIMLER[rejim].ilk_gun}).`;
    case "hafta":
    case "ay": {
      if (sayilir) return `${gun} günü de süreye katılırsa ${uzunlukYaz(uzunluk)} bu gün biter.`;
      const kural = rejim === "hmk" ? ` (${HAFTA_VE_AY_KURALI})` : "";
      return birim === "hafta" ? `${gun} gününden ${uzunlukYaz(uzunluk)} sonra, haftanın aynı günü${kural}.` : `${gun} gününden ${uzunlukYaz(uzunluk)} sonra karşılık gelen gün; o ayda yoksa ayın son günü${kural}.`;
    }
  }
}

/** Tatil dönemi uzaması. Uzamanın bağlı olduğu, bilinmeyen ya da kanunun açık bırakmadığı her koşul cümlede yazar. */
function donemMetni({ rejim, ara_verme, tatilde_gorulur }: AdimBaglami, { tatil_donemi }: Okuma["secim"], gun: Gun): string {
  const hmk = rejim === "hmk";
  const kosul = ve([
    tatilde_gorulur !== "hayir" && (hmk ? "iş adli tatile tabiyse" : "mahkeme çalışmaya ara veriyorsa"),
    ara_verme === "tartismali" && "uzama bu süreye de uygulanırsa",
    tatil_donemi === "kayan_gun" && "tatil yüzünden kayan gün de bitiş sayılırsa",
  ]);
  const nerede = hmk ? "adli tatilin içinde" : "mahkemelerin çalışmaya ara verdiği dönemin içinde";
  return `${gunYaz(gun)} ${nerede} (${DONEM}). ${cumleBasi(`${kosul === "" ? "" : `${kosul} `}süre, dönemin bitiminden itibaren ${hmk ? "bir hafta" : "yedi gün"} uzar.`)}`;
}

function tatilUzamasiMetni({ takvim, rejim }: AdimBaglami, { yarim_gun }: Okuma["secim"], gun: Gun): string {
  const yarim = gunTuru(takvim, gun) === "yarim";
  const kosul = ve([yarim && "yarım gün tatil sayılırsa", rejim === "kanun_susuyor" && "tatile rastlayan süre uzarsa"]);
  const sonuc = cumleBasi(`${kosul === "" ? "" : `${kosul} `}${rejim === "kanun_susuyor" ? "" : "süre "}izleyen ilk iş gününe geçer`);
  return `${gunluYaz(gun)}, ${tatilAdi(takvim, gun)}. ${sonuc}${!yarim && yarim_gun === "tatil" ? "; aradaki yarım gün tatil sayıldı" : ""}.`;
}

/** Okumanın adımları. Başlangıç günü yanıtta ayrı alandır, adım olarak yazılmaz. */
export function adimlariYaz({ adimlar: [ilk, ...adimlar], secim, gun: son }: Okuma, b: AdimBaglami): Omit<HesapAdimi, "okuma">[] {
  let onceki = ilk!.gun;
  const satirlar = adimlar.map(({ kod, gun }): Omit<HesapAdimi, "okuma"> => {
    const g = onceki;
    onceki = gun;
    switch (kod) {
      case "elektronik_teblig":
        return {
          aciklama: `${b.teblig === "elektronik" ? `İletinin elektronik adrese ulaştığı ${gunYaz(g)} gününe beş gün eklendi` : `Tebligat elektronikse ${gunYaz(g)} gününe beş gün eklenir`}; tebliğ ${gunYaz(gun)} günü sonunda yapılmış sayılır.`,
          gun,
          dayanak: b.vergi_tebligi ? "7201 m.7/a, 213 m.107/A" : "7201 m.7/a",
        };
      case "baslangic": // yalnız ilk adımdır
      case "ham_gun":
        return { aciklama: hamGunMetni(b, secim, g), gun, dayanak: kisaAtif(b.uzunluk.tr_uri) };
      case "ikinci_sinir": {
        const { baslangic, uzunluk } = b.ikinci_sinir!;
        return { aciklama: `Başvuru gününden (${gunYaz(baslangic)}) sayılan ${uzunlukYaz(uzunluk)} de hesaplandı; iki sınırdan önce biten alındı.`, gun, dayanak: kisaAtif(uzunluk.tr_uri) };
      }
      case "tatil_donemi":
        return { aciklama: donemMetni(b, secim, g), gun, dayanak: REJIMLER[b.rejim].donem };
      case "tatil_uzamasi":
        return { aciklama: tatilUzamasiMetni(b, secim, g), gun, dayanak: REJIMLER[b.rejim].tatil };
    }
  });
  if (secim.tatil_uzamasi === "uzamaz") satirlar.at(-1)!.aciklama += ` Bu gün ${tatilde(b.takvim, son)} rastlıyor; süre uzamazsa burada biter.`;
  return satirlar;
}

// --- belirsizlikler: yalnız sonucu değiştiren seçimler -------------------------------------------------------------------

const TEBLIG_BILINMIYOR = "Tebliğin elektronik mi, başka yolla mı yapıldığı bilinmiyor";
const IKI_OKUMA = "iki okuma da hesaplandı";

export const BELIRSIZLIK = {
  teblig: `${TEBLIG_BILINMIYOR}; ${IKI_OKUMA}. Elektronik tebligatta tebliğ, iletinin adrese ulaştığı günü izleyen beşinci günün sonunda yapılmış sayılır (7201 m.7/a). Öğrenince teblig alanına yazıp yeniden sorun.`,

  /** İlk gün ve tatile rastlayan son gün. 6502 sayılı Kanun genel hükümlere gönderir: orada «kanun yazmıyor» denmez. */
  sayim: (tr_uri: string, { ilkGun, uzama }: { ilkGun: boolean; uzama: boolean }): string =>
    kanunNo(tr_uri) === "6502"
      ? `Süreyi yazan 6502 sayılı Kanunda gün sayma kuralı yok; genel hükümlere gönderir (6502 m.83/1). Genel hükümde ${ve([ilkGun && "ilk gün sayılmaz (6098 m.92)", uzama && "tatile rastlayan süre izleyen, tatil olmayan ilk güne geçer (6098 m.93)"], ", ")}. Araç ihtiyatlı okumayı da hesapladı: ${ve([ilkGun && "ilk gün sayılırsa", uzama && "süre uzamazsa"])} süre daha erken biter.`
      : `Süreyi yazan kanun ${ve([ilkGun && "ilk günün sayılıp sayılmayacağını", uzama && "tatile rastlayan sürenin uzayıp uzamayacağını"])} yazmıyor; ${IKI_OKUMA}.`,

  yarimGun: (gunler: readonly Gun[], enErkenMi: boolean): string =>
    `${gunler.map(gunYaz).join(" ve ")} yarım gün tatildir (öğleden sonra). Yarım günün süre hesabında tatil sayılıp sayılmayacağını kanun yazmıyor; ${IKI_OKUMA}.${
      enErkenMi ? " En erken tarih bu yarım gündür: tatil saat 13.00'te başlar (2429 m.1, m.2), süresi olan işini o gün 13.00'ten önce bitirsin." : ""
    }`,

  /** `tatilde_gorulur` bilinmiyor. `tartismali`: uzamanın bu süreye uygulanacağı da açık değil (`tartismaliDonem` anlatır). */
  donem: (rejim: Rejim, tartismali: boolean): string =>
    rejim === "hmk"
      ? `İşin adli tatilde (${DONEM}) de görülüp görülmediği bilinmiyor; ${IKI_OKUMA}. ${
          tartismali ? "Adli tatilde de görülen işte süre uzamaz (6100 m.103); adli tatile tabi işte de uzama bu sürede tartışmalıdır (6100 m.104)" : "Adli tatile tabi işte süre uzar (6100 m.104), adli tatilde de görülen işte uzamaz (6100 m.103)"
        }. Öğrenince tatilde_gorulur alanına yazıp yeniden sorun.`
      : `Mahkemenin ${DONEM} arasında çalışmaya ara verip vermediği bilinmiyor; ${IKI_OKUMA}. ${
          tartismali ? "Ara vermeyen mahkemede (2577 m.61/1) uzadığına güvenilmemelidir; ara verende de uzama bu sürede tartışmalıdır (2577 m.8/3)" : "Ara veren mahkemede süre uzar (2577 m.8/3); ara vermeyende (2577 m.61/1) uzadığına güvenilmemelidir"
        }. Öğrenince tatilde_gorulur alanına yazıp yeniden sorun.`,

  /** Süreyi, uzamayı yazan kanun (`iyuk`: 2577, `hmk`: 6100) yazmıyor: 9 ve 19. */
  tartismaliDonem: (rejim: Rejim, tr_uri: string): string =>
    `${rejim === "hmk" ? "Adli tatil uzaması yalnız «bu Kanunun tayin ettiği» süreler içindir (6100 m.104)" : "Çalışmaya ara verme uzaması yalnız «Bu Kanunda yazılı süreler» içindir (2577 m.8/3)"}; bu süreyi başka bir kanun yazıyor (${kisaAtif(tr_uri)}). Uzamanın bu süreye uygulanıp uygulanmayacağı açık değil; ${IKI_OKUMA}.`,

  kayanGun: (rejim: Rejim): string =>
    `Süre 20 Temmuz'dan önceki bir tatil gününe rastlıyor ve izleyen iş günüyle ${rejim === "hmk" ? "adli tatile" : "çalışmaya ara verme dönemine"} kayıyor. Kayan günün de dönem uzamasını (${REJIMLER[rejim].donem}) doğurup doğurmayacağı kanunda açık değil; ${IKI_OKUMA}.`,

  ikiTarih:
    "Hangisi olduğunu bilmiyorsanız süresi olan erken olana göre davransın; karşı tarafı bekleyen geç olan geçmeden sürenin bittiğini varsaymasın. Erken tarih süresi olan için güvenli gündür, sürenin gerçekten o gün bittiği anlamına gelmez.",

  /** `obur`: 8 Eylül okumasında süre hangi gün biter. */
  sekizEylul: (obur: Gun): string =>
    `2577 m.8/3'teki yedi gün 7 Eylül'de ya da 8 Eylül'de biter diye okunabilir; araç erken olanı aldı. Öbür okumada süre ${gunluYaz(obur)} günü biter: süresi olan buna güvenmesin, karşı tarafı bekleyen bunu da hesaba katsın.`,
} as const;

// --- varsayımlar --------------------------------------------------------------------------------------------------------

const UZAMA_ESIGI = `${DONEM} arasında biten süre uzayabilir, hemen sonra biten uzamaz`;

export const VARSAYIM = {
  elektronik:
    "baslangic iletinin adrese ulaştığı gün sayıldı ve üzerine beş gün eklendi (7201 m.7/a). Verdiğiniz gün tebliğin yapılmış sayıldığı günse bu sonucu kullanmayın, teblig: fiziki ile yeniden sorun; yoksa beş gün iki kez eklenir ve tarih geç çıkar.",
  /** `donemli`: adli tatil uzaması olan sürede ulaşma gününü `fiziki` yazmak geç gün verebilir (14 Ağustos 2026: 7 Eylül yerine 2 Eylül). */
  fiziki: (donemli: boolean): string =>
    `baslangic tebliğin yapıldığı gün sayıldı. Tebligat elektronikse ve verdiğiniz gün iletinin adrese ulaştığı günse tarih değişir: teblig: elektronik yazın.${donemli ? " Ulaşma günü fiziki diye yazılırsa araç, yaz aylarında olması gerekenden geç bir gün verebilir." : ""}`,
  tebligBilinmiyor: `${TEBLIG_BILINMIYOR}; iki durum da denendi, sonuç aynı çıktı.`,

  /** `tatilde_gorulur: evet` uzamayı kaldırdı. `obur`: kaldırılmasaydı en geç gün. `tartismali`: adli tatile tabi işte de uzayacağı açık değil. */
  uzamaYok: (rejim: Rejim, tartismali: boolean, obur: Gun): string =>
    rejim === "hmk"
      ? `Adli tatil uzaması hesaba katılmadı, çünkü işin adli tatilde de görüldüğünü bildirdiniz (tatilde_gorulur: evet; 6100 m.103). ${
          tartismali
            ? `İş adli tatile tabiyse uzama bu sürede tartışmalıdır (6100 m.104): süresi olan uzamaya güvenmesin, karşı tarafı bekleyen, bu bilgiden emin değilse sürenin ${gunluYaz(obur)} gününe uzamış olabileceğini hesaba katsın.`
            : `İş adli tatile tabiyse süre ${gunluYaz(obur)} gününe uzar (6100 m.104); karşı tarafı bekleyen, bu bilgiden emin değilse o günü de hesaba katsın.`
        }`
      : `Çalışmaya ara verme uzaması hesaba katılmadı, çünkü mahkemenin ara vermediğini bildirdiniz (tatilde_gorulur: evet; 2577 m.61/1). Kanun, ara vermeyen mahkemede sürenin uzamayacağını açıkça yazmıyor: süresi olan uzamaya güvenmesin, karşı tarafı bekleyen sürenin ${gunluYaz(obur)} gününe uzamış olabileceğini hesaba katsın.`,

  /** `tatilde_gorulur: hayir` ile uzama işledi ve tartışmalı değil. */
  uzamaVar: (rejim: Rejim): string =>
    rejim === "hmk"
      ? "Adli tatil uzaması hesaba katıldı, çünkü işin adli tatile tabi olduğunu bildirdiniz (tatilde_gorulur: hayir; 6100 m.104). İş adli tatilde de görülenlerdense (6100 m.103) süre uzamaz ve daha erken biter; emin değilseniz bilinmiyor yazın."
      : "Çalışmaya ara verme uzaması hesaba katıldı, çünkü mahkemenin ara verdiğini bildirdiniz (tatilde_gorulur: hayir; 2577 m.8/3). Mahkeme ara vermiyorsa (2577 m.61/1) süre daha erken bitebilir; emin değilseniz bilinmiyor yazın.",

  /** Dönemin son günlerinde biten süre uzar, hemen sonrasında biten uzamaz: geç başlayan süre daha erken bitebilir. `baska`: o başlangıç, `biter`: onunla çıkan gün. */
  gecBaslarsa: (rejim: Rejim, baska: Gun, biter: Gun): string =>
    `Başlangıç gününden emin değilseniz erken günü yazmak burada güvenli değildir: süre ${gunYaz(baska)} günü başladıysa daha erken, ${gunluYaz(biter)} günü bitebilir. ${UZAMA_ESIGI} (${REJIMLER[rejim].donem}). Olası her günü ayrı sorun.`,
  erkenBaslarsa: (rejim: Rejim, baska: Gun, biter: Gun): string =>
    `Karşı tarafı bekliyorsanız ve başlangıç gününden emin değilseniz: süre ${gunYaz(baska)} günü başladıysa daha geç, ${gunluYaz(biter)} günü bitebilir. ${UZAMA_ESIGI} (${REJIMLER[rejim].donem}). Olası her günü ayrı sorun.`,
} as const;

/** Ceza yolları listesindeki not; kanunun notu yoksa `null`. */
export const cezaKanunuNotu = (c: CezaYolu | null): string | null => (c?.not ? `${c.kanun_no} sayılı Kanun (${c.ad}) için tarama notu: ${c.not}` : null);

// --- notlar -------------------------------------------------------------------------------------------------------------

export const NOT = {
  kullanilmadi: (alan: HesapKosulu): string =>
    `${alan} bu sürede kullanılmadı. ${
      {
        teblig: "Sayım verdiğiniz günden yapıldı; elektronik tebliğin beş günü eklenmedi.",
        tatilde_gorulur: "Araç bu sürede adli tatil uzaması hesaplamaz.",
        mahkeme: "Yalnız idari_dava süresini değiştirir.",
        yanit_tarihi: "Yalnız kvkk_kurula_sikayet süresinde kullanılır.",
        kanun_no: "Soru bir idari para cezasına ilişkinse sure: idari_para_cezasi ile sorun; kanun_no orada kullanılır.",
      }[alan]
    }`,
  yonlendirildi: (kanun_no: string, sure: HesapSuresi): string => `${kanun_no} sayılı Kanundan verilen ceza için «${SURE_BILGISI[sure].ad}» süresine bakıldı (sure: ${sure}).`,
  karsilastirilamadi: (tr_uri: string, dogrulama: Gun): string =>
    `Maddeler, arşivdeki metinle bugün karşılaştırılamadı: araç, ${gunYaz(dogrulama)} gününden sonraki bir değişikliği görmemiş olabilir. Süreyi yazan maddeyi okuyun: ${okumaCagrisi(tr_uri)}`,
  /** «Aynı» sözünün sınırı. `okuma`: maddelerin hepsine kaynakta bakılan gün, biliniyorsa. `eskiler`: uzun süredir bakılmamış maddeler; süreyi yazan madde (`tr_uri`) aralarındaysa yalnız o okutulur. */
  ayni: (metinGunu: Gun | null, okuma: Gun | "okunamadi" | null, eskiler: readonly string[], tr_uri: string): string =>
    `${metinGunu === null ? "Dayanak maddeler arşivdeki metinle aynı, ama o metnin günü bilinmiyor" : `Dayanak maddeler, arşivin ${gunYaz(metinGunu)} günlü metniyle aynı`}; ${okuma === "okunamadi" ? "kaynakta değişiklik görülüp görülmediğine bakılamadı." : `${okuma === null ? "" : `kaynakta en son ${gunYaz(okuma)} günü bakıldı, `}sonraki değişiklik görülmez.`}${eskiler.length === 0 ? "" : eskiler.some((u) => maddeAdi(u) === maddeAdi(tr_uri)) ? ` Süreyi yazan maddeyi okuyun: ${okumaCagrisi(tr_uri)}` : ` ${okuyun(eskiler)}`}`,
  bekleyen: (kalemler: readonly BekleyenKalem[]): string =>
    `Resmî Gazete'de yayımlanan, arşive daha işlenmemiş bir düzenleme dayanak kanunu anıyor: ${kalemler.map((k) => `${k.kanun_no} (${gunYaz(k.gun)})`).join(", ")}. Maddeyi değiştirip değiştirmediği bilinmiyor; o günün sayısına bakın: ${[...new Set(kalemler.map((k) => `resmi_gazete_ara ${JSON.stringify({ tarih: k.gun })}`))].join("; ")}`,
} as const;

// --- hesaplanamadi: `ne_yapmali` ------------------------------------------------------------------------------------------

/** Her `ne_yapmali` bununla biter: maddeyi gören ajan günü elle saymasın (Karar 13), tarih yokluğu iki tarafı da yanıltmasın. */
const BEKLEMEYIN = "Günü kendiniz saymayın; madde okuduysanız onu ve resmî bağlantısını kullanıcıya verin. Tarih verilmemesi, sürenin işlemediği ya da bittiği anlamına gelmez: işi yapacak olan beklemesin, karşı tarafı bekleyen sürenin bittiğini varsaymasın.";
const yap = (metin: string, ek = ""): string => `${metin}${metin.endsWith("}") ? "." : ""}${ek} ${BEKLEMEYIN}`;
const okuyun = (adresler: readonly string[]): string => {
  const cagrilar = [...new Set(adresler.map(okumaCagrisi))];
  return `${cagrilar.length > 1 ? "Maddeleri" : "Maddeyi"} okuyun: ${cagrilar.join("; ")}`;
};

const GENEL_SURE = "Genel süreyi varsaymayın";
const cezaKanunu = (c: CezaYolu): string => `${c.kanun_no} sayılı Kanun (${c.ad})`;
const maddeVeNot = (c: CezaYolu): string => `${c.madde === null ? "" : ` Bakılacak yer: ${c.madde}.`}${c.not === null ? "" : ` ${c.not}`}`;

/**
 * `kanun_no` yüzünden hesaplanmayan üç dava süresinde numara boşuna ya da yanlış yazılmış olabilir: o hâlde ne yazılacağı. Öbür ceza sorularında boştur.
 * 8 ve 9'da alanı silmek önerilmez: ikisi de ceza süresidir, silinince başka cezaya 60 günlük tarih çıkar. İdari davada önce kanunun kendi süresine baktırılır:
 * kimi kanun kısa süreyi para cezası olmayan yaptırıma da verir (ör. 2872 m.25: otuz gün).
 */
const degilse = (sorulan: SureSecenegi): string => {
  if (sorulan === "idari_dava") return " Soru para cezası değilse bu kanunda o işlem için ayrı bir dava süresi olup olmadığına bakın; yoksa kanun_no alanını boş bırakıp yeniden sorun.";
  const no = kendiKanunu(sorulan);
  return no === undefined ? "" : ` Ceza ${no} sayılı Kanuna göre verildiyse (ceza kararına bakın) kanun_no: ${no} yazın.`;
};
const suresi = (s: SureSecenegi): string => `«${secenekAdi(s)}» süresi`;

/** Belgeyi gören kullanıcıdır. 5326 m.26 yolun, merciin ve sürenin tebligatta yazmasını, yüze karşı verilen cezada tutanakla bildirilmesini ister; ödeme süresini istemez. */
const belgeyeBak = (soru: "yol" | "odeme"): string =>
  soru === "yol" ? "Kullanıcı cezanın tebligatına ya da tutanağına baksın: genel kurala göre başvuru yolu, mercii ve süresi orada bildirilir (5326 m.26)." : "Ceza kararında ödeme süresi yazıyorsa ona bakın.";

/** Kanun yolu ya da ödemeyi kendisi düzenliyor. Kimi kanun «idare mahkemesinde dava» deyip süre yazmaz (ör. 4054 m.55): genel dava süresinin geçersiz olduğu söylenmez. */
function kendiKurali(soru: "yol" | "odeme", sorulan: SureSecenegi, vergi: boolean): string {
  if (soru === "odeme") return "ödeme kuralı kanunun kendisindedir; genel ödeme süresi bu cezada kullanılmaz.";
  if (sorulan === "idari_dava") return `başvuru yolu kanunun kendisindedir; kabahat cezasına başvuru süresi bu cezada kullanılmaz.${vergi ? "" : ` ${suresi(sorulan)}nin geçerli olup olmadığına maddeden bakın.`}`;
  return `başvuru yolu başkadır; ${kendiKanunu(sorulan) === undefined ? "kabahat cezasına başvuru süresi" : `${suresi(sorulan)} de kabahat cezasına başvuru süresi de`} bu cezada kullanılmaz.`;
}

/** Bu kanunun cezasına dava (m.377) `idari_dava` süresindedir, ama yalnız `kanun_no` yazılmadan hesaplanır (`yurut.ts` `hedefBul`). */
const VERGI_USUL_KANUNU = "213";
const vergiDavasi = (g: HesapGirdisi): string =>
  ` Vergi mahkemesinde açılacak davanın süresi araçta var; kanun_no alanını yazmadan yeniden sorun. ${hesapCagrisi(g, { sure: "idari_dava", mahkeme: "vergi", kanun_no: undefined, yanit_tarihi: undefined })}.`;

/** Ceza sorularında `sorulan`: girdideki `sure`. */
export const NE_YAPMALI = {
  listedeYok: yap(
    "Bu süre araçta yok; hesap yapılmadı, araç dışarıdan gün sayısı kabul etmez. Süreyi yazan maddeyi mevzuat_ara ile bulup mevzuat_getir ile okuyun. Süre kanunda değil Kurul kararında olabilir (ör. kişisel veri ihlali bildirimi): kurum_karari_ara ve uyum_kontrol ile de bakın.",
  ),
  kanunSorun: yap(
    `Cezanın hangi kanundan verildiğini kullanıcıya sorun (ceza kararına baksın) ve numarasını kanun_no alanına yazın. Başvuru yolu, başvuru süresi ve ödeme süresi kanuna göre değişir, kimi kanunda genel süreden kısadır. ${GENEL_SURE}.`,
  ),
  kanunTaranmadi: (kanun_no: string, sorulan: SureSecenegi): string =>
    yap(
      `${kanun_no} sayılı Kanun, taranan kanunların listesinde yok: başvuru yolu ve ödeme süresi okunmadığı için hesap yapılmadı. ${GENEL_SURE}: kanun kendi yolunu yazmış olabilir. Numarayı ceza kararından doğrulayın; cezayı, başvuru yolunu ve ödemeyi düzenleyen maddeleri okuyun: ${kanunuOku(kanun_no)}`,
      degilse(sorulan),
    ),
  yolBelirsiz: (c: CezaYolu, soru: "yol" | "odeme", sorulan: SureSecenegi): string =>
    yap(
      `${cezaKanunu(c)} tarandı, ama ${soru === "yol" ? "bu cezaya karşı başvuru yolu" : "bu cezanın ödeme süresi"} metinden belirlenemedi; hesap yapılmadı.${maddeVeNot(c)} ${GENEL_SURE}. ${belgeyeBak(soru)} Maddeyi okuyun: ${kanunuOku(c.kanun_no)}`,
      degilse(sorulan),
    ),
  baskaYol: (c: CezaYolu, soru: "yol" | "odeme", g: HesapGirdisi): string => {
    const vergi = soru === "yol" && c.kanun_no === VERGI_USUL_KANUNU;
    return yap(
      `${cezaKanunu(c)} için ${kendiKurali(soru, g.sure, vergi)}${vergi ? vergiDavasi(g) : ""}${maddeVeNot(c)} ${belgeyeBak(soru)} Maddeyi okuyun: ${kanunuOku(c.kanun_no)}`,
      degilse(g.sure),
    );
  },
  /**
   * Doğru süre araçta var. 6698 cezasında o süre de altmış gündür: `idari_dava` için «süre başkadır» denmez.
   * 9. süre 6502'nin öbür yaptırımlarını da kapsar (m.78/2): idari davadan oraya gönderilen, para cezası olmasa da geri dönmez.
   */
  baskaSure: (kanun_no: string, sure: HesapSuresi, sorulan: SureSecenegi): string => {
    const yaptirimDa = sorulan === "idari_dava" && sure === "tuketici_cezasina_dava";
    const neden = sorulan === "idari_dava" ? `ceza ${yaptirimDa ? "ya da yaptırım " : ""}için araçta ayrı bir süre var.` : `cezada süre başkadır; ${suresi(sorulan)} bu cezada kullanılmaz.`;
    return yap(`${kanun_no} sayılı Kanundan verilen ${neden} sure: ${sure} ile yeniden sorun.`, yaptirimDa ? "" : degilse(sorulan));
  },
  /** Dava süresi (8, 9, 14) cezanın kanunuyla soruldu, ama yol aranacak liste yok. */
  yolListesiYok: (kanun_no: string, sorulan: SureSecenegi): string =>
    yap(
      `${kanun_no} sayılı Kanundan verilen cezanın başvuru yolu aranamadı, çünkü ceza yolları listesi yayında değil. ${GENEL_SURE}; kanunun cezayı ve başvuru yolunu düzenleyen maddelerini okuyun: ${kanunuOku(kanun_no)}`,
      degilse(sorulan),
    ),
  mahkeme: (g: HesapGirdisi): string =>
    yap(
      `mahkeme alanı gerekli: idare ya da vergi. Dava süresi iki mahkemede farklıdır (2577 m.7/1). Danıştayda ilk derecede açılacak davada idare yazın. Hangisi olduğunu bilmiyorsanız kullanıcıya sorun, tahmin etmeyin. ${hesapCagrisi(g, { mahkeme: "idare ya da vergi" })}. Biliyorsanız teblig ve tatilde_gorulur alanlarını da ekleyin; yazılmazsa iki durum da hesaplanır.`,
    ),
  yanitTarihi: (g: HesapGirdisi): string =>
    yap(
      `yanit_tarihi alanı gerekli: veri sorumlusunun yanıtının öğrenildiği gün; yanıt gelmediyse yok yazın. Süre hem yanıttan hem başvurudan sayılır, önce biten sınır alınır (6698 m.14/1). baslangic alanına başvuru günü yazılır. Bilmiyorsanız kullanıcıya sorun, tahmin etmeyin. ${hesapCagrisi(g, { yanit_tarihi: "yanıtın günü, gelmediyse yok" })}.`,
    ),
  yayindaDegil: (tr_uri: string): string => yap(`Bu sürenin kuralı yayında değil: incelemesi ya da onayı tamamlanmadı, bu yüzden tarih verilmedi. ${okuyun([tr_uri])}`),
  /** `gun`: en eski doğrulama; hiç doğrulanmamışsa `null`. */
  bayat: (adresler: readonly string[], gun: Gun | null, tazelikGun: number): string =>
    yap(
      `Kuralın dayandığı madde (${ve([...new Set(adresler.map(maddeAdi))], ", ")}) ${gun === null ? "doğrulanmamış" : `en son ${gunYaz(gun)} günü doğrulandı, üzerinden ${tazelikGun} günden çok geçti`}. Kural yenilenene kadar tarih verilmez. ${okuyun(adresler)}`,
    ),
  oTarihteYoktu: (gecerli: Gun, not: string): string =>
    yap(`Araç bu süreyi ${gunYaz(gecerli)} gününden önceki başlangıçlar için hesaplamaz. Bu sınırın nedeni, kuralın notunda: «${not}» Başlangıç gününde yürürlükte olan metne bakın: mevzuat_getir maddenin bugünkü metnini verir, o günkünü değil.`),
  listeYok: (yil: number, eldekiler: readonly string[], tr_uri: string): string =>
    yap(
      `${yil} yılının dini bayram günleri araçta yok; hesap o yılın günlerine de baktığı için tarih verilmedi. ${eldekiler.length === 0 ? "Listede hiçbir yıl yok" : `Listedeki yıllar: ${eldekiler.join(", ")}`}. O yılın bayram günleri için resmî takvime bakın. ${okuyun([tr_uri])}`,
    ),
  /** `arsivde`: arşivdeki metni farklı maddeler; `kaynakta`: yalnız gece okumasında farklı görünenler (`uyum/nobet.ts`). Kaynağın farkı gerçek değişiklik de olabilir, bozuk gelmiş metin de: hangisi olduğunu araç bilemez. */
  degismis: (arsivde: readonly string[], kaynakta: readonly DegisenMadde[], adresler: readonly string[]): string => {
    const gunleri = ({ okuma, gorulme }: DegisenMadde): string =>
      okuma === null ? "" : ` (${gunYaz(okuma)} okumasında; ${gorulme === null ? "kuralın metniyle en son ne zaman görüldüğü bilinmiyor" : `kuralın metniyle en son ${gunYaz(gorulme)} günü görüldü`})`;
    const olasilik = kaynakta.length === 0 ? "Süre ya da sayım kuralı değişmiş olabilir, fark yalnız biçimde de olabilir" : "Madde değişmiş, kaynak metni bozuk vermiş ya da yalnız biçimi değişmiş olabilir";
    return yap(
      `${arsivde.length === 0 ? "" : `Arşivdeki metin, kuralın yazıldığı metinden farklı: ${arsivde.join(", ")}. `}${kaynakta.length === 0 ? "" : `Kaynaktaki metin, kuralın yazıldığı metinden farklı görünüyor: ${kaynakta.map((m) => m.ad + gunleri(m)).join(", ")}. `}${olasilik}; bu yüzden tarih verilmedi. ${okuyun(adresler)}`,
    );
  },
} as const;

// --- girdi hatası ---------------------------------------------------------------------------------------------------------

type GunAlani = "baslangic" | "yanit_tarihi";
const yokYazin = (alan: GunAlani): string => (alan === "yanit_tarihi" ? "; yanıt gelmediyse yok yazın" : "");

export const GIRDI_SORUNU = {
  /** `oneri`: yazılan günün doğru biçimi (`: 2026-12-31 yazın`). Varsa `yok` önerilmez: gün yazan yanıtı almıştır. */
  gun: (alan: GunAlani, oneri: string): string => `${alan}: takvimde olan bir gün olmalı (YYYY-AA-GG)${oneri || yokYazin(alan)}`,
  yil: (alan: GunAlani, ilk: Gun, son: Gun): string => `${alan}: yıl ${ilk.slice(0, 4)} ile ${son.slice(0, 4)} arasında olmalı; yanlış yazılmış olabilir${yokYazin(alan)}`,
  yanitErken: "yanit_tarihi: başvuru gününden (baslangic) önce olamaz",
  kanunNo: "kanun_no: sıfırla başlamayan 1–9 haneli bir sayı olmalı (örn. 5326)",
} as const;
