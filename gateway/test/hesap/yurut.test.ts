// Hesap akışı (tasarım §5, §6.4, §7): girdiden yanıta. Beklenen günler elle hesaplanmıştır. Tarih verilmeyen durumlar `hesaplamamali.test.ts`tedir.

import { beforeAll, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { GirdiHatasi } from "../../src/girdi-hatasi";
import { maddeIzi } from "../../src/hesap/madde-izi";
import { kisaAtif } from "../../src/hesap/metinler";
import { HESAP_SURELERI, type Gun, type HesapGirdisi } from "../../src/hesap/tipler";
import { girdiSorunlari, sureHesapla, type HesapBaglami } from "../../src/hesap/yurut";
import { dayanilanKanunlar, kanunuKarsilastir } from "../../src/uyum/nobet";
import { BUGUN, DOGRULAMA, dayanakBul, dosya, gercekKatalog, gercekKurallar, ornekArsiv, ornekKatalog, ornekKurallar } from "./ornek-katalog";

beforeAll(() => {
  // K7: hiçbir hesap ağa çıkmaz
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});

const hesapla = (g: HesapGirdisi, ek: Partial<HesapBaglami> = {}) => sureHesapla(g, { katalog: ornekKatalog(), kurallar: ornekKurallar(), bugun: BUGUN, ab: ornekArsiv(), ...ek });
const gercek = { katalog: gercekKatalog(), kurallar: gercekKurallar(), ab: null };

type Yanit = Awaited<ReturnType<typeof sureHesapla>>;
const uclar = ({ sonuc }: Yanit): [Gun | undefined, Gun | undefined] => [sonuc.en_erken?.tarih, sonuc.en_gec?.tarih];
const tek = (g: Gun): [Gun, Gun] => [g, g];
const belirsizlik = ({ sonuc }: Yanit): string => sonuc.belirsizlikler.join("\n");
const varsayim = ({ sonuc }: Yanit): string => sonuc.varsayimlar.join("\n");
/** Adli tatil ya da ara verme uzamasını anlatan adımın cümlesi. */
const donemAdimi = ({ sonuc }: Yanit) => sonuc.adimlar.find((a) => a.dayanak === "6100 m.104" || a.dayanak === "2577 m.8/3")?.aciklama;
const adimlar = ({ sonuc }: Yanit) => sonuc.adimlar.map((a) => [a.okuma, a.gun, a.dayanak]);
/** Maddeler arşivle aynıyken hep yazan not: neyle karşılaştırıldığı. */
const AYNI = "Dayanak maddeler, arşivin 20 Aralık 2026 günlü metniyle aynı; sonraki değişiklik görülmez.";

describe("tek tarih", () => {
  test("ornek_yanit", async () => {
    const y = await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-10-28", teblig: "elektronik" });
    expect(y.uyarilar).toEqual(["hukuki_gorus_degildir"]);
    expect(y.notlar).toEqual([AYNI]);
    expect(y.sonuc).toMatchObject({
      sure: "kvkk_cezasina_dava",
      ad: "KVKK cezasına dava",
      durum: "tek_tarih",
      en_erken: { tarih: "2027-01-04", gun_adi: "Pazartesi" },
      en_gec: { tarih: "2027-01-04", gun_adi: "Pazartesi" },
      neden: null,
      ne_yapmali: null,
      baslangic: { tarih: "2026-10-28", olay: "KVKK cezasına dava: başlangıç olayının günü." },
      belirsizlikler: [],
      nitelik: "niteliği maddede yazmıyor",
      surum: 3,
      dogrulama_tarihi: DOGRULAMA,
      inceleme_notu: "ajan incelemeli; hukukçu onaylı değil",
      metin_karsilastirma: { durum: "ayni", arsiv_metin_tarihi: "2026-12-20" },
      tatil_listesi: { yillar: [2027], alinma_tarihi: null }, // bakılan günler: 1–4 Ocak
    });
    expect(y.sonuc.adimlar[0]!.aciklama).toMatch(/28 Ekim 2026 gününe beş gün eklendi; tebliğ 2 Kasım 2026 günü sonunda/);
    expect(adimlar(y)).toEqual([
      ["tek", "2026-11-02", "7201 m.7/a"],
      ["tek", "2027-01-01", "2577 m.7/1"],
      ["tek", "2027-01-04", "2577 m.8/2"],
    ]);
    // sayımın açıklaması yanıta girmez; dayanaklar resmî bağlantısıyla gelir, iç alanı (tertip) taşımaz
    expect(JSON.stringify(y)).not.toContain("SAYIM AÇIKLAMASI");
    expect(y.sonuc.dayanaklar.find((x) => x.tr_uri === "tr://kanun/2577/m8/f2")).toMatchObject({ resmi_link: expect.stringContaining("MevzuatNo=2577&MevzuatTur=1&MevzuatTertip=5") });
    expect(y.sonuc.dayanaklar.every((x) => !("tertip" in x))).toBe(true);
    // fiziki tebliğde de sayım maddeleri ve tatil günleri yazar, elektronik tebliğin maddesi yazmaz
    const fiziki = await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-10-28", teblig: "fiziki" });
    const adresler = (z: Yanit) => z.sonuc.dayanaklar.map((x) => x.tr_uri);
    expect(adresler(fiziki)).toEqual(expect.arrayContaining(["tr://kanun/6698/m18/f3", "tr://kanun/2577/m8/f1", "tr://kanun/2429/m2", "tr://kanun/657/m99/f2"]));
    expect(adresler(fiziki)).not.toContain("tr://kanun/7201/m7-a/f4");
    expect(adresler(y)).toContain("tr://kanun/7201/m7-a/f4");
  });

  test("kesin sürenin niteliği maddesiyle yazar", async () => {
    const y = await hesapla({ sure: "hukuk_cevap_dilekcesi", baslangic: "2026-12-16", teblig: "fiziki" });
    expect(uclar(y)).toEqual(tek("2026-12-30"));
    expect(y.sonuc.nitelik).toBe("kesin süre (6100 m.94/1)");
  });
});

describe("tebliğ", () => {
  const AGUSTOS: HesapGirdisi = { sure: "hukuk_istinaf_temyiz", baslangic: "2026-08-14", tatilde_gorulur: "hayir" };

  test("elektronikte_bes_gun_uyarisi_hep_yazar", async () => {
    const CUMLE = "baslangic iletinin adrese ulaştığı gün sayıldı";
    for (const sure of ["kvkk_cezasina_dava", "odeme_emrine_itiraz", "kvkk_kurul_karari_uygulama"] as const) {
      const y = await hesapla({ sure, baslangic: "2026-10-28", teblig: "elektronik" });
      expect(varsayim(y), sure).toContain(CUMLE);
      expect(varsayim(y), sure).toMatch(/iki kez eklenir/);
      expect(varsayim(await hesapla({ sure, baslangic: "2026-10-28", teblig: "fiziki" })), sure).not.toContain(CUMLE);
    }
  });

  // ileti 14 Ağustos'ta ulaştıysa tebliğ 19 Ağustos'tur ve süre 2 Eylül'de biter; fiziki yazılınca adli tatil uzaması 7 Eylül verir
  test("fiziki_yanitinda_elektronik_uyarisi", async () => {
    const y = await hesapla({ ...AGUSTOS, teblig: "fiziki" });
    expect(uclar(y)).toEqual(tek("2026-09-07"));
    expect(varsayim(y)).toMatch(/teblig: elektronik yazın/);
    expect(varsayim(y)).toMatch(/geç bir gün/);
    expect(uclar(await hesapla({ ...AGUSTOS, teblig: "elektronik" }))).toEqual(tek("2026-09-02"));
    // icrada adli tatil uzaması yoktur; yaz uyarısı da yazmaz
    const icra = varsayim(await hesapla({ sure: "odeme_emrine_itiraz", baslangic: "2026-08-14", teblig: "fiziki" }));
    expect(icra).toMatch(/teblig: elektronik yazın/);
    expect(icra).not.toMatch(/geç bir gün/);
  });

  test("teblig_yazilmazsa_iki_okuma: tek tarih çıkmaz", async () => {
    const y = await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-10-28" });
    expect(uclar(y)).toEqual(["2026-12-28", "2027-01-04"]);
    expect(belirsizlik(y)).toMatch(/elektronik/);
    expect(varsayim(y)).not.toMatch(/sonuç aynı çıktı/);
    expect(uclar(await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-10-28", teblig: "bilinmiyor" }))).toEqual(uclar(y));
    // en erken gün elektronik okumadan da gelebilir: «erken olan fiziki» denmez
    const agustos = await hesapla(AGUSTOS);
    expect(uclar(agustos)).toEqual(["2026-09-02", "2026-09-07"]);
    expect(agustos.sonuc.adimlar.filter((a) => a.okuma === "en_erken").map((a) => a.gun)).toEqual(["2026-08-19", "2026-09-02"]);
  });

  test("bilinmeyen tebliğ sonucu değiştirmiyorsa varsayım olarak yazar", async () => {
    const y = await hesapla({ sure: "idari_dava", mahkeme: "idare", tatilde_gorulur: "hayir", baslangic: "2026-06-15" });
    expect(y.sonuc.durum).toBe("tek_tarih");
    expect(varsayim(y)).toMatch(/elektronik mi.*sonuç aynı çıktı/);
    expect(belirsizlik(y)).not.toMatch(/elektronik/);
  });

  test("tebliğe bağlı olmayan sürede beş gün hiç denenmez", async () => {
    const y = await hesapla({ sure: "kvkk_basvuru_yaniti", baslangic: "2026-12-02" });
    expect(uclar(y)).toEqual(["2026-12-31", "2027-01-04"]);
    expect(`${belirsizlik(y)}\n${varsayim(y)}`).not.toMatch(/elektronik/);
  });
});

describe("iki tarih", () => {
  test("iki_tarih_uyarisi_ve_adimlari", async () => {
    const y = await hesapla({ sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10" });
    expect(uclar(y)).toEqual(["2026-07-24", "2026-09-07"]);
    expect(y.sonuc.durum).toBe("iki_tarih");
    expect(y.uyarilar).toEqual(["hukuki_gorus_degildir", "iki_tarih"]);
    expect(new Set(y.sonuc.adimlar.map((a) => a.okuma))).toEqual(new Set(["en_erken", "en_gec"]));
    expect(y.sonuc.adimlar.at(-1)).toMatchObject({ okuma: "en_gec", gun: "2026-09-07", dayanak: "6100 m.104" });
    expect(belirsizlik(y)).toMatch(/adli tatil/);
    // iki taraf da ne yapacağını okur; en erken gün «doğru gün» diye anlatılmaz
    expect(belirsizlik(y)).toMatch(/süresi olan erken olana göre davransın; karşı tarafı bekleyen geç olan geçmeden sürenin bittiğini varsaymasın/);
    expect(belirsizlik(y)).toMatch(/süresi olan için güvenli gündür/);
  });

  test("belirsiz_olmayan_yazilmaz: yalnız sonucu değiştiren seçimler", async () => {
    // ham gün 31 Aralık perşembe: ilk gün sayılırsa 30 Aralık; tatil, yarım gün ve tebliğ rol oynamaz
    const y = await hesapla({ sure: "kvkk_kurula_belge", baslangic: "2026-12-16" });
    expect(uclar(y)).toEqual(["2026-12-30", "2026-12-31"]);
    expect(belirsizlik(y)).toMatch(/ilk günün sayılıp sayılmayacağını yazmıyor/);
    expect(belirsizlik(y)).not.toMatch(/tatil|yarım/);
    expect(y.sonuc.adimlar.map((a) => a.aciklama)).toEqual(["16 Aralık 2026 birinci gün sayılırsa 15. gün.", "16 Aralık 2026 gününden 15 gün sonrası."]);
  });

  test("kanun susuyorsa uzamayan okuma adımda anlatılır", async () => {
    const y = await hesapla({ sure: "kvkk_basvuru_yaniti", baslangic: "2027-08-20" });
    expect(uclar(y)).toEqual(["2027-09-18", "2027-09-20"]);
    expect(belirsizlik(y)).toMatch(/ilk günün sayılıp sayılmayacağını ve tatile rastlayan sürenin uzayıp uzamayacağını yazmıyor/);
    expect(y.sonuc.adimlar.find((a) => a.okuma === "en_erken")?.aciklama).toMatch(/hafta sonuna rastlıyor; süre uzamazsa burada biter/);
    expect(y.sonuc.adimlar.at(-1)).toMatchObject({ okuma: "en_gec", gun: "2027-09-20", dayanak: null });
  });

  test("ay ve iş günü: ilk günün sayılıp sayılmadığı adımda yazar", async () => {
    const ay = await hesapla({ sure: "ceza_indirimli_odeme", baslangic: "2026-11-16", teblig: "fiziki", kanun_no: "5326" });
    expect(ay.sonuc.adimlar.map((a) => [a.gun, a.aciklama])).toEqual([
      ["2026-12-15", "16 Kasım 2026 günü de süreye katılırsa 1 ay bu gün biter."],
      ["2026-12-16", "16 Kasım 2026 gününden 1 ay sonra karşılık gelen gün; o ayda yoksa ayın son günü."],
    ]);
    const isGunu = await hesapla({ sure: "kvkk_standart_sozlesme_bildirimi", baslangic: "2026-10-26" });
    expect(isGunu.sonuc.adimlar.map((a) => [a.gun, a.aciklama])).toEqual([
      ["2026-11-02", expect.stringMatching(/^Sayım 26 Ekim 2026 gününden başlatılırsa/)],
      ["2026-11-04", expect.stringMatching(/^26 Ekim 2026 gününden sonraki.* Aradaki yarım gün tatil sayıldı\.$/)],
    ]);
  });

  test("6502 sayılı Kanunun genel hükümlere göndermesi yazar, «kanun yazmıyor» denmez", async () => {
    for (const sure of ["cayma", "mal_teslimi"] as const) {
      const metin = belirsizlik(await hesapla({ sure, baslangic: "2026-12-07" }));
      expect(metin, sure).toMatch(/genel hükümlere gönderir \(6502 m\.83\/1\)/);
      expect(metin, sure).toMatch(/6098 m\.92/);
      expect(metin, sure).not.toMatch(/yazmıyor/);
    }
    // son gün iki okumada da iş günüyse (22 ve 23 Aralık) uzama anlatılmaz
    expect(belirsizlik(await hesapla({ sure: "cayma", baslangic: "2026-12-09" }))).not.toMatch(/6098 m\.93|uzamazsa/);
  });

  test("yarım gün en erken günse saat uyarısı", async () => {
    const y = await hesapla({ sure: "odeme_emrine_itiraz", baslangic: "2026-10-21", teblig: "fiziki" });
    expect(uclar(y)).toEqual(["2026-10-28", "2026-10-30"]);
    expect(belirsizlik(y)).toMatch(/28 Ekim 2026 yarım gün tatildir/);
    expect(belirsizlik(y)).toMatch(/13\.00'ten önce/);
    expect(y.sonuc.adimlar.at(-1)?.aciklama).toBe("28 Ekim 2026 Çarşamba, yarım gün tatil. Yarım gün tatil sayılırsa süre izleyen ilk iş gününe geçer.");
    // hafta sonundan arifeye kayan süre: yarım gün son günün kendisi değil, aradadır
    const arada = await hesapla({ sure: "odeme_emrine_itiraz", baslangic: "2027-02-28", teblig: "fiziki" });
    expect(uclar(arada)).toEqual(["2027-03-08", "2027-03-12"]);
    expect(arada.sonuc.adimlar.at(-1)?.aciklama).toMatch(/Süre izleyen ilk iş gününe geçer; aradaki yarım gün tatil sayıldı\./);
    // yarım gün iş günü sayımının içindeyse en erken gün tam gündür: saat uyarısı yok
    const sayimda = await hesapla({ sure: "kvkk_standart_sozlesme_bildirimi", baslangic: "2026-10-26" });
    expect(uclar(sayimda)).toEqual(["2026-11-02", "2026-11-04"]);
    expect(belirsizlik(sayimda)).toMatch(/28 Ekim 2026 yarım gün tatildir/);
    expect(belirsizlik(sayimda)).not.toMatch(/13\.00'ten önce/);
  });

  test("dönemden önceki tatil gününden kayan süre", async () => {
    const y = await hesapla({ sure: "hukuk_istinaf_temyiz", baslangic: "2025-07-05", teblig: "fiziki", tatilde_gorulur: "hayir" });
    expect(uclar(y)).toEqual(["2025-07-21", "2025-09-08"]);
    expect(belirsizlik(y)).toMatch(/adli tatile kayıyor/);
    expect(belirsizlik(y)).not.toMatch(/bilinmiyor/);
    expect(donemAdimi(y)).toMatch(/\. Tatil yüzünden kayan gün de bitiş sayılırsa süre, dönemin bitiminden itibaren bir hafta uzar\.$/);
    // uzama tartışmalıyken «hesaba katıldı» denirse davacı geç güne güvenir
    expect(varsayim(y)).not.toMatch(/hesaba katıldı/);
    // iş bilinmiyorsa iki belirsizlik de yazar
    const bilinmiyor = await hesapla({ sure: "hukuk_istinaf_temyiz", baslangic: "2025-07-05", teblig: "fiziki" });
    expect(uclar(bilinmiyor)).toEqual(uclar(y));
    expect(belirsizlik(bilinmiyor)).toMatch(/görülüp görülmediği bilinmiyor/);
    expect(belirsizlik(bilinmiyor)).toMatch(/adli tatile kayıyor/);
    expect(donemAdimi(bilinmiyor)).toMatch(/\. İş adli tatile tabiyse ve tatil yüzünden kayan gün de bitiş sayılırsa süre,/);
  });

  test("tartışmalı ara verme: hayir yazılsa da iki tarih", async () => {
    const y = await hesapla({ sure: "tuketici_cezasina_dava", baslangic: "2026-07-01", teblig: "fiziki", tatilde_gorulur: "hayir" });
    expect(uclar(y)).toEqual(["2026-07-31", "2026-09-07"]);
    expect(belirsizlik(y)).toMatch(/6502 m\.78\/2/);
    expect(belirsizlik(y)).toMatch(/2577 m\.8\/3/);
    expect(belirsizlik(y)).not.toMatch(/bilinmiyor/);
    expect(donemAdimi(y)).toMatch(/\. Uzama bu süreye de uygulanırsa süre, dönemin bitiminden itibaren yedi gün uzar\.$/);
    expect(varsayim(y)).not.toMatch(/hesaba katıldı/);
  });

  test("tartışmalı ara verme, mahkeme bilinmiyor: uzadığı da uzamadığı da kesin söylenmez", async () => {
    const y = await hesapla({ sure: "tuketici_cezasina_dava", baslangic: "2026-07-01", teblig: "fiziki" });
    expect(uclar(y)).toEqual(["2026-07-31", "2026-09-07"]);
    expect(belirsizlik(y)).toContain("Ara vermeyen mahkemede (2577 m.61/1) uzadığına güvenilmemelidir; ara verende de uzama bu sürede tartışmalıdır (2577 m.8/3).");
    expect(belirsizlik(y)).not.toMatch(/mahkemede süre uzar/);
    expect(donemAdimi(y)).toMatch(/\. Mahkeme çalışmaya ara veriyorsa ve uzama bu süreye de uygulanırsa süre,/);
    // uzamanın bu süreye uygulandığı açıksa söylenir
    expect(belirsizlik(await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-06-15", teblig: "fiziki" }))).toMatch(/Ara veren mahkemede süre uzar \(2577 m\.8\/3\)/);
  });
});

describe("adli tatil ve ara verme", () => {
  const dava = (baslangic: Gun, tatilde_gorulur?: HesapGirdisi["tatilde_gorulur"]): HesapGirdisi => ({ sure: "idari_dava", mahkeme: "idare", baslangic, teblig: "fiziki", ...(tatilde_gorulur && { tatilde_gorulur }) });

  test("sekiz_eylul_notu", async () => {
    const y = await hesapla({ sure: "idari_dava", mahkeme: "idare", tatilde_gorulur: "hayir", baslangic: "2026-06-15" });
    expect(uclar(y)).toEqual(tek("2026-09-07"));
    expect(y.sonuc.durum).toBe("tek_tarih");
    expect(belirsizlik(y)).toMatch(/2577 m\.8\/3.*8 Eylül 2026 Salı/);
  });

  test("öbür okuma hafta sonuna geliyorsa izleyen iş günü yazar; aynı güne çıkıyorsa not yok", async () => {
    // 7 Eylül 2018 cuma, 8 Eylül cumartesi
    const y2018 = await hesapla(dava("2018-06-10", "hayir"));
    expect(uclar(y2018)).toEqual(tek("2018-09-07"));
    expect(belirsizlik(y2018)).toMatch(/10 Eylül 2018 Pazartesi/);
    // 7 Eylül 2025 pazar: iki okuma da 8 Eylül pazartesi
    const y2025 = await hesapla(dava("2025-06-16", "hayir"));
    expect(uclar(y2025)).toEqual(tek("2025-09-08"));
    expect(y2025.sonuc.belirsizlikler).toEqual([]);
    // tebliğ bilinmiyor, iki okuma da 7 Eylül: fizikide uzamayla (31 Ağustos'tan), elektronikte uzamasız (5 Eylül cumartesiden)
    const esit = await hesapla({ sure: "idari_dava", mahkeme: "idare", baslangic: "2026-07-02", tatilde_gorulur: "hayir" });
    expect(uclar(esit)).toEqual(tek("2026-09-07"));
    expect(belirsizlik(esit)).toMatch(/8 Eylül 2026 Salı/);
  });

  test("uzama işlemediyse not yok; hukuk davasında hiç yok", async () => {
    expect((await hesapla(dava("2026-06-15", "evet"))).sonuc.belirsizlikler).toEqual([]);
    expect((await hesapla(dava("2026-01-05", "hayir"))).sonuc.belirsizlikler).toEqual([]);
    expect((await hesapla({ sure: "hukuk_cevap_dilekcesi", baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "hayir" })).sonuc.belirsizlikler).toEqual([]);
  });

  test("tatilde_gorulur yazılmazsa bilinmiyor sayılır", async () => {
    const y = await hesapla(dava("2026-06-15"));
    expect(uclar(y)).toEqual(["2026-08-14", "2026-09-07"]);
    expect(uclar(await hesapla(dava("2026-06-15", "bilinmiyor")))).toEqual(uclar(y));
    // iki tarihte de öbür okumanın günü yazar
    expect(belirsizlik(y)).toMatch(/8 Eylül 2026 Salı/);
  });

  test("evet: uzamanın kaldırıldığı ve öbür gün yazar", async () => {
    const idari = await hesapla({ sure: "idari_istinaf_temyiz", baslangic: "2026-07-01", teblig: "fiziki", tatilde_gorulur: "evet" });
    expect(uclar(idari)).toEqual(tek("2026-07-31"));
    expect(varsayim(idari)).toMatch(/tatilde_gorulur: evet/);
    expect(varsayim(idari)).toMatch(/7 Eylül 2026/);
    expect(varsayim(idari)).toMatch(/Kanun, ara vermeyen mahkemede sürenin uzamayacağını açıkça yazmıyor/);
    const hukuk = await hesapla({ sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "evet" });
    expect(varsayim(hukuk)).toMatch(/6100 m\.103.*7 Eylül 2026/);
    // dönemin dışında cümle yok
    expect(varsayim(await hesapla(dava("2026-01-05", "evet")))).not.toMatch(/tatilde_gorulur/);
  });

  test("hayir: uzamanın bu bilgiye bağlı olduğu yazar", async () => {
    expect(varsayim(await hesapla(dava("2026-06-15", "hayir")))).toMatch(/Çalışmaya ara verme uzaması hesaba katıldı.*tatilde_gorulur: hayir.*daha erken/);
    expect(varsayim(await hesapla({ sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "hayir" }))).toMatch(/Adli tatil uzaması hesaba katıldı.*6100 m\.104.*daha erken/);
    expect(varsayim(await hesapla(dava("2026-01-05", "hayir")))).not.toMatch(/tatilde_gorulur/);
  });

  // dönemin son günlerinde biten süre 7 Eylül'e uzar, bir gün sonra biten uzamaz: geç başlayan süre daha erken biter
  test("geç başlayan süre daha erken bitiyorsa erken günü yazmanın güvenli olmadığı yazar", async () => {
    const y = await hesapla(dava("2026-07-02", "hayir"));
    expect(uclar(y)).toEqual(tek("2026-09-07"));
    expect(uclar(await hesapla(dava("2026-07-03", "hayir")))).toEqual(tek("2026-09-01"));
    expect(varsayim(y)).toMatch(/3 Temmuz 2026 günü başladıysa daha erken, 1 Eylül 2026 Salı günü bitebilir.*2577 m\.8\/3/);
    // hukuk davasında kendi maddesiyle: 17 Ağustos 2026'dan iki hafta 31 Ağustos'tur
    expect(varsayim(await hesapla({ sure: "hukuk_cevap_dilekcesi", baslangic: "2026-08-17", teblig: "fiziki", tatilde_gorulur: "hayir" }))).toMatch(/18 Ağustos 2026 günü başladıysa daha erken, 1 Eylül 2026 Salı.*6100 m\.104/);
    // kapıya yapıştırma ile tebliğin yapılmış sayılması arasındaki on beş gün de payın içindedir (7201 m.20): 18 Haziran'dan on beş gün sonrası 3 Temmuz'dur
    expect(varsayim(await hesapla(dava("2026-06-18", "hayir")))).toMatch(/3 Temmuz 2026 günü başladıysa daha erken/);
    expect(varsayim(await hesapla(dava("2026-06-17", "hayir")))).not.toMatch(/başladıysa daha erken/);
    // erken gün uzamasız okumadansa ya da on beş gün içinde böyle bir başlangıç yoksa yazmaz
    for (const g of [dava("2026-07-02", "evet"), dava("2026-07-02"), dava("2026-06-15", "hayir"), dava("2026-01-05", "hayir")]) expect(varsayim(await hesapla(g)), g.baslangic).not.toMatch(/başladıysa daha erken/);
  });

  test("erken başlayan süre daha geç bitiyorsa karşı tarafı bekleyene yazar", async () => {
    const y = await hesapla(dava("2026-07-03", "hayir"));
    expect(varsayim(y)).toMatch(/2 Temmuz 2026 günü başladıysa daha geç, 7 Eylül 2026 Pazartesi günü bitebilir.*2577 m\.8\/3/);
    expect(varsayim(await hesapla(dava("2026-07-03")))).toMatch(/başladıysa daha geç/);
    for (const g of [dava("2026-07-03", "evet"), dava("2026-07-02", "hayir"), dava("2026-01-05", "hayir")]) expect(varsayim(await hesapla(g)), g.baslangic).not.toMatch(/başladıysa daha geç/);
  });
});

describe("sayının kaynağı", () => {
  test("sayi_uyum_kuralindan_gelir", async () => {
    const g: HesapGirdisi = { sure: "kvkk_kurula_belge", baslangic: "2026-12-16" };
    const kurallar = ornekKurallar();
    kurallar.kurallar.find((k) => k.kimlik === "kvkk.kurul_inceleme.bilgi_belge_gonderme")!.parametreler[0]!.deger = 20;
    expect(uclar(await hesapla(g))).toEqual(["2026-12-30", "2026-12-31"]);
    expect(uclar(await hesapla(g, { kurallar }))).toEqual(["2027-01-04", "2027-01-05"]);
  });

  test("kurula_sikayet_iki_sinir", async () => {
    const y = await hesapla({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-02", yanit_tarihi: "2026-12-10" });
    expect(uclar(y)).toEqual(["2026-12-31", "2027-01-04"]);
    const erken = y.sonuc.adimlar.filter((a) => a.okuma === "en_erken");
    expect(erken.map((a) => a.gun)).toEqual(["2027-01-08", "2026-12-31"]);
    expect(erken[0]!.aciklama).toMatch(/^10 Aralık 2026/);
    expect(erken[1]).toMatchObject({ aciklama: expect.stringMatching(/2 Kasım 2026.*60/), dayanak: "6698 m.14/1" });
  });

  test("kurula_sikayet_yanit_yok", async () => {
    const y = await hesapla({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "yok" });
    expect(uclar(y)).toEqual(["2027-01-08", "2027-01-11"]);
    expect(y.sonuc.adimlar[0]!.aciklama).toMatch(/^10 Kasım 2026 .*60\. gün/);
  });

  test("vergi_mahkemesi", async () => {
    const g: HesapGirdisi = { sure: "idari_dava", mahkeme: "vergi", baslangic: "2026-06-30", teblig: "fiziki" };
    expect(uclar(await hesapla(g))).toEqual(["2026-07-30", "2026-09-07"]);
    const y = await hesapla({ ...g, teblig: "elektronik" });
    expect(y.sonuc.dayanaklar.map((x) => x.tr_uri)).toEqual(expect.arrayContaining(["tr://kanun/7201/m7-a/f4", "tr://kanun/213/m107-a/f5"]));
    expect(y.sonuc.adimlar[0]!.dayanak).toBe("7201 m.7/a, 213 m.107/A");
    expect((await hesapla({ ...g, teblig: "bilinmiyor" })).sonuc.dayanaklar.map((x) => x.tr_uri)).toContain("tr://kanun/213/m107-a/f5");
    const idare = await hesapla({ ...g, mahkeme: "idare", teblig: "elektronik" });
    expect(idare.sonuc.dayanaklar.map((x) => x.tr_uri)).not.toContain("tr://kanun/213/m107-a/f5");
  });
});

describe("ceza yolu", () => {
  test("ceza_yolunu_kanundan_bulur", async () => {
    const sor = (kanun_no: string) => hesapla({ sure: "idari_para_cezasi", baslangic: "2026-12-17", teblig: "fiziki", kanun_no });
    for (const [kanun_no, sure] of [["6698", "kvkk_cezasina_dava"], ["6502", "tuketici_cezasina_dava"], ["5326", "kabahat_cezasina_basvuru"]] as const) {
      const y = await sor(kanun_no);
      expect(y.sonuc.sure, kanun_no).toBe(sure);
      expect(y.sonuc.durum, kanun_no).not.toBe("hesaplanamadi");
      expect(y.notlar.join("\n"), kanun_no).toContain(`sure: ${sure}`);
      expect(y.notlar.join("\n"), kanun_no).not.toMatch(/kullanılmadı/);
    }
  });

  test("genel yolda kanunun notu ve 5326 m.27/8 uyarısı görünür", async () => {
    const y = await hesapla({ sure: "idari_para_cezasi", baslangic: "2026-12-17", teblig: "fiziki", kanun_no: "2918" }, gercek);
    expect(y.sonuc.sure).toBe("kabahat_cezasina_basvuru");
    expect(y.sonuc.kapsamaz[0]).toMatch(/^2918 sayılı Kanun \(Karayolları Trafik Kanunu\).*Ödeme süresi/);
    expect(y.sonuc.kapsamaz.slice(1).join("\n")).toMatch(/Aynı işlemde aynı kişi için idari yargının görevine giren bir karar.*5326 m\.27\/8/);
    // notu olmayan kanunda ek satır yok; ödeme sorusunda da not görünür
    expect((await hesapla({ sure: "kabahat_cezasina_basvuru", baslangic: "2026-12-17", teblig: "fiziki", kanun_no: "5326" })).sonuc.kapsamaz).toHaveLength(1);
    expect((await hesapla({ sure: "ceza_indirimli_odeme", baslangic: "2026-12-17", teblig: "fiziki", kanun_no: "6698" })).sonuc.kapsamaz[0]).toMatch(/^6698 sayılı Kanun/);
  });
});

describe("notlar", () => {
  test("cayma_yonu", async () => {
    expect((await hesapla({ sure: "cayma", baslangic: "2026-10-15" })).sonuc.kullanim).toMatch(/gönderilen/);
    expect((await hesapla({ sure: "cayma", baslangic: "2026-10-15" }, gercek)).sonuc.kullanim).toMatch(/gönder/);
  });

  test("kullanilmayan_kosul_not_duser", async () => {
    const y = await hesapla({ sure: "kvkk_basvuru_yaniti", baslangic: "2026-12-02", mahkeme: "idare", teblig: "elektronik", tatilde_gorulur: "hayir", yanit_tarihi: "yok", kanun_no: "6698" });
    expect(uclar(y)).toEqual(["2026-12-31", "2027-01-04"]);
    for (const alan of ["mahkeme", "teblig", "tatilde_gorulur", "yanit_tarihi", "kanun_no"]) expect(y.notlar.filter((n) => n.startsWith(`${alan} bu sürede kullanılmadı`)), alan).toHaveLength(1);
    expect(y.notlar).toContain("teblig bu sürede kullanılmadı. Sayım verdiğiniz günden yapıldı; elektronik tebliğin beş günü eklenmedi.");
    // yanıt günü yalnız Kurula şikâyette başvurudan sonra olmalıdır; başka sürede sıraya bakılmaz
    expect((await hesapla({ sure: "cayma", baslangic: "2026-12-02", yanit_tarihi: "2026-11-01" })).sonuc.neden).toBeNull();
    // «bilinmiyor» bir koşul vermek değildir
    expect((await hesapla({ sure: "cayma", baslangic: "2026-12-02", teblig: "bilinmiyor", tatilde_gorulur: "bilinmiyor" })).notlar).toEqual([AYNI]);
  });

  test("arsiv_yoksa_hesap_var_uyari_var", async () => {
    const y = await hesapla({ sure: "odeme_emrine_itiraz", baslangic: "2026-12-23", teblig: "fiziki" }, { ab: null });
    expect(uclar(y)).toEqual(tek("2026-12-30"));
    expect(y.uyarilar).toEqual(["hukuki_gorus_degildir", "metin_karsilastirilamadi"]);
    expect(y.sonuc.metin_karsilastirma).toEqual({ durum: "karsilastirilamadi", arsiv_metin_tarihi: null });
    expect(y.notlar.join("\n")).toMatch(/bugün karşılaştırılamadı.*15 Aralık 2026 gününden sonraki bir değişikliği görmemiş olabilir/);
    // 1960 öncesi seri `tr_uri` ile değil numarasıyla okunur
    expect(y.notlar.join("\n")).toContain('{"mevzuat_no":"2004","madde":"62"}');
  });
});

describe("dayanak metninin günü", () => {
  const ODEME: HesapGirdisi = { sure: "odeme_emrine_itiraz", baslangic: "2026-12-23", teblig: "fiziki" };
  /** Örnek kataloğun bütün maddeleri verilen günde kaynaktan, doğrulanmış metinleriyle okunmuş; işaret yok. */
  const nobet = (son_okuma: string, degisenler: object = {}) => ({
    surum: 1,
    kanunlar: Object.fromEntries([...dayanilanKanunlar(ornekKurallar(), ornekKatalog())].map(([no, m]) => [no, { mevzuat_id: "1", kunye_gunu: son_okuma, son_okuma, bicim: null, maddeler: Object.fromEntries(m.map((x) => [x.madde, { iz: "0", notlar: [], dipnot: 0, metin: null, dogrulanan: { [x.alintilar[0]!.metin_sha256!.slice(0, 16)]: "0" } }])) }])),
    degisenler,
  });

  test("kaynaga_bakilan_gun_da_yazar", async () => {
    const y = await hesapla(ODEME, { ab: ornekArsiv(undefined, { satirlar: { "nobet:uyum": nobet("2026-12-22") } }) });
    expect(y.notlar).toEqual(["Dayanak maddeler, arşivin 20 Aralık 2026 günlü metniyle aynı; kaynakta en son 22 Aralık 2026 günü bakıldı, sonraki değişiklik görülmez."]);
    expect(y.uyarilar).toEqual(["hukuki_gorus_degildir"]);
  });

  test("on_dort_gunden_eski_metin_uyarir_ve_maddeyi_okutur", async () => {
    // 20 Aralık + 14 = 3 Ocak
    const [on_dort, on_bes] = await Promise.all(["2027-01-03", "2027-01-04"].map((bugun) => hesapla(ODEME, { bugun })));
    expect(on_dort).toMatchObject({ uyarilar: ["hukuki_gorus_degildir"], notlar: [AYNI] });
    expect(on_bes!.uyarilar).toEqual(["hukuki_gorus_degildir", "metin_eski_olabilir"]);
    expect(on_bes!.notlar).toEqual([`${AYNI} Süreyi yazan maddeyi okuyun: mevzuat_getir {"mevzuat_no":"2004","madde":"62"}`]);
    expect(uclar(on_bes!)).toEqual(uclar(on_dort!)); // tarih değişmez
  });

  test("gunu_bilinmeyen_metin_eski_sayilir", async () => {
    const y = await hesapla(ODEME, { ab: ornekArsiv(undefined, { alinma: "bozuk" }) });
    expect(y.sonuc.metin_karsilastirma).toEqual({ durum: "ayni", arsiv_metin_tarihi: null });
    expect(y.uyarilar).toEqual(["hukuki_gorus_degildir", "metin_eski_olabilir"]);
    expect(y.notlar).toEqual([expect.stringMatching(/^Dayanak maddeler arşivdeki metinle aynı, ama o metnin günü bilinmiyor; sonraki değişiklik görülmez\. Süreyi yazan maddeyi okuyun: mevzuat_getir \{/)]);
  });

  describe("eskiliğin ölçütü, madde başına arşivin günü ile kaynağa son bakılan günün yenisidir", () => {
    /** 2577, 6698 ve 7201 sayılı kanunların maddelerine dayanır. */
    const DAVA: HesapGirdisi = { sure: "kvkk_cezasina_dava", baslangic: "2026-10-28" };
    const ARSIV = "2026-12-15T09:00:00+03:00";
    const sor = (satir: object | string | null, alinma: string | ((tr_uri: string) => string) = ARSIV) => hesapla(DAVA, { bugun: "2027-01-20", ab: ornekArsiv(undefined, { alinma, satirlar: satir === null ? {} : { "nobet:uyum": satir } }) });
    const eskiMi = (y: Yanit): boolean => y.uyarilar.includes("metin_eski_olabilir");
    const ayniNotu = (y: Yanit) => y.notlar.find((n) => n.startsWith("Dayanak maddeler"));
    /** Kaynağa dün bakılmış, ama 7201 sayılı Kanunun kaydı `boz`uk. */
    const tebligatsiz = (boz: (kanunlar: Record<string, any>) => void) => {
      const satir = nobet("2027-01-19");
      boz(satir.kanunlar);
      return satir;
    };

    test("kaynaga_dun_bakildiysa_eski_arsiv_metni_uyarmaz", async () => {
      const y = await sor(nobet("2027-01-19"));
      expect(eskiMi(y)).toBe(false);
      expect(ayniNotu(y)).toBe("Dayanak maddeler, arşivin 15 Aralık 2026 günlü metniyle aynı; kaynakta en son 19 Ocak 2027 günü bakıldı, sonraki değişiklik görülmez.");
      expect(y.sonuc.metin_karsilastirma).toEqual({ durum: "ayni", arsiv_metin_tarihi: "2026-12-15" });
      expect(eskiMi(await sor(null))).toBe(true); // nöbet satırı yoksa arşivin günü kalır
    });

    test("kaynaga_on_bes_gun_once_bakildiysa_uyarir", async () => {
      const [on_dort, on_bes] = await Promise.all(["2027-01-06", "2027-01-05"].map((gun) => sor(nobet(gun))));
      expect([eskiMi(on_dort!), eskiMi(on_bes!)]).toEqual([false, true]);
      // not iki günü de yazar; hepsi eskiyse süreyi yazan madde okutulur
      expect(ayniNotu(on_bes!)).toMatch(/^Dayanak maddeler, arşivin 15 Aralık 2026 günlü metniyle aynı; kaynakta en son 5 Ocak 2027 günü bakıldı, sonraki değişiklik görülmez\. Süreyi yazan maddeyi okuyun: mevzuat_getir \{"tr_uri":"tr:\/\/kanun\/2577\/m7"\}$/);
      expect(uclar(on_bes!)).toEqual(uclar(on_dort!));
    });

    test("bir_dayanaga_hic_bakilmadiysa_uyarir_ve_o_maddeyi_okutur", async () => {
      const bozuklar: ((k: Record<string, any>) => void)[] = [
        (k) => void delete k["7201"],
        (k) => void (k["7201"].maddeler = {}), // kanun okunmuş, madde listeye sonra girmiş
        (k) => void Object.assign(k["7201"], { son_okuma: null, kunye_gunu: "2027-01-20" }), // denenmiş, okunamamış
      ];
      for (const boz of bozuklar) {
        const y = await sor(tebligatsiz(boz));
        expect(eskiMi(y), String(boz)).toBe(true);
        expect(ayniNotu(y), String(boz)).toBe('Dayanak maddeler, arşivin 15 Aralık 2026 günlü metniyle aynı; sonraki değişiklik görülmez. Maddeyi okuyun: mevzuat_getir {"mevzuat_no":"7201","madde":"7/A"}');
      }
    });

    test("okuma_denemesi_bakilmis_sayilmaz", async () => {
      // künye bugün yenilenmiş, metin on beş gündür okunamamış
      const y = await sor(tebligatsiz((k) => void Object.assign(k["7201"], { son_okuma: "2027-01-05", kunye_gunu: "2027-01-20" })));
      expect(eskiMi(y)).toBe(true);
      expect(ayniNotu(y)).toContain('kaynakta en son 5 Ocak 2027 günü bakıldı, sonraki değişiklik görülmez. Maddeyi okuyun: mevzuat_getir {"mevzuat_no":"7201","madde":"7/A"}');
    });

    test("her_maddenin_yeni_gunu_kendisininkidir", async () => {
      const yenilenen = (no: string) => (tr_uri: string) => (tr_uri.endsWith(`/${no}`) ? "2027-01-18T09:00:00+03:00" : ARSIV);
      const okunmamis = tebligatsiz((k) => void delete k["7201"]);
      // 7201'in arşiv metni yeni, öbürlerine kaynakta dün bakılmış: hiçbiri eski değil
      expect(eskiMi(await sor(okunmamis, yenilenen("7201")))).toBe(false);
      // başka kanunun yeni metni 7201'i yenilemez
      expect(eskiMi(await sor(okunmamis, yenilenen("2577")))).toBe(true);
    });

    test("arsiv_gunu_bilinmiyorsa_kaynaga_bakilan_gun_yeter", async () => {
      const y = await sor(nobet("2027-01-19"), "bozuk");
      expect(eskiMi(y)).toBe(false);
      expect(ayniNotu(y)).toBe("Dayanak maddeler arşivdeki metinle aynı, ama o metnin günü bilinmiyor; kaynakta en son 19 Ocak 2027 günü bakıldı, sonraki değişiklik görülmez.");
      expect(eskiMi(await sor(null, "bozuk"))).toBe(true);
    });

    test("okunamayan_nobet_satiri_gun_vermez", async () => {
      for (const satir of ["{", { ...nobet("2027-01-19"), kanunlar: "bozuk" }]) expect(eskiMi(await sor(satir)), JSON.stringify(satir)).toBe(true);
    });

    test("gelecekteki_gun_eski_sayilir", async () => {
      // saat ya da veri bozulmuş: ileri tarihli okuma da arşiv günü de tazelik göstermez, nota yazılmaz
      const y = await sor(nobet("2027-06-01"));
      expect(eskiMi(y)).toBe(true);
      expect(ayniNotu(y)).toMatch(/^Dayanak maddeler, arşivin 15 Aralık 2026 günlü metniyle aynı; sonraki değişiklik görülmez\. Süreyi yazan maddeyi okuyun: /);
      expect(eskiMi(await sor(nobet("2027-01-20")))).toBe(false); // bugün gelecek değildir
      expect(eskiMi(await sor(null, "2027-06-01T09:00:00+03:00"))).toBe(true);
    });
  });

  test("nobet_satiri_okunamazsa_uyarir_ve_bakilamadigini_yazar", async () => {
    // inceleme I-2: satırda 2004 m.62 işaretli olabilir; arşiv metni yeni olsa da bu bilinmeden tarih uyarısız dönmemeli
    const NOT = 'Dayanak maddeler, arşivin 20 Aralık 2026 günlü metniyle aynı; kaynakta değişiklik görülüp görülmediğine bakılamadı. Süreyi yazan maddeyi okuyun: mevzuat_getir {"mevzuat_no":"2004","madde":"62"}';
    const saglam = ornekArsiv();
    const izlemesiz = (all: () => Promise<unknown>): ArsivBaglami => {
      const db = saglam.env.ARSIV_SICAK as D1Database;
      return { ...saglam, env: { ARSIV_SICAK: { ...db, prepare: (sql: string) => (/FROM is_durumu\b/u.test(sql) ? { bind: () => ({ all }) } : db.prepare(sql)) } } } as unknown as ArsivBaglami;
    };
    const isaretiOkunamayan = { ...nobet("2026-12-22"), degisenler: { "sure:odeme_emrine_itiraz": "başka biçim" } };
    for (const [ad, ab] of [
      ["D1 hatası", izlemesiz(() => Promise.reject(new Error("D1 yok")))],
      ["bozuk satır", ornekArsiv(undefined, { satirlar: { "nobet:uyum": "{" } })],
      ["okunamayan işaret", ornekArsiv(undefined, { satirlar: { "nobet:uyum": isaretiOkunamayan } })],
    ] as const) {
      const y = await hesapla(ODEME, { ab });
      expect(y.sonuc.durum, ad).toBe("tek_tarih");
      expect(y.uyarilar, ad).toEqual(["hukuki_gorus_degildir", "metin_eski_olabilir"]);
      expect(y.notlar, ad).toEqual([NOT]);
    }
    vi.useFakeTimers();
    try {
      const suren = hesapla(ODEME, { ab: izlemesiz(() => new Promise(() => undefined)) });
      await vi.advanceTimersByTimeAsync(2_500);
      expect(await suren).toMatchObject({ uyarilar: ["hukuki_gorus_degildir", "metin_eski_olabilir"], notlar: [NOT] });
    } finally {
      vi.useRealTimers();
    }
    // nöbetin hiç koşmadığı kurulum sessizdir
    expect(await hesapla(ODEME, { ab: saglam })).toMatchObject({ uyarilar: ["hukuki_gorus_degildir"], notlar: [AYNI] });
  });

  test("bekleyen_kalem_gunuyle_ve_cagrisiyla_yazar", async () => {
    const kalem = (gun: string, no: string) => ({ id: "rg:1", gun, grup: "kanun", hedefler: [{ t: "no", no }], tekrar: [] });
    const notu = async (...liste: object[]) => (await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-10-28", teblig: "fiziki" }, { ab: ornekArsiv(undefined, { satirlar: { "takip:bekleyen": { liste } } }) })).notlar;
    expect(await notu(kalem("2026-12-22", "2577"))).toEqual([AYNI, 'Resmî Gazete\'de yayımlanan, arşive daha işlenmemiş bir düzenleme dayanak kanunu anıyor: 2577 (22 Aralık 2026). Maddeyi değiştirip değiştirmediği bilinmiyor; o günün sayısına bakın: resmi_gazete_ara {"tarih":"2026-12-22"}']);
    const iki = await notu(kalem("2026-12-22", "2577"), kalem("2026-12-23", "6698"), kalem("2026-12-23", "657"));
    expect(iki[1]).toContain('6698 (23 Aralık 2026), 2577 (22 Aralık 2026), 657 (23 Aralık 2026).');
    expect(iki[1]!.match(/resmi_gazete_ara \{"tarih":"[^"]+"\}/g)).toEqual(['resmi_gazete_ara {"tarih":"2026-12-23"}', 'resmi_gazete_ara {"tarih":"2026-12-22"}']);
    expect(await notu(kalem("2026-12-22", "5237"))).toEqual([AYNI]);
  });

  test("tek_ek_d1_okumasi", async () => {
    const deyimler: string[] = [];
    await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-10-28" }, { ab: ornekArsiv(undefined, { satirlar: { "nobet:uyum": nobet("2026-12-22") }, deyimler }) });
    expect(deyimler.map((d) => /FROM (\w+)/u.exec(d)![1]).sort()).toEqual(["belge", "is_durumu", "parca"]);
  });

  test("sayimi_etkilemeyen_hesaplanamadi_yanitinda_arsiv_okunmaz", async () => {
    const deyimler: string[] = [];
    expect((await hesapla({ sure: "listede_yok", baslangic: "2026-12-01" }, { ab: ornekArsiv(undefined, { deyimler }) })).notlar).toEqual([]);
    expect(deyimler).toEqual([]);
  });

  test("nobetin_gordugu_degisiklikte_tarih_verilmez", async () => {
    const isaret = (kimlik: string, ad: string) => ({ [kimlik]: { maddeler: { [ad]: { neden: "metin_degisti" } }, ilk_gorulme: "2026-12-22" } });
    const sor = (g: HesapGirdisi, degisenler: object, degistir?: Parameters<typeof ornekArsiv>[0]) => hesapla(g, { ab: ornekArsiv(degistir, { satirlar: { "nobet:uyum": nobet("2026-12-22", degisenler) } }) });
    const kendi = await sor(ODEME, isaret("sure:odeme_emrine_itiraz", "2004 m.62"));
    expect(kendi).toMatchObject({ uyarilar: ["hukuki_gorus_degildir", "hesaplanamadi"], sonuc: { neden: "madde_degismis", en_erken: null, en_gec: null, metin_karsilastirma: { durum: "degismis", arsiv_metin_tarihi: "2026-12-20" } } });
    expect(kendi.sonuc.ne_yapmali).toMatch(/^Kaynaktaki metin, kuralın yazıldığı metinden farklı görünüyor: 2004 m\.62 \(22 Aralık 2026 okumasında; kuralın metniyle en son ne zaman görüldüğü bilinmiyor\)\. .*mevzuat_getir \{"mevzuat_no":"2004","madde":"62"\}/);
    expect(kendi.sonuc.ne_yapmali).not.toContain("Arşivdeki metin");
    // sayının geldiği uyum kuralının işareti de durdurur
    expect((await sor({ sure: "cayma", baslangic: "2026-12-02" }, isaret("e_ticaret.mesafeli_sozlesme.cayma_hakki", "6502 m.48"))).sonuc.neden).toBe("madde_degismis");
    // bu hesabın dayanmadığı madde durdurmaz
    expect((await sor(ODEME, isaret("sure:hukuk_cevap_dilekcesi", "6100 m.127"))).sonuc.neden).toBeNull();
    // ikisi de değişmiş görüyorsa madde bir kez, arşivinkiler ve kaynağınkiler ayrı yazar
    const iki = await sor(ODEME, { ...isaret("sure:odeme_emrine_itiraz", "2004 m.62"), ...isaret("sure:sayim", "2004 m.19") }, (m) => (m.tr_uri.endsWith("/2004") && m.madde === "62" ? `${m.metin} Ek cümle.` : m.metin));
    expect(iki.sonuc.ne_yapmali).toMatch(/^Arşivdeki metin, kuralın yazıldığı metinden farklı: 2004 m\.62\. Kaynaktaki metin, kuralın yazıldığı metinden farklı görünüyor: 2004 m\.19 \(22 Aralık 2026 okumasında; [^)]*\)\. Madde değişmiş, /);
  });
});

describe("süreyi yazan madde kaynakta farklı okunduysa tarih verilmez", () => {
  const ISTINAF: HesapGirdisi = { sure: "hukuk_istinaf_temyiz", baslangic: "2026-12-21", teblig: "fiziki", tatilde_gorulur: "hayir" };
  /** İki haftanın ve bir haftanın son günü: hiçbiri yanıtın hiçbir yerinde yazmaz. */
  const TARIHLER = /2027-01-04|4 Ocak 2027|2026-12-28|28 Aralık 2026/u;
  const m345 = (sure: string, ek = ""): string => `MADDE 345 – İstinaf yoluna başvuru süresi ${sure}dır.${ek}`;
  const SAGLAM = m345("iki hafta[52]");

  /** Kural `once` metnine göre yazılmış. Nöbet maddeyi 15 Aralık'ta o metinle, 22 ve 23 Aralık'ta `sonra` metniyle okumuş; arşivde `once` duruyor. */
  async function duzen(once: string, sonra: string, satirlar: Record<string, unknown> = {}): Promise<Partial<HesapBaglami>> {
    const katalog = ornekKatalog();
    for (const d of dayanakBul(katalog, "6100/m345")) d.metin_sha256 = await maddeIzi(once);
    const kanunlar = dayanilanKanunlar(ornekKurallar(), katalog);
    const maddeler = kanunlar.get("6100")!;
    const metni = (m: (typeof maddeler)[number]): string => m.alintilar.map((a) => a.alinti).reduce((t, a) => (t.includes(a) ? t : `${t}\n${a}`), "");
    const tam = (madde345: string): string => ["UYDURMA 6100", ...maddeler.map((m) => (m.madde === "345" ? madde345 : `MADDE ${m.madde} – (1) ${metni(m)}`)), "MADDE 999 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n");
    const ilk = (await kanunuKarsilastir(tam(once), maddeler, {}))!;
    const ikinci = (await kanunuKarsilastir(tam(sonra), maddeler, ilk.yeni, "2026-12-15"))!;
    const son = (await kanunuKarsilastir(tam(sonra), maddeler, ikinci.yeni, "2026-12-22"))!;
    const bulgular = son.bulgular.filter((b) => b.madde === "345");
    expect(bulgular.map((b) => b.kimlik)).toEqual(["sure:hukuk_istinaf_temyiz"]);
    const gorulmus = (m: typeof maddeler) => Object.fromEntries(m.map((x) => [x.madde, { iz: "0", notlar: [], dipnot: 0, metin: null, dogrulanan: { [x.alintilar[0]!.metin_sha256!.slice(0, 16)]: "0" } }]));
    const nobet = {
      surum: 1,
      kanunlar: Object.fromEntries([...kanunlar].map(([no, m]) => [no, { mevzuat_id: "1", kunye_gunu: "2026-12-22", son_okuma: "2026-12-23", bicim: null, maddeler: { ...gorulmus(m), ...(no === "6100" ? { "345": son.yeni["345"] } : {}) } }])),
      degisenler: Object.fromEntries(bulgular.map((b) => [b.kimlik, { maddeler: { "6100 m.345": { neden: b.neden, metin: b.metin } }, ilk_gorulme: "2026-12-22" }])),
    };
    return { katalog, ab: ornekArsiv((m) => (m.tr_uri === "tr://kanun/6100" && m.madde === "345" ? once : m.metin), { satirlar: { "nobet:uyum": nobet, "takip:bekleyen": { liste: [] }, ...satirlar } }) };
  }

  const tarihYok = (y: Yanit): void => {
    expect(y.sonuc).toMatchObject({ durum: "hesaplanamadi", neden: "madde_degismis", en_erken: null, en_gec: null, kullanim: null, adimlar: [], belirsizlikler: [], dayanaklar: [], metin_karsilastirma: { durum: "degismis", arsiv_metin_tarihi: "2026-12-20" } });
    expect(JSON.stringify(y)).not.toMatch(TARIHLER);
    // iki haftadır bakılmamış sağlam metnin uyarısından (`metin_eski_olabilir`, tarihle) ayrıdır; «metniyle aynı» sözü de yazmaz
    expect(y.uyarilar).toEqual(["hukuki_gorus_degildir", "hesaplanamadi"]);
    expect(y.notlar).toEqual([]);
  };

  test("saglam_okumada_tarih_verilir", async () => {
    const katalog = ornekKatalog();
    for (const d of dayanakBul(katalog, "6100/m345")) d.metin_sha256 = await maddeIzi(SAGLAM);
    const y = await hesapla(ISTINAF, { katalog, ab: ornekArsiv((m) => (m.tr_uri === "tr://kanun/6100" && m.madde === "345" ? SAGLAM : m.metin)) });
    expect(uclar(y)).toEqual(tek("2027-01-04"));
    expect(JSON.stringify(y)).toMatch(TARIHLER);
  });

  // İnceleme I1: süre kanunla iki haftadan bir haftaya inmiş. Fark ardında ne bırakırsa bıraksın tarih yoktur
  const HUKUM = " (Ek cümle:2/3/2024-7499/20 md.) Bu süre tebliğle başlar.";
  test.each<[string, string, string]>([
    ["yeni kanunun notu eklenmiş", m345("iki hafta"), m345("(Değişik ibare:18/12/2026-7600/3 md.) bir hafta")],
    ["yeni dipnot eklenmiş", SAGLAM, m345("bir hafta[52][60]")],
    ["dipnotun numarası aynı, açıklaması genişletilmiş", SAGLAM, m345("bir hafta[52]")],
    ["dipnotun yerine başkası konmuş", SAGLAM, m345("bir hafta[60]")],
    ["maddede notu duran kanunun ikinci hükmü", m345("iki hafta", HUKUM), m345("bir hafta", HUKUM)],
  ])("gercek_degisiklikte: %s", async (_ad, once, sonra) => tarihYok(await hesapla(ISTINAF, await duzen(once, sonra))));

  // İnceleme I2: gece takibi değişikliği bilmiyor ya da söyleyemiyor
  test.each<[string, Record<string, unknown>]>([
    ["metni okunmamış adsız torba bekliyor", { "takip:bekleyen": { liste: [{ id: "rg:20261222-1", gun: "2026-12-22", grup: "kanun", hedefler: [{ t: "metin", kalem: { baslik: "7600 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", rg_tarih: "2026-12-22", rg_sayi: "33000" } }], tekrar: [] }] } }],
    ["kanun okunmayanlar ve işlenmeyenler listesinde", { "takip:hatalar": { disarida: [{ no: "6100", gun: "2026-12-22", id: "x" }], islenmeyen: [{ no: "6100", gun: "2026-12-22" }] } }],
    ["takip üç hafta geride", { "takip:son_gun": { gun: "2026-12-01" } }],
    ["bekleyenler satırı bozuk", { "takip:bekleyen": "bozuk" }],
  ])("takip_bilmiyorken: %s", async (_ad, satirlar) => tarihYok(await hesapla(ISTINAF, await duzen(SAGLAM, m345("bir hafta[52]"), satirlar))));

  test("nedeni_gunleriyle_yazar", async () => {
    const { sonuc } = await hesapla(ISTINAF, await duzen(SAGLAM, m345("bir hafta[52]")));
    expect(sonuc.ne_yapmali).toMatch(
      /^Kaynaktaki metin, kuralın yazıldığı metinden farklı görünüyor: 6100 m\.345 \(23 Aralık 2026 okumasında; kuralın metniyle en son 15 Aralık 2026 günü görüldü\)\. Madde değişmiş, kaynak metni bozuk vermiş ya da yalnız biçimi değişmiş olabilir; bu yüzden tarih verilmedi\. Maddeyi okuyun: mevzuat_getir \{"tr_uri":"tr:\/\/kanun\/6100\/m345"\}\. /u,
    );
  });
});

test("doğrulama günü bütün dayanakların en eskisidir, bayram listesinin kaynağı yazar", async () => {
  const katalog = ornekKatalog();
  dayanakBul(katalog, "2429/m1").forEach((d) => (d.dogrulama_tarihi = "2026-12-01"));
  expect((await hesapla({ sure: "kvkk_cezasina_dava", baslangic: "2026-12-02" }, { katalog })).sonuc.dogrulama_tarihi).toBe("2026-12-01");
  const { kaynak, alinma_tarihi } = gercek.katalog.takvim;
  expect(kaynak).not.toBeNull();
  expect((await hesapla({ sure: "cayma", baslangic: "2026-12-02" }, gercek)).sonuc.tatil_listesi).toEqual({ yillar: [2026], kaynak, alinma_tarihi });
});

describe("bozuk girdi iç hataya dönüşmez", () => {
  test.each<[string, HesapGirdisi]>([
    ["baslangic", { sure: "cayma", baslangic: "2026-02-30" }],
    ["baslangic", { sure: "cayma", baslangic: "28.10.2026" }],
    ["baslangic", { sure: "cayma", baslangic: "9999-12-31" }],
    ["baslangic", { sure: "cayma", baslangic: "2101-01-01" }],
    ["baslangic", { sure: "cayma", baslangic: "0226-12-01" }],
    ["baslangic", { sure: "cayma", baslangic: "0026-12-01" }],
    ["baslangic", { sure: "cayma", baslangic: "1899-12-31" }],
    ["yanit_tarihi", { sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "0226-12-01" }],
    ["yanit_tarihi", { sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "2026-11-31" }],
    ["yanit_tarihi", { sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "2026-11-09" }],
    ["kanun_no", { sure: "idari_para_cezasi", baslangic: "2026-11-10", kanun_no: "5326 sayılı" }],
    // `mevzuat_getir`in de okuyamayacağı numaralar
    ["kanun_no", { sure: "idari_para_cezasi", baslangic: "2026-11-10", kanun_no: "0" }],
    ["kanun_no", { sure: "kabahat_cezasina_basvuru", baslangic: "2026-11-10", kanun_no: "1234567890" }],
    // baştaki sıfırı `mevzuat_getir` atar, bu araç reddeder (§6.1)
    ["kanun_no", { sure: "kvkk_cezasina_dava", baslangic: "2026-11-10", kanun_no: "06698" }],
  ])("%s: %j", async (alan, g) => {
    const hata = await hesapla(g).catch((h: unknown) => h);
    expect(hata).toBeInstanceOf(GirdiHatasi);
    expect((hata as GirdiHatasi).sorunlar).toEqual([expect.stringMatching(new RegExp(`^${alan}: `))]);
  });

  test("iletiler ne yazılacağını söyler; 1900'den sonrası girdi hatası değildir", async () => {
    const YOK = "; yanıt gelmediyse yok yazın";
    for (const [gun, ileti] of [["2026-02-30", "takvimde olan bir gün olmalı (YYYY-AA-GG)"], ["0226-12-01", "yıl 1900 ile 2100 arasında olmalı; yanlış yazılmış olabilir"], ["2101-01-01", "yıl 1900 ile 2100 arasında olmalı; yanlış yazılmış olabilir"]] as const) {
      expect(girdiSorunlari({ sure: "cayma", baslangic: gun })).toEqual([`baslangic: ${ileti}`]);
      expect(girdiSorunlari({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: gun })).toEqual([`yanit_tarihi: ${ileti}${YOK}`]);
    }
    expect((await hesapla({ sure: "cayma", baslangic: "1900-01-01" })).sonuc.neden).toBe("kural_o_tarihte_yoktu");
    expect((await hesapla({ sure: "cayma", baslangic: "2100-12-31" })).sonuc.neden).toBe("tatil_listesi_yok");
  });
});

// --- sınav -------------------------------------------------------------------------------------------------------------

/** Yalnız girdileri: beklenen günleri `ornekler.test.ts` derlenmiş katalogla sınar. */
const ORNEKLER = JSON.parse(dosya("ornekler.json")) as { no: number; girdi: HesapGirdisi }[];

test("her adımın günü ve maddesi yanıtın kendisinde doğrulanır", async () => {
  for (const { no, girdi } of ORNEKLER) {
    const { sonuc } = await hesapla(girdi, gercek);
    // okumanın son adımı sonucun günüdür
    const sonGun = (okuma: string) => sonuc.adimlar.findLast((a) => a.okuma === okuma)?.gun;
    if (sonuc.durum === "tek_tarih") expect(sonGun("tek"), String(no)).toBe(sonuc.en_erken?.tarih);
    else expect([sonGun("en_erken"), sonGun("en_gec")], String(no)).toEqual([sonuc.en_erken?.tarih, sonuc.en_gec?.tarih]);
    // adımda ve açıklamasında anılan madde, alıntısıyla dayanaklardadır; madde yalnız kanun susuyorsa boştur
    const atiflar = sonuc.dayanaklar.map((d) => kisaAtif(d.tr_uri).toLowerCase());
    for (const { aciklama, dayanak } of sonuc.adimlar) {
      const anilan = [...(dayanak?.split(", ") ?? []), ...[...aciklama.matchAll(/[0-9]+ m\.[0-9/]+/gu)].map((m) => m[0])];
      for (const a of anilan) expect(atiflar.some((x) => x === a.toLowerCase() || x.startsWith(`${a.toLowerCase()}/`)), `${no}: ${a}`).toBe(true);
      if (dayanak === null) expect(gercek.katalog.sureler.find((s) => s.sure === sonuc.sure)?.rejim, String(no)).toBe("kanun_susuyor");
    }
  }
});

test("gerçek ceza listesi: yalnız yolu «genel» olan kanun hesaplanır, notu ve maddesi görünür", async () => {
  const { ceza_yollari } = gercek.katalog;
  expect(ceza_yollari.length).toBeGreaterThan(200);
  for (const c of ceza_yollari)
    for (const sure of ["idari_para_cezasi", "ceza_indirimli_odeme"] as const) {
      const soru = sure === "idari_para_cezasi" ? "yol" : "odeme";
      const { sonuc } = await hesapla({ sure, baslangic: "2026-10-13", teblig: "fiziki", kanun_no: c.kanun_no }, gercek);
      const ad = `${c.kanun_no} ${soru}`;
      const kendiSuresi = soru === "yol" && ["6698", "6502"].includes(c.kanun_no);
      const beklenen = c[soru] === "genel" || kendiSuresi ? null : c[soru] === "belirsiz" ? "kanun_bilinmiyor" : "baska_yol_var";
      expect(sonuc.neden, ad).toBe(beklenen);
      const metin = beklenen === null ? sonuc.kapsamaz.join("\n") : sonuc.ne_yapmali!;
      if (c.not !== null) expect(metin, ad).toContain(c.not);
      if (beklenen !== null && c.madde !== null) expect(metin, ad).toContain(c.madde);
      if (sonuc.sure === "kabahat_cezasina_basvuru") expect(sonuc.kapsamaz.some((k) => k.startsWith("Aynı işlemde aynı kişi için") && k.includes("5326 m.27/8")), ad).toBe(true);
    }
});

test("gerçek ceza listesi: 8 ve 9 yalnız kendi kanununda tarih verir, idari dava hiçbirinde vermez", async () => {
  for (const [sure, kendi] of [["kvkk_cezasina_dava", "6698"], ["tuketici_cezasina_dava", "6502"], ["idari_dava", null]] as const)
    for (const { kanun_no, yol } of gercek.katalog.ceza_yollari) {
      const { sonuc } = await hesapla({ sure, baslangic: "2026-10-13", teblig: "fiziki", kanun_no }, gercek);
      expect(sonuc.neden, `${sure} ${kanun_no}`).toBe(kanun_no === kendi ? null : yol === "belirsiz" && !["6698", "6502"].includes(kanun_no) ? "kanun_bilinmiyor" : "baska_yol_var");
      expect(sonuc.en_erken === null, `${sure} ${kanun_no}`).toBe(kanun_no !== kendi);
    }
});

test("yanit_24576yi_asmaz", async () => {
  /** Zarfın hesap dışındaki alanları (sorgu, kaynaklar_durumu, tarih…) için ayrılan pay. */
  const ZARF_PAYI = 1_536;
  const genelKanunlar = gercek.katalog.ceza_yollari.filter((c) => c.yol === "genel").map((c) => c.kanun_no);
  const denenen = [
    ...ORNEKLER.map((o) => o.girdi),
    ...HESAP_SURELERI.flatMap((sure) => ["2026-06-20", "2026-07-06", "2026-08-29", "2026-10-21"].map((baslangic): HesapGirdisi => ({ sure, baslangic, yanit_tarihi: baslangic, mahkeme: "vergi", ...(!sure.endsWith("_dava") && { kanun_no: "5326" }) }))),
    ...genelKanunlar.map((kanun_no): HesapGirdisi => ({ sure: "idari_para_cezasi", baslangic: "2026-10-13", kanun_no })),
  ];
  const boylar = new Map<string, number>();
  for (const g of denenen) {
    const y = await hesapla(g, gercek);
    if (y.sonuc.neden !== null) continue; // kısa yanıt, sürenin hiç ölçülmediğini gizlemesin
    boylar.set(y.sonuc.sure, Math.max(boylar.get(y.sonuc.sure) ?? 0, new TextEncoder().encode(JSON.stringify(y)).length));
  }
  expect(boylar.size).toBe(HESAP_SURELERI.length);
  for (const [sure, boy] of boylar) expect(boy, sure).toBeLessThanOrEqual(24_576 - ZARF_PAYI);
});

test("katalogdaki dayanak bulunamazsa testler sessizce geçmesin", () => {
  expect(dayanakBul(ornekKatalog(), "2577/m8").length).toBeGreaterThan(0);
});
