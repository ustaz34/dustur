// `hesapla`: bir başlangıç gününden listedeki yasal süreyi kanundaki kurala göre sayar (süre hesaplayıcısı tasarımı 2026-12-23 §6).
//
// Burada yalnız girdi, araç tanımı, zarf ve kayıt vardır; hesap `hesap/yurut.ts`tedir. Araç gün sayısı kabul etmez ve sonucu bugünle karşılaştırmaz: `bugun` yalnız kuralın doğrulama yaşı içindir.
// Kaynak siteye istek gitmez; okunan tek dış veri kapının arşividir. Bozuk katalog istisna fırlatır; `guvenli` sabit ileti verir, girdi günlüğe yazılmaz.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { arsivAl, girdiDogrula, saatAl, type FederasyonBaglami } from "../federasyon";
import { gomuluJson } from "../gomulu-json";
import { SURE_SECENEKLERI, type HesapGirdisi, type HesapKosulu, type SureKatalogu, type SureSecenegi } from "../hesap/tipler";
import { girdiSorunlari, sureHesapla, type HesapBaglami } from "../hesap/yurut";
import { istanbulZamani, type HesapSonucu } from "../tipler";
import surelerJson from "../uretilen/sureler.json?raw";
import type { Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { aracKaydet, guvenli, zarfKur, zarfSonucu } from "./ortak";
import { gomuluUyumKaynagi } from "./uyum";

// --- girdi ------------------------------------------------------------------------------------------------------------

/**
 * Her seçenekte `baslangic` alanına yazılacak gün. Süre dosyalarının `baslangic_olayi` cümlelerinin kısasıdır; olayı anlatan sözler ikisinde aynı kalır (test/araclar/hesapla.test.ts).
 * Süresi daha kısa ya da başka olan bir iş yanlış seçenekle sorulursa tarih yanlış çıkar: altı satır bu yüzden neyi almadığını ve onun yerine ne yazılacağını söyler (tasarım §6.1). İvedi yargılama adıyla yazılır,
 * çünkü süresi işlemin kendi kanununda değil 2577 sayılı Kanundadır.
 */
const BASLANGIC_GUNLERI: Record<HesapGirdisi["sure"], string> = {
  kvkk_basvuru_yaniti: "başvurunun veri sorumlusuna ulaştığı gün",
  kvkk_kurula_sikayet: "veri sorumlusuna başvurulan gün (yanıtın günü yanit_tarihi alanına yazılır)",
  kvkk_kurula_belge: "Kurulun belge isteyen yazısının ulaştığı gün",
  kvkk_kurul_karari_uygulama: "Kurul kararının tebliğ edildiği gün",
  kvkk_standart_sozlesme_bildirimi: "standart sözleşmenin imzalandığı gün",
  cayma: "sürenin başladığı gün; yönetmelik belirler, araç seçmez, kullanıcıya sorun. Şunlar için değil, onlarda listede_yok yazın: taksitle satış sözleşmesinde cayma (6502 m.17, m.18)",
  mal_teslimi: "siparişin satıcıya ulaştığı gün",
  kvkk_cezasina_dava: "Kurulun 6698 sayılı Kanuna göre verdiği para cezasının tebliğ edildiği gün",
  tuketici_cezasina_dava: "6502 sayılı Kanuna göre verilen para cezasının ya da başka idari yaptırımın tebliğ edildiği gün",
  kabahat_cezasina_basvuru: "cezanın tebliğ edildiği ya da yüze karşı bildirildiği gün",
  ceza_indirimli_odeme: "cezanın tebliğ edildiği gün",
  hukuk_cevap_dilekcesi: "dava dilekçesinin davalıya tebliğ edildiği gün",
  hukuk_istinaf_temyiz: "gerekçeli kararın istinafa ya da temyize başvuracak tarafa tebliğ edildiği gün; dava vekille izleniyorsa vekile yapılan tebliğin günü",
  idari_dava:
    "idari işlemin yazılı olarak tebliğ edildiği gün, vergi davasında tebliğ yoksa 2577 m.7/2-b'de sayılan olayın günü. " +
    "Vergi Usul Kanunundaki vergi cezasına dava da buradadır: mahkeme: vergi yazın, kanun_no alanını boş bırakın; gümrük cezası buraya girmez. " +
    "Şunlar için değil: öbür idari para cezaları (idari_para_cezasi yazın); 6502 sayılı Kanuna göre verilen yaptırım (tuketici_cezasina_dava yazın); " +
    "6183 sayılı Kanuna göre gönderilen ödeme emri (vergi borcu gibi), ivedi yargılamaya giren işlem (yasaklama kararı dışında ihale, acele kamulaştırma gibi; 2577 m.20/A), merkezî ve ortak sınav (2577 m.20/B), " +
    "gümrük vergisine, cezasına ve kararına karşı dava açmadan önce yapılacak itiraz (4458 m.242), sınır dışı etme (6458 m.53/3), kamulaştırma (2942 m.14) ve kanununda ayrı dava süresi yazan öbür işlemler (listede_yok yazın)",
  idari_istinaf_temyiz:
    "mahkeme kararının istinafa ya da temyize başvuracak tarafa tebliğ edildiği gün; dava vekille izleniyorsa vekile yapılan tebliğin günü. " +
    "Şunlar için değil, onlarda listede_yok yazın: ivedi yargılamadaki (2577 m.20/A) ve merkezî ve ortak sınav davalarındaki (2577 m.20/B) kararın temyizi; " +
    "istinaf ya da temyiz isteminin esasa girilmeden reddi ya da yapılmamış sayılması kararına karşı başvuru (2577 m.45/2, m.48/6)",
  odeme_emrine_itiraz:
    "ilamsız genel takipte icra dairesinin ödeme emrinin borçluya tebliğ edildiği gün; yalnız kira alacağı için gelen olağan ödeme emri de buradadır. " +
    "Şunlar için değil, onlarda listede_yok yazın: kambiyo takibi (çek, bono, poliçe), tahliye ihtarı da taşıyan kira takibi (2004 m.269), 6183 sayılı Kanuna göre gönderilen ödeme emri (vergi borcu gibi)",
  ise_iade_arabuluculuk:
    "yazılı fesih bildiriminin işçiye tebliğ edildiği gün; yazılı bildirim yoksa işten çıkarıldığını öğrendiği gün; işten ayrılınan ya da ihbar süresinin bittiği gün yazılmaz. " +
    "Şunlar için değil, onlarda listede_yok yazın: arabulucuya başvurmadan açılan davanın reddinden sonraki başvuru (4857 m.20/1), büronun yetkisine itirazın kabulünden sonraki başvuru (7036 m.3/9)",
  ise_iade_davasi:
    "işe iade için gidilen arabuluculukta anlaşma olmadığını gösteren son tutanağın düzenlendiği gün. " +
    "Şunlar için değil, onlarda listede_yok yazın: kıdem, ihbar, ücret ve izin alacağı, başka konudaki arabuluculuk, işyeri sendika temsilcisinin ya da sendika yöneticisinin davası (6356 m.24)",
  hakem_heyeti_itiraz: "tüketici hakem heyeti kararının itiraz edecek tarafa tebliğ edildiği gün; iş vekille izleniyorsa vekile yapılan tebliğin günü; tarafa da tebliğ edildiyse önceki gün, tebliğ yolları ayrıysa ikisi ayrı sorulur",
  idari_para_cezasi: "cezanın tebliğ edildiği gün; süreyi araç kanun_no alanından bulur",
  listede_yok: "aranan sürenin başladığı gün; hesap yapılmaz, araç ne yapılacağını söyler",
};

// Kalıplar yalnız yayımlanan şemada yol gösterir. Denetim tektir: `girdiSorunlari`.
const GUN_KALIBI = "[0-9]{4}-[0-9]{2}-[0-9]{2}";
const UC_DEGER = ["evet", "hayir", "bilinmiyor"] as const;

export const HesaplaGirdisi = z
  .strictObject({
    sure: z
      .enum(SURE_SECENEKLERI)
      .describe(`Hesaplanacak süre; aranan süre listede yoksa en yakınını seçmeyin, listede_yok yazın. idari_dava için mahkeme, kvkk_kurula_sikayet için yanit_tarihi alanı da zorunludur. Süreye göre baslangic alanına yazılacak gün:${SURE_SECENEKLERI.map((s) => `\n${s}: ${BASLANGIC_GUNLERI[s]}.`).join("")}`),
    baslangic: z
      .string()
      .meta({ pattern: `^${GUN_KALIBI}$` })
      .describe(
        "Süreyi başlatan olayın günü (YYYY-AA-GG); hangi olay olduğu sure alanında yazar. Elektronik tebligatta iletinin elektronik adrese ulaştığı gün yazılır, tebliğ edilmiş sayıldığı gün değil; yalnız sayıldığı günü biliyorsanız teblig alanına bakın. " +
          "Bilmiyorsanız kullanıcıya sorun, tahmin etmeyin.",
      ),
    teblig: z
      .enum(["elektronik", "fiziki", "bilinmiyor"])
      .optional()
      .describe(
        "Tebliğin yolu. elektronik: baslangic iletinin elektronik adrese ulaştığı gündür, beş günü araç ekler. fiziki: baslangic tebliğin yapıldığı gündür; ihbarname kapıya yapıştırıldıysa yapıştırıldığı gün yazılır, zarfın alındığı gün değil. " +
          "Elektronik tebligatın yalnız tebliğ edilmiş sayıldığı günü biliyorsanız o gün için fiziki yazın, yoksa beş gün iki kez eklenir. Yazılmazsa bilinmiyor sayılır, iki durum da hesaplanır.",
      ),
    tatilde_gorulur: z
      .enum(UC_DEGER)
      .optional()
      .describe(
        "Dava ya da iş 20 Temmuz–31 Ağustos arasında da görülüyor mu? evet: 6100 m.103'teki işler (ör. işçinin açtığı dava, nafaka, velayet, çekişmesiz yargı) " +
          "ya da çalışmaya ara vermeyen idare ya da vergi mahkemesi (2577 m.61/1: bölge idare mahkemesinin bulunduğu il merkezi dışında, yalnız bir idare ya da bir vergi mahkemesi olan yer). " +
          "hayir: yalnız böyle olmadığını biliyorsanız; icra mahkemesi, iflas ve konkordato kararlarına karşı istinaf ve temyizde hayir yazmayın. " +
          "Emin değilseniz bu alanı boş bırakın: bilinmiyor sayılır, iki durum da hesaplanır.",
      ),
    mahkeme: z.enum(["idare", "vergi"]).optional().describe("Yalnız idari_dava için, orada zorunlu: dava süresi iki mahkemede farklıdır. Danıştayda ilk derecede açılacak davada idare yazın. Bilmiyorsanız kullanıcıya sorun."),
    kanun_no: z
      .string()
      .meta({ pattern: "^[1-9][0-9]{0,8}$" })
      .optional()
      .describe(
        "Para cezasını düzenleyen kanunun numarası, yalnız rakam (ör. 5326). Soru para cezasıysa cezanın hangi kanundan verildiğini önce kullanıcıya sorun (ceza kararında yazar): başvuru yolu ve süre kanuna göre değişir. " +
          "Bilinmiyorsa sure: idari_para_cezasi yazın ve bu alanı boş bırakın; araç ne yapılacağını söyler. kabahat_cezasina_basvuru ve ceza_indirimli_odeme bu alan olmadan hesaplanmaz. kvkk_cezasina_dava ve tuketici_cezasina_dava bu alan boşken de hesaplanır: kanunu sormadan seçmeyin. " +
          "Para cezasını idari_dava ile sormayın: kanun_no yazılırsa araç tarih vermez, cezanın yolunu söyler; yazılmazsa ceza olduğunu göremez, cezaya uymayan bir tarih verebilir. " +
          "Ayrığı Vergi Usul Kanunundaki vergi cezasıdır: sure: idari_dava, mahkeme: vergi yazın, bu alanı boş bırakın. Gümrük cezası bu ayrığa girmez. " +
          "Soru para cezası değilse yazmayın.",
      ),
    yanit_tarihi: z
      .string()
      .meta({ pattern: `^(?:${GUN_KALIBI}|yok)$` })
      .optional()
      .describe("Yalnız kvkk_kurula_sikayet için, orada zorunlu: veri sorumlusunun yanıtının öğrenildiği gün (YYYY-AA-GG); yanıt gelmediyse yok yazın. Başvuru gününden (baslangic) önce olamaz."),
  })
  .superRefine((g: HesapGirdisi, ctx) => {
    for (const sorun of girdiSorunlari(g)) {
      const ayrac = sorun.indexOf(": ");
      ctx.addIssue({ code: "custom", path: [sorun.slice(0, ayrac)], message: sorun.slice(ayrac + 2) });
    }
  });

/** Açıklama en çok 2.048 karakterdir (test/araclar-listesi.test.ts); metin tasarım §6.2'dendir, `belirsizlikler` eklenmiştir. İstemciler araçları ada, başlığa ve açıklamaya göre arar: ikisi de kullanıcının sorarken kullandığı sözlerle başlar. */
export const HESAPLA_TANIMI = {
  title: "Son gün hesabı: itiraz, dava, cayma ve cevap süresi",
  description:
    "Son gün ne zaman, en geç hangi gün, kaç gün var, süre doldu mu diye sorulduğunda çağırın. Bir başlangıç gününden, listedeki 19 yasal süreyi kanundaki kurala göre sayar: KVKK (başvuruya yanıt, Kurula şikâyet, Kurula belge, Kurul kararını yerine getirme, standart sözleşme bildirimi), " +
    "internetten satış (cayma süresi, mal teslimi), idari para cezası (itiraz ya da başvuru, dava, indirimli ödeme), dava ve icra (cevap dilekçesi, istinaf ve temyiz süresi, idari dava açma süresi, ödeme emrine ve tüketici hakem heyeti kararına itiraz süresi), işten çıkarılma (arabulucuya başvuru, işe iade davası). " +
    "Hafta sonunu, resmî tatili, adli tatili ve elektronik tebliği hesaba katar: gün sayısını ezberden yazmayın, günü kendiniz saymayın. Sürenin dolup dolmadığını ve kaç gün kaldığını söylemez: sonuç, verdiğiniz başlangıca ve yazılan kurala göre hesaplanan gündür; kesin söz değildir, kullanıcıya böyle aktarın. " +
    "durum iki_tarih ise kanun açık değildir ya da bir koşul bilinmiyordur: en_erken ve en_gec tarihlerinin ikisini de yazın, birini seçmeyin. " +
    "İşi yapacak olan en erken güne, karşı tarafı bekleyen en geç güne göre davranır. " +
    "teblig: elektronik ise baslangic iletinin adrese ulaştığı gündür, beş günü araç ekler. Tebliğ edilmiş sayıldığı günü biliyorsanız fiziki yazın. " +
    "İdari para cezasında önce cezanın hangi kanundan verildiğini kullanıcıya sorun: süre kanuna göre değişir. kanun_no ile sure: idari_para_cezasi yazarsanız yolu araç bulur. " +
    "Bilmediğiniz koşulu uydurmayın, bilinmiyor bırakın. durum hesaplanamadi ise yanıtta tarih yoktur: neden ve ne_yapmali alanlarını izleyin, yerine kendi hesabınızı koymayın. " +
    "Listede olmayan süre için sure: listede_yok yazın; araç gün sayısı kabul etmez. adimlar günü ve maddeyi, dayanaklar alıntıyı ve bağlantıyı taşır. " +
    "varsayimlar, belirsizlikler ve kapsamaz alanlarını kullanıcıya aktarın: tebliğin geçerliliği, eski hâle getirme, idari izin ve süreleri durduran kanunlar hesaba katılmaz. " +
    "Kuralları ajanlar yazıp inceledi, hukukçu onayı yoktur. Para, faiz ve zamanaşımı hesaplamaz. Yanıt hukuki görüş değildir.",
  sema: HesaplaGirdisi,
} as const;

/** Başlangıç gününden başka, onsuz tarih verilmeyen alan ve örnek çağrıda onun yerine yazılan tarif. */
const EK_ALANLAR: Partial<Record<SureSecenegi, [alan: HesapKosulu, deger: string]>> = {
  idari_dava: ["mahkeme", "idare ya da vergi"],
  kvkk_kurula_sikayet: ["yanit_tarihi", "yanıtın günü, gelmediyse yok"],
};

/**
 * Süre ya da başlangıç günü yazılmamışsa («kaç gün» sorusu) eksik olanı tek cümleyle söyler; gün varsayılmaz. Alan yazılmışsa `null`: ortak cümle kalır.
 * Listedeki sürenin gün sayısı araçtadır; listede olmayanda gün sayısı da eksiktir. Süre başka bir alan daha istiyorsa o da burada, örnek çağrıyla söylenir. Gün tanınmayan bir alana yazılmışsa kullanıcıya sorulmaz, yeri söylenir.
 */
const eksikBilgi =
  (ham: unknown) =>
  (alan: string): string | null => {
    const { sure, baslangic, mahkeme, kanun_no } = ham as Record<string, unknown>;
    if (alan === "sure" && sure == null) return "sure: hangi sürenin sorulduğu eksik, listeden seçin, listede yoksa listede_yok yazın";
    if (alan === "mahkeme" && mahkeme !== "idare" && mahkeme !== "vergi") return "mahkeme: idare ya da vergi yazın, bilmiyorsanız kullanıcıya sorun";
    if (alan !== "baslangic" || baslangic != null) return null;
    const baskaAlanda = Object.entries(ham as object).some(([ad, deger]) => !(ad in HesaplaGirdisi.shape) && typeof deger === "string" && /^\d{1,4}[-./ ](?:\d\d?|\p{L}+)[-./ ]\d\d/u.test(deger));
    const gun = baskaAlanda ? "başka alana yazdığınız gün buysa baslangic alanına yazın" : "kullanıcıya sorun";
    if (sure === "listede_yok") return `baslangic: başlangıç günü eksik, ${gun}, aranan sürenin gün sayısı da araçta yok: sayıyı süreyi yazan maddeden okuyun (mevzuat_ara, mevzuat_getir), ikisini de tahmin etmeyin`;
    const secenek = SURE_SECENEKLERI.find((s) => s === sure);
    // Cümlenin günü anlatan bölümü, tek cümleye girecek biçimde: vekile tebliğ kalır, kapsam notu (`; yalnız …`) ile sonraki cümleler düşer.
    const olay = secenek === undefined ? "" : ` (${BASLANGIC_GUNLERI[secenek].split(/\. | \(|; yalnız /u)[0]!.replace(", kullanıcıya sorun", "").replaceAll(";", ",")})`;
    const [ek, deger] = (secenek && EK_ALANLAR[secenek]) ?? [];
    const ekEksik = ek === undefined || (ham as Record<string, unknown>)[ek] != null ? "" : `, ${ek} alanı da eksik, örnek: hesapla ${JSON.stringify({ sure, baslangic: "YYYY-AA-GG", [ek]: deger })}`;
    // 213'ün cezasında dava süresi `kanun_no` ile bulunmaz (`metinler.ts` `vergiDavasi`)
    const vergi = kanun_no === "213" && sure !== "ceza_indirimli_odeme" ? ", vergi cezasında kanun_no yazmadan sure: idari_dava, mahkeme: vergi ile sorun" : "";
    return `baslangic: başlangıç günü eksik${olay}, ${gun}, tahmin etmeyin${ekEksik}${vergi}`;
  };

// --- yanıt ------------------------------------------------------------------------------------------------------------

/** Süre kataloğu ve 1–7'nin sayısının okunduğu uyum kuralları. Üretimde ikisi de gömülüdür; testler kendi nesnesini verir. */
export type HesapKaynagi = Pick<HesapBaglami, "katalog" | "kurallar">;
const gomuluSureler = gomuluJson<SureKatalogu>(surelerJson);
const gomuluHesapKaynagi = (): HesapKaynagi => ({ katalog: gomuluSureler(), kurallar: gomuluUyumKaynagi().katalog });

export async function hesaplaZarfi(ctx: FederasyonBaglami, girdi: unknown, kaynak: HesapKaynagi = gomuluHesapKaynagi()): Promise<Zarf> {
  const g = girdiDogrula(HesaplaGirdisi, girdi, eksikBilgi(girdi));
  const simdi = saatAl(ctx).simdi();
  const { sonuc, uyarilar, notlar } = await sureHesapla(g, { ...kaynak, bugun: istanbulZamani(simdi).slice(0, 10), ab: arsivAl(ctx) });
  const hesap: HesapSonucu = { tip: "hesap", ...sonuc, validity_signal: null, bayatlik: null, consensus_signal: null };
  return zarfKur({ durum: "sonuc_var", uyari: uyarilar, kaynaklarDurumu: [{ kaynak: "hesap", durum: "tamam" }], sorgu: g, notlar, toplam: 1, sonuclar: [hesap], simdi });
}

export const hesaplaAraci = guvenli("hesapla", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await hesaplaZarfi(ctx, girdi)));

export function hesaplaAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "hesapla", HESAPLA_TANIMI, (girdi) => hesaplaAraci(girdi, ctx));
}
