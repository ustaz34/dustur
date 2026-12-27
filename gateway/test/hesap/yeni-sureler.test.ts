// İlk on altıdan sonra eklenen süreler: gerçek süre dosyaları ve resmî bayram listesiyle akıştan geçer.
//
// Günler kanundan elle sayıldı, araçtan alınmadı; gerekçesi satırın üstündedir. Tutmayan satırda önce kod ve madde metni denetlenir, beklenen gün sonra.

import { beforeAll, describe, expect, test, vi } from "vitest";

import { HESAP_SURELERI, type Gun, type HesapGirdisi, type HesapSuresi, type SureKatalogu, type SureKaydi } from "../../src/hesap/tipler";
import { sureHesapla } from "../../src/hesap/yurut";
import { BUGUN, gercekKatalog, gercekKurallar } from "./ornek-katalog";

beforeAll(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});

const katalog = gercekKatalog();
const kurallar = gercekKurallar();
const hesapla = (g: HesapGirdisi, k: SureKatalogu = katalog) => sureHesapla(g, { katalog: k, kurallar, bugun: BUGUN, ab: null });

type Satir = [durum: string, girdi: Omit<HesapGirdisi, "sure">, en_erken: Gun, en_gec: Gun];
const GUNLER: Partial<Record<HesapSuresi, Satir[]>> = {
  // 4857 m.20/1: tebliğden bir ay. Kanun gün saymayı yazmıyor. En erken: ilk gün de sayılır (karşılık gelen günden bir gün önce) ve süre uzamaz.
  // En geç: izleyen ayın aynı günü, o ayda yoksa ayın son günü; tatilse izleyen iş günü. Adli tatil hiçbir okumada uzatmaz.
  ise_iade_arabuluculuk: [
    // 5 Ekim → 5 Kasım Perşembe; ilk gün sayılırsa 4 Kasım Çarşamba
    ["olağan", { baslangic: "2026-10-05", teblig: "fiziki" }, "2026-11-04", "2026-11-05"],
    // nisanda 31 yok: 30 Nisan Perşembe; ilk gün sayılırsa 29 Nisan Çarşamba
    ["31 Mart, 31'i olmayan ay", { baslangic: "2026-03-31", teblig: "fiziki" }, "2026-04-29", "2026-04-30"],
    // 28 Şubat Cumartesi → 2 Mart Pazartesi; ilk gün sayılırsa 27 Şubat Cuma
    ["31 Ocak, şubatın sonu cumartesi", { baslangic: "2026-01-31", teblig: "fiziki" }, "2026-02-27", "2026-03-02"],
    // artık yıl: 29 Şubat 2028 Salı; ilk gün sayılırsa 28 Şubat, Ramazan Bayramının son günü (26–28 Şubat): uzamayan okumada orada biter
    ["31 Ocak, artık yıl", { baslangic: "2028-01-31", teblig: "fiziki" }, "2028-02-28", "2028-02-29"],
    // 14 Kasım Cumartesi → 16 Kasım Pazartesi; ilk gün sayılırsa 13 Kasım Cuma
    ["hafta sonu", { baslangic: "2026-10-14", teblig: "fiziki" }, "2026-11-13", "2026-11-16"],
    // 1 Ocak 2027 Cuma yılbaşı, ardından hafta sonu → 4 Ocak Pazartesi; ilk gün sayılırsa 31 Aralık Perşembe
    ["yılbaşı", { baslangic: "2026-12-01", teblig: "fiziki" }, "2026-12-31", "2027-01-04"],
    // 27 Mayıs Kurban Bayramının ilk günü (27–30 Mayıs), 31 Mayıs Pazar → 1 Haziran Pazartesi; ilk gün sayılırsa 26 Mayıs Salı, arife
    ["Kurban Bayramı", { baslangic: "2026-04-27", teblig: "fiziki" }, "2026-05-26", "2026-06-01"],
    // 1 Ağustos Cumartesi → 3 Ağustos Pazartesi, 7 Eylül değil: 6100 m.104 yalnız o Kanunun sürelerini uzatır. İlk gün sayılırsa 31 Temmuz Cuma
    ["adli tatilin içinde", { baslangic: "2026-07-01", teblig: "fiziki" }, "2026-07-31", "2026-08-03"],
    // ileti 5 Ekim'de ulaştı: 10 Ekim'de tebliğ edilmiş sayılır (7201 m.7/a) → 10 Kasım Salı; ilk gün sayılırsa 9 Kasım Pazartesi
    ["elektronik tebligat", { baslangic: "2026-10-05", teblig: "elektronik" }, "2026-11-09", "2026-11-10"],
    // yolu bilinmiyor: en erken fiziki okumadan (4 Kasım), en geç elektronik okumadan (10 Kasım)
    ["tebliğin yolu bilinmiyor", { baslangic: "2026-10-05" }, "2026-11-04", "2026-11-10"],
  ],
  // 4857 m.20/1: son tutanaktan iki hafta, yani haftanın aynı günü (6100 m.92/2); tatilse izleyen iş günü (m.93).
  // Adli tatil uzatmaz: işçinin açtığı dava adli tatilde de görülür (m.103/1-ç), uzama yalnız 6100'ün kendi süreleri içindir (m.104).
  ise_iade_davasi: [
    // 5 Ekim Pazartesi → 19 Ekim Pazartesi
    ["olağan", { baslangic: "2026-10-05" }, "2026-10-19", "2026-10-19"],
    // nisan 30 gündür: 30 Nisan Perşembe → 14 Mayıs Perşembe
    ["ayın son günü, 31'i olmayan ay", { baslangic: "2026-04-30" }, "2026-05-14", "2026-05-14"],
    // şubat 28 gündür: 16 Şubat Pazartesi → 2 Mart Pazartesi
    ["şubatın sonundan taşar", { baslangic: "2026-02-16" }, "2026-03-02", "2026-03-02"],
    // 2028'de şubat 29 gündür: 16 Şubat Çarşamba → 1 Mart Çarşamba
    ["artık yılın şubatından taşar", { baslangic: "2028-02-16" }, "2028-03-01", "2028-03-01"],
    // 31 Ekim Cumartesi → 2 Kasım Pazartesi
    ["hafta sonu", { baslangic: "2026-10-17" }, "2026-11-02", "2026-11-02"],
    // 1 Ocak 2027 Cuma yılbaşı, ardından hafta sonu → 4 Ocak Pazartesi
    ["yılbaşı", { baslangic: "2026-12-18" }, "2027-01-04", "2027-01-04"],
    // 28 Mayıs Kurban Bayramının ikinci günü; 30 Mayıs Cumartesi biter, 31 Mayıs Pazar → 1 Haziran Pazartesi
    ["Kurban Bayramı", { baslangic: "2026-05-14" }, "2026-06-01", "2026-06-01"],
    // 15 Temmuz Çarşamba resmî tatil → 16 Temmuz Perşembe
    ["15 Temmuz", { baslangic: "2026-07-01" }, "2026-07-16", "2026-07-16"],
    // 24 Temmuz Cuma: adli tatilin içinde, 7 Eylül'e uzamaz
    ["adli tatilin içinde", { baslangic: "2026-07-10" }, "2026-07-24", "2026-07-24"],
    // 25 Temmuz Cumartesi → 27 Temmuz Pazartesi
    ["adli tatilin içinde, hafta sonu", { baslangic: "2026-07-11" }, "2026-07-27", "2026-07-27"],
    // 18 Temmuz Cumartesi → 20 Temmuz Pazartesi, adli tatilin ilk günü: yine uzamaz
    ["hafta sonundan adli tatile kayar", { baslangic: "2026-07-04" }, "2026-07-20", "2026-07-20"],
    // 28 Ekim Çarşamba yarım gün tatildir; tatil sayılırsa 29 Ekim'den sonraki iş günü 30 Ekim Cuma
    ["yarım gün", { baslangic: "2026-10-14" }, "2026-10-28", "2026-10-30"],
  ],
  // 6502 m.70/3: tebliğden iki hafta; sayım 6100 m.92/2 ve m.93 (6502 m.73/4). İş adli tatile tabi olsa bile uzama açık değildir: m.104 «bu Kanunun tayin ettiği» süreleri uzatır,
  // bu süreyi 6502 yazıyor. Dönemin içinde biten sürede bu yüzden iki tarih çıkar; yalnız işin adli tatilde görüldüğü bildirilirse tek tarih.
  hakem_heyeti_itiraz: [
    // 5 Ekim Pazartesi → 19 Ekim Pazartesi
    ["olağan", { baslangic: "2026-10-05", teblig: "fiziki" }, "2026-10-19", "2026-10-19"],
    // nisan 30 gündür: 30 Nisan Perşembe → 14 Mayıs Perşembe
    ["ayın son günü, 31'i olmayan ay", { baslangic: "2026-04-30", teblig: "fiziki" }, "2026-05-14", "2026-05-14"],
    // şubat 28 gündür: 16 Şubat Pazartesi → 2 Mart Pazartesi
    ["şubatın sonundan taşar", { baslangic: "2026-02-16", teblig: "fiziki" }, "2026-03-02", "2026-03-02"],
    // 31 Ekim Cumartesi → 2 Kasım Pazartesi
    ["hafta sonu", { baslangic: "2026-10-17", teblig: "fiziki" }, "2026-11-02", "2026-11-02"],
    // 1 Ocak 2027 Cuma yılbaşı, ardından hafta sonu → 4 Ocak Pazartesi
    ["yılbaşı", { baslangic: "2026-12-18", teblig: "fiziki" }, "2027-01-04", "2027-01-04"],
    // 24 Temmuz Cuma; uzarsa 31 Ağustos'tan bir hafta sonrası, 7 Eylül Pazartesi
    ["adli tatilin içinde", { baslangic: "2026-07-10", teblig: "fiziki" }, "2026-07-24", "2026-09-07"],
    ["adli tatilin içinde, iş adli tatile tabi", { baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "hayir" }, "2026-07-24", "2026-09-07"],
    ["adli tatilin içinde, iş adli tatilde görülüyor", { baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "evet" }, "2026-07-24", "2026-07-24"],
    // 7 Eylül 2025 Pazar → 8 Eylül Pazartesi
    ["adli tatilin içinde, 7 Eylül pazar", { baslangic: "2025-07-10", teblig: "fiziki" }, "2025-07-24", "2025-09-08"],
    // 18 Temmuz Cumartesi → 20 Temmuz Pazartesi, adli tatilin ilk günü
    ["hafta sonundan adli tatile kayar", { baslangic: "2026-07-04", teblig: "fiziki" }, "2026-07-20", "2026-09-07"],
    // 31 Ağustos Pazartesi, adli tatilin son günü
    ["adli tatilin son günü", { baslangic: "2026-08-17", teblig: "fiziki" }, "2026-08-31", "2026-09-07"],
    // 1 Eylül Salı: dönem bitti, uzama tartışması yok
    ["adli tatilden bir gün sonra", { baslangic: "2026-08-18", teblig: "fiziki" }, "2026-09-01", "2026-09-01"],
    // ileti 5 Ekim'de ulaştı: 10 Ekim'de tebliğ edilmiş sayılır (213 m.107/A, 7201 m.7/a) → 24 Ekim Cumartesi → 26 Ekim Pazartesi
    ["elektronik tebligat", { baslangic: "2026-10-05", teblig: "elektronik" }, "2026-10-26", "2026-10-26"],
    // yolu bilinmiyor: fiziki okuma 19 Ekim, elektronik okuma 26 Ekim
    ["tebliğin yolu bilinmiyor", { baslangic: "2026-10-05" }, "2026-10-19", "2026-10-26"],
  ],
};

const sinanan = Object.keys(GUNLER) as HesapSuresi[];

test("sonradan eklenen her sürenin elle hesaplanmış günleri vardır", () => {
  expect(sinanan).toEqual(HESAP_SURELERI.slice(16));
  for (const sure of sinanan) expect(new Set(GUNLER[sure]!.map(([, g]) => JSON.stringify(g))).size, sure).toBeGreaterThanOrEqual(6);
});

/** Beklenen günü tutmayan satırların adları. */
async function dusenler(sure: HesapSuresi, boz: (s: SureKaydi) => void): Promise<string[]> {
  const k = structuredClone(katalog);
  boz(k.sureler.find((s) => s.sure === sure)!);
  const liste: string[] = [];
  for (const [ad, g, erken, gec] of GUNLER[sure]!) {
    const { sonuc } = await hesapla({ sure, ...g }, k);
    if (sonuc.en_erken?.tarih !== erken || sonuc.en_gec?.tarih !== gec) liste.push(ad);
  }
  return liste;
}

describe.each(sinanan)("%s", (sure) => {
  test.each(GUNLER[sure]!)("%s", async (_ad, g, erken, gec) => {
    const { sonuc } = await hesapla({ sure, ...g });
    expect([sonuc.neden, sonuc.en_erken?.tarih, sonuc.en_gec?.tarih]).toEqual([null, erken, gec]);
    expect(sonuc.durum).toBe(erken === gec ? "tek_tarih" : "iki_tarih");
  });

  test("bozma: bir birim uzun sayılırsa her satır düşer", async () => {
    expect(await dusenler(sure, () => {})).toEqual([]);
    expect(await dusenler(sure, (s) => s.uzunluk!.deger++)).toEqual(GUNLER[sure]!.map(([ad]) => ad));
  });
});

const metinler = async (g: HesapGirdisi) => {
  const { sonuc, notlar } = await hesapla(g);
  return { sonuc, notlar, adimlar: sonuc.adimlar.map((a) => a.dayanak), belirsizlik: sonuc.belirsizlikler.join("\n"), varsayim: sonuc.varsayimlar.join("\n"), kapsamaz: sonuc.kapsamaz.join("\n"), adresler: sonuc.dayanaklar.map((d) => d.tr_uri) };
};

describe("ise_iade_arabuluculuk: metinler", () => {
  const G: HesapGirdisi = { sure: "ise_iade_arabuluculuk", baslangic: "2026-07-01", teblig: "fiziki" };

  test("gün sayma kuralının yazmadığı söylenir, adli tatil adımı yoktur", async () => {
    const { belirsizlik, adimlar, varsayim, kapsamaz } = await metinler(G);
    expect(belirsizlik).toContain("Süreyi yazan kanun ilk günün sayılıp sayılmayacağını ve tatile rastlayan sürenin uzayıp uzamayacağını yazmıyor");
    expect(adimlar).not.toContain("6100 m.104");
    expect(varsayim).toMatch(/7036 m\.9.*6100 m\.92, m\.93/u);
    expect(kapsamaz).toMatch(/Adli tatil uzaması hesaplanmaz.*6100 m\.104.*6100 m\.103\/1-ç/u);
  });

  // Başlangıcı geciktirecek dört yanlış: ihbar süresinin sonu, KEP'i elektronik tebligat saymak, imzadan kaçınma, dava yolu
  test("başlangıcı geciktiren yanlışlar yazılıdır", async () => {
    const { sonuc, varsayim, kapsamaz } = await metinler(G);
    expect(sonuc.baslangic.olay).toContain("ihbar süresinin bittiği gün yazılmaz");
    expect(varsayim).toMatch(/ihbar süresi verilmesi ya da ücretinin peşin ödenmesi bu günü ertelemez \(4857 m\.17, m\.20\/1\)/u);
    // m.109 imzasızlığın tutanakla tespit edileceğini yazar, hangi günün sayılacağını değil: başvuracak olan önceki günü, bekleyen sonrakini alır
    expect(varsayim).toMatch(/imzalamadıysa durum tutanakla tespit edilir \(4857 m\.109\): başvuracak işçi bildirimin verilmek istendiği günü yazsın, bekleyen işveren tutanağın gününü de hesaba katsın/u);
    expect(kapsamaz).toMatch(/KEP.*teblig alanına elektronik yazmayın/u);
    expect(kapsamaz).toMatch(/Fesih bildirimi «her hâlde yazılı yapılır» \(4857 m\.109\)/u);
    expect(kapsamaz).toMatch(/hak düşürücü süre işlemez \(7036 m\.3\/17\)/u);
  });

  // 7036 m.11 ile gelen metin 1 Ocak 2018'de yürürlüğe girdi (7036 m.38/1-a)
  test("1/1/2018 öncesi başlangıç hesaplanmaz", async () => {
    const { sonuc } = await hesapla({ ...G, baslangic: "2017-12-31" });
    expect(sonuc).toMatchObject({ neden: "kural_o_tarihte_yoktu", en_erken: null, en_gec: null });
    expect(sonuc.ne_yapmali).toContain("7036 m.38/1-a");
  });
});

describe("ise_iade_davasi: metinler", () => {
  const G: HesapGirdisi = { sure: "ise_iade_davasi", baslangic: "2026-07-10" };

  test("adli tatilin uzatmadığı, maddesiyle yazılıdır; tatilde_gorulur sonucu değiştirmez", async () => {
    const { varsayim, adimlar, adresler, sonuc } = await metinler(G);
    expect(varsayim).toMatch(/Adli tatil uzaması uygulanmadı: .*6100 m\.103\/1-ç.*6100 m\.104/u);
    expect(adimlar).toEqual(["4857 m.20/1"]);
    expect(adresler).toEqual(expect.arrayContaining(["tr://kanun/4857/m20/f1", "tr://kanun/7036/m9/f1", "tr://kanun/6100/m103/f1"]));
    for (const tatilde_gorulur of ["evet", "hayir", "bilinmiyor"] as const) {
      const y = await metinler({ ...G, tatilde_gorulur });
      expect(y.sonuc, tatilde_gorulur).toEqual(sonuc);
      expect(y.notlar.some((n) => n.startsWith("tatilde_gorulur bu sürede kullanılmadı")), tatilde_gorulur).toBe(tatilde_gorulur !== "bilinmiyor");
    }
  });

  test("bozma: adli tatil uygulanırsa dönemin içinde biten satırlar düşer", async () => {
    const IC = ["adli tatilin içinde", "adli tatilin içinde, hafta sonu", "hafta sonundan adli tatile kayar"];
    for (const ara_verme of ["uygulanir", "tartismali"] as const) expect(await dusenler("ise_iade_davasi", (s) => (s.ara_verme = ara_verme)), ara_verme).toEqual(IC);
  });

  // Tebliğ aranmaz: süre tutanağın düzenlendiği gün işler. Elektronik tebligatın beş günü eklenirse tarih geç çıkardı.
  test("başlangıç tutanağın günüdür, tebliğ yolu sonucu değiştirmez", async () => {
    const { sonuc } = await metinler(G);
    expect(sonuc.baslangic.olay).toContain("Tutanağın size ulaştığı ya da sizin öğrendiğiniz gün yazılmaz");
    const e = await metinler({ ...G, teblig: "elektronik" });
    expect(e.sonuc).toEqual(sonuc);
    expect(e.notlar.join("\n")).toContain("elektronik tebliğin beş günü eklenmedi");
  });

  // 6356 m.24/1: süre fesih bildiriminin tebliğinden işler; m.24/5 aynı kuralı işyerinde çalışan yöneticiye de uygular. İki hafta onlara geç gün verebilir
  test("geç güne götürebilecek iki ayrık listenin başındadır", async () => {
    const [temsilci, konu] = (await metinler(G)).sonuc.kapsamaz;
    expect(temsilci).toMatch(/^İşyeri sendika temsilcisi ya da işyerinde çalışmaya devam eden .* yöneticisi iseniz bu tarihi kullanmayın\./u);
    expect(temsilci).toMatch(/fesih bildiriminin tebliğinden sayılır \(6356 m\.24\/1, m\.24\/5\); .* son gün daha erken olabilir\.$/u);
    expect(konu).toMatch(/^Bu süre yalnız işe iade talebi içindir \(4857 m\.20\/1\)\. Kıdem ve ihbar tazminatı, ücret ve izin alacağı .* Kira, ticaret ya da tüketici uyuşmazlığındaki arabuluculuk da bu süreyi başlatmaz\./u);
  });

  test("öbür süreler ayrı yazılıdır", async () => {
    const { varsayim, kapsamaz } = await metinler(G);
    expect(kapsamaz).toContain("yeniden başvurma süresi, kesinleşen ret kararının resen tebliğiyle başlar (4857 m.20/1)");
    expect(varsayim).toContain("ondan artan günler dava süresine eklenmez");
    // 4857 m.21: on işgünü; iki haftadan kısa olduğu söylenemez
    expect(kapsamaz).toMatch(/işe başlamak için işverene başvurması ayrı bir süreye bağlıdır \(4857 m\.21\)/u);
  });
});

describe("hakem_heyeti_itiraz: metinler", () => {
  const G: HesapGirdisi = { sure: "hakem_heyeti_itiraz", baslangic: "2026-07-10", teblig: "fiziki" };
  const TARTISMALI = "Adli tatil uzaması yalnız «bu Kanunun tayin ettiği» süreler içindir (6100 m.104); bu süreyi başka bir kanun yazıyor (6502 m.70/3).";

  // Belirsizlik cümleleri 9. süre için idari yargının sözleriyle yazılmıştı; burada adli yargınınkiler çıkmalı
  test("uzamanın tartışmalı olduğu, adli yargının maddeleriyle yazılır", async () => {
    for (const tatilde_gorulur of [undefined, "hayir"] as const) {
      const { belirsizlik, varsayim, sonuc } = await metinler({ ...G, ...(tatilde_gorulur && { tatilde_gorulur }) });
      expect(belirsizlik).toContain(TARTISMALI);
      expect(belirsizlik).not.toMatch(/2577|çalışmaya ara verme/iu);
      expect(varsayim).not.toContain("Adli tatil uzaması hesaba katıldı"); // tartışmalı uzama, uygulanmış gibi yazılmaz
      expect(belirsizlik.includes("Öğrenince tatilde_gorulur alanına yazıp yeniden sorun.")).toBe(tatilde_gorulur === undefined);
      if (tatilde_gorulur === undefined) expect(belirsizlik).toContain("adli tatile tabi işte de uzama bu sürede tartışmalıdır (6100 m.104)");
      expect(sonuc.adimlar.find((a) => a.dayanak === "6100 m.104")?.aciklama).toMatch(/[Uu]zama bu süreye de uygulanırsa süre, dönemin bitiminden itibaren bir hafta uzar/u);
    }
  });

  test("iş adli tatilde görülüyorsa tek tarih; bekleyene uzamış olabileceği söylenir", async () => {
    const { varsayim, belirsizlik } = await metinler({ ...G, tatilde_gorulur: "evet" });
    expect(belirsizlik).toBe("");
    expect(varsayim).toMatch(/karşı tarafı bekleyen.*7 Eylül 2026 Pazartesi gününe uzamış olabileceğini/u);
    expect(varsayim).not.toContain("gününe uzar (6100 m.104)");
  });

  test("elektronik tebliğde iki madde birden dayanaktır (6502 m.70/2)", async () => {
    const e = await metinler({ ...G, baslangic: "2026-10-05", teblig: "elektronik" });
    expect(e.adimlar[0]).toBe("7201 m.7/a, 213 m.107/A");
    expect(e.adresler.filter((u) => /\/(?:213|7201)\//u.test(u)).map((u) => u.split("/")[3])).toEqual(["7201", "213"]);
    expect((await metinler(G)).adresler.filter((u) => /\/(?:213|7201)\//u.test(u))).toEqual([]);
    // öbür adli sürede 213 sayılı Kanun yoktur
    expect((await metinler({ sure: "hukuk_cevap_dilekcesi", baslangic: "2026-10-05", teblig: "elektronik" })).adresler.join()).not.toContain("/213/");
  });

  // 6502 m.70/2: elektronik tebliğ «taraflara veya vekillerine» yapılır; yalnız vekile yapılan tebliği yazdırmak geç gün verebilir
  test("hem tarafa hem vekile tebliğ yapıldıysa önceki gün yazdırılır", async () => {
    const { sonuc, varsayim } = await metinler(G);
    expect(sonuc.baslangic.olay).toContain("vekile yapılan tebliğin günü yazılır; size de tebliğ yapıldıysa ikisinden önce olan gün yazılır");
    expect(varsayim).toMatch(/elektronik ortamda «taraflara veya vekillerine» tebliğ edilir; bu yapılamazsa 7201 sayılı Kanun uygulanır \(6502 m\.70\/2\)/u);
    expect(varsayim).toContain("itiraz edecek olan önceki günü yazsın, karşı tarafı bekleyen sonraki günü de hesaba katsın");
    // ikisi de elektronik: 1 Ekim → 6 Ekim → 20 Ekim Salı; 8 Ekim → 13 Ekim → 27 Ekim Salı
    const son = async (baslangic: Gun, teblig: "elektronik" | "fiziki") => (await hesapla({ ...G, baslangic, teblig })).sonuc.en_erken?.tarih;
    expect([await son("2026-10-01", "elektronik"), await son("2026-10-08", "elektronik")]).toEqual(["2026-10-20", "2026-10-27"]);
    // yollar ayrıysa önceki gün erken tarihi vermez: 2 Ekim'de elden yapılan tebliğ 16 Ekim Cuma biter, 1 Ekim'de ulaşan iletiden önce
    expect(await son("2026-10-02", "fiziki")).toBe("2026-10-16");
    expect(varsayim).toContain("Biri elektronik, öbürü başka yolla yapıldıysa ikisini ayrı ayrı sorun: itiraz edecek olan erken tarihi, karşı tarafı bekleyen geç tarihi esas alsın.");
  });

  test("213 m.107/A'nın eski metninin okunmadığı ve itirazın verileceği yer yazılıdır", async () => {
    const { sonuc, varsayim } = await metinler(G);
    expect(varsayim).toMatch(/213 m\.107\/A'nın bugünkü metni uygulandı\. Maddeyi 24\/6\/2026 tarihli 7587 sayılı Kanun değiştirdi; önceki metni okunmadı/u);
    expect(sonuc.kullanim).toContain("hakem heyetinin ya da tüketicinin yerleşim yerinin bulunduğu yerdeki tüketici mahkemesine");
  });

  // 7499 sayılı Kanunun değiştirdiği süre, 1 Haziran 2024'te ve sonrasında verilen kararlara uygulanır (7499 geçici m.1/1-e)
  test("1/6/2024 öncesi hesaplanmaz, sonra tebliğ edilen eski karar ayrı yazılır", async () => {
    const { sonuc } = await hesapla({ ...G, baslangic: "2024-05-31" });
    expect(sonuc).toMatchObject({ neden: "kural_o_tarihte_yoktu", en_erken: null, en_gec: null });
    expect(sonuc.ne_yapmali).toContain("7499 geçici m.1/1-e");
    expect((await hesapla(G)).sonuc.kapsamaz[0]).toMatch(/^1\/6\/2024 tarihinden önce verilen karar, sonra tebliğ edilmiş olsa bile/u);
  });

  test("bozma: uzama kesinmiş ya da hiç yokmuş gibi sayılırsa satırlar düşer", async () => {
    const DONEMDE = GUNLER.hakem_heyeti_itiraz!.filter(([, , erken, gec]) => gec.slice(5, 7) === "09" && erken !== gec).map(([ad]) => ad);
    expect(DONEMDE).toHaveLength(5);
    expect(await dusenler("hakem_heyeti_itiraz", (s) => (s.ara_verme = "uygulanir"))).toEqual(["adli tatilin içinde, iş adli tatile tabi"]);
    expect(await dusenler("hakem_heyeti_itiraz", (s) => (s.ara_verme = "uygulanmaz"))).toEqual(DONEMDE);
  });
});
