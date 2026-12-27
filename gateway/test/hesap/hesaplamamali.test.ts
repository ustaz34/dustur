// Tarih verilmeyen durumlar (tasarım §6.5, K3). Yirmisinde de tarih alanları boş, `ne_yapmali` doludur; nedenlere yazıldığı sırayla bakılır.

import { beforeAll, describe, expect, test, vi } from "vitest";

import { HESAP_NEDENLERI, HESAP_SURELERI, SURE_SECENEKLERI, type HesapGirdisi, type HesapNedeni } from "../../src/hesap/tipler";
import { sureHesapla, type HesapBaglami } from "../../src/hesap/yurut";
import { BUGUN, dayanakBul, ornekArsiv, ornekKatalog, ornekKurallar } from "./ornek-katalog";
import { yalnizYillar } from "./deneme-takvimi";

beforeAll(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});

const hesapla = (g: HesapGirdisi, ek: Partial<HesapBaglami> = {}) => sureHesapla(g, { katalog: ornekKatalog(), kurallar: ornekKurallar(), bugun: BUGUN, ab: ornekArsiv(), ...ek });

/** `katalog` üzerinde değişiklik yapar. */
const katalogda = (degistir: (k: ReturnType<typeof ornekKatalog>) => void): Partial<HesapBaglami> => {
  const katalog = ornekKatalog();
  degistir(katalog);
  return { katalog };
};
const taslakKural = (): Partial<HesapBaglami> => {
  const kurallar = ornekKurallar();
  kurallar.kurallar.find((k) => k.kimlik === "kvkk.kurul_inceleme.bilgi_belge_gonderme")!.durum = "taslak";
  return { kurallar };
};
const degisen = (madde: string) => ({ ab: ornekArsiv((m) => (`${m.tr_uri.split("/").at(-1)} ${m.madde}` === madde ? m.metin.replace("gün", "GÜN SAYISI DEĞİŞTİ") : m.metin)) });

const DAVA: HesapGirdisi = { sure: "kvkk_cezasina_dava", baslangic: "2026-10-28", teblig: "elektronik" };

type Durum = [no: number, ad: string, neden: HesapNedeni, ne_yapmali: RegExp, girdi: HesapGirdisi, ek?: Partial<HesapBaglami>];
const DURUMLAR: Durum[] = [
  [1, "listede yok", "sure_listede_yok", /mevzuat_getir/, { sure: "listede_yok", baslangic: "2026-12-01" }],
  [2, "ceza sorusu, kanun yok", "kanun_bilinmiyor", /kanun_no/, { sure: "idari_para_cezasi", baslangic: "2026-12-01" }],
  [3, "indirimli ödeme, kanun yok", "kanun_bilinmiyor", /kanun_no/, { sure: "ceza_indirimli_odeme", baslangic: "2026-12-01" }],
  [4, "taranmamis_kanunda_hesap_yok", "kanun_bilinmiyor", /9999 sayılı Kanun.*listesinde yok/, { sure: "idari_para_cezasi", baslangic: "2026-12-01", kanun_no: "9999" }],
  [5, "yolu belirsiz kanun", "kanun_bilinmiyor", /3194 sayılı Kanun \(İmar Kanunu\).*m\.42.*Kanun başvuru yolu yazmıyor/, { sure: "kabahat_cezasina_basvuru", baslangic: "2026-12-01", kanun_no: "3194" }],
  [6, "KVKK cezasına kabahat başvurusu", "baska_yol_var", /sure: kvkk_cezasina_dava/, { sure: "kabahat_cezasina_basvuru", baslangic: "2026-12-01", kanun_no: "6698" }],
  [7, "kendi yolu olan kanun", "baska_yol_var", /4854 sayılı Kanun.*ek m\.1.*Yedi gün/, { sure: "kabahat_cezasina_basvuru", baslangic: "2026-12-01", kanun_no: "4854" }],
  [8, "kendi ödeme kuralı olan kanun", "baska_yol_var", /6502 sayılı Kanun.*m\.78/, { sure: "ceza_indirimli_odeme", baslangic: "2026-12-01", kanun_no: "6502" }],
  [9, "mahkeme yok", "kosul_gerekli", /^mahkeme .*idare.*vergi/, { sure: "idari_dava", baslangic: "2026-12-01" }],
  [10, "yanıt tarihi yok", "kosul_gerekli", /^yanit_tarihi .*yok/, { sure: "kvkk_kurula_sikayet", baslangic: "2026-12-01" }],
  [11, "süre dosyası taslak", "kural_yayinda_degil", /tr:\/\/kanun\/6100\/m345/, { sure: "hukuk_istinaf_temyiz", baslangic: "2026-12-01" }, katalogda((k) => (k.sureler = k.sureler.filter((s) => s.rejim !== "hmk")))],
  [12, "bağlı uyum kuralı taslak", "kural_yayinda_degil", /tr:\/\/kanun\/6698\/m15/, { sure: "kvkk_kurula_belge", baslangic: "2026-12-01" }, taslakKural()],
  [13, "doğrulama 181 günlük", "kural_bayat", /6698 m\.13/, { sure: "kvkk_basvuru_yaniti", baslangic: "2026-12-02" }, { bugun: "2027-06-14" }],
  [14, "sayım maddesi bayat", "kural_bayat", /2577 m\.8/, DAVA, katalogda((k) => dayanakBul(k, "2577/m8/f2").forEach((d) => (d.dogrulama_tarihi = "2026-01-05")))],
  [15, "kuraldan önceki ceza", "kural_o_tarihte_yoktu", /1 Haziran 2024.*Örnek yürürlük notu/, { sure: "kvkk_cezasina_dava", baslangic: "2024-05-31" }],
  [16, "kuraldan önceki sözleşme", "kural_o_tarihte_yoktu", /1 Haziran 2024/, { sure: "kvkk_standart_sozlesme_bildirimi", baslangic: "2024-05-31" }],
  [17, "bayram listesi boş", "tatil_listesi_yok", /2026 yılının/, { sure: "odeme_emrine_itiraz", baslangic: "2026-12-01" }, katalogda((k) => (k.takvim.dini = {}))],
  [18, "bakılan yılın listesi yok", "tatil_listesi_yok", /2027 yılının.*2026/, DAVA, katalogda((k) => (k.takvim.dini = yalnizYillar(2026).dini))],
  [19, "süre maddesi değişmiş", "madde_degismis", /6698 m\.18.*tr:\/\/kanun\/6698\/m18/, DAVA, { ab: ornekArsiv((m) => (m.madde === "18" ? `${m.metin} Ek cümle.` : m.metin)) }],
  [20, "yalnız sayım maddesi değişmiş", "madde_degismis", /7201 m\.7\/A.*\{"mevzuat_no":"7201","madde":"7\/A"\}/, DAVA, degisen("7201 7_a")],
];

test("yirmi durum var", () => expect(DURUMLAR.map(([no]) => no)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1)));

/** Cezanın kanunu, sorulan sürenin kanunu değilken (§4.3) `idari_para_cezasi`ndeki yol aranır, tarih verilmez. `degilse`: soru o ceza değilse ne yazılacağı. */
const CEZA_DAVALARI = [
  { sure: "kvkk_cezasina_dava", ad: "KVKK cezasına dava", degilse: "Ceza 6698 sayılı Kanuna göre verildiyse (ceza kararına bakın) kanun_no: 6698 yazın.", suresiOlan: { 5326: "kabahat_cezasina_basvuru", 6502: "tuketici_cezasina_dava" } },
  { sure: "tuketici_cezasina_dava", ad: "Tüketici Kanunu cezasına ya da yaptırımına dava", degilse: "Ceza 6502 sayılı Kanuna göre verildiyse (ceza kararına bakın) kanun_no: 6502 yazın.", suresiOlan: { 5326: "kabahat_cezasina_basvuru", 6698: "kvkk_cezasina_dava" } },
  { sure: "idari_dava", ad: "İdare ya da vergi mahkemesinde dava", degilse: "Soru para cezası değilse bu kanunda o işlem için ayrı bir dava süresi olup olmadığına bakın; yoksa kanun_no alanını boş bırakıp yeniden sorun.", suresiOlan: { 5326: "kabahat_cezasina_basvuru", 6502: "tuketici_cezasina_dava", 6698: "kvkk_cezasina_dava" } },
] as const;
const listesiz = () =>
  katalogda((k) => {
    k.ceza_yollari = [];
  });

describe.each(CEZA_DAVALARI)("$sure cezanın kanunuyla", ({ sure, ad, degilse, suresiOlan }) => {
  const g: HesapGirdisi = { sure, baslangic: "2026-12-02", teblig: "fiziki" };

  test.each<[string, string, HesapNedeni, RegExp, (() => Partial<HesapBaglami>)?]>([
    ...Object.entries(suresiOlan).map(([no, dogru]): [string, string, HesapNedeni, RegExp] => ["süresi araçta olan kanun", no, "baska_yol_var", new RegExp(`^${no} sayılı Kanundan verilen ceza.*sure: ${dogru} ile yeniden sorun\\.`)]),
    ["kendi yolu olan kanun", "4854", "baska_yol_var", /4854 sayılı Kanun.*ek m\.1.*Yedi gün.*\{"mevzuat_no":"4854"\}/],
    ["yolu belirsiz kanun", "3194", "kanun_bilinmiyor", /3194 sayılı Kanun \(İmar Kanunu\).*m\.42.*Kanun başvuru yolu yazmıyor/],
    ["taranmamış kanun", "9999", "kanun_bilinmiyor", /9999 sayılı Kanun.*listesinde yok/],
    ["ceza listesi yayında değil", "4854", "kural_yayinda_degil", /ceza yolları listesi yayında değil.*\{"mevzuat_no":"4854"\}/, listesiz],
    ["liste yokken süresi araçta olan kanun", sure === "tuketici_cezasina_dava" ? "6698" : "6502", "baska_yol_var", /sure: (?:kvkk|tuketici)_cezasina_dava ile yeniden sorun/, listesiz],
  ])("%s (%s) → %s", async (_ad, kanun_no, neden, ne_yapmali, ek) => {
    // idari_dava: karar mahkemeden önce verilir, yazılı olması sonucu değiştirmez
    for (const mahkeme of sure === "idari_dava" ? ([undefined, "idare", "vergi"] as const) : [undefined]) {
      const { sonuc, uyarilar, notlar } = await hesapla({ ...g, kanun_no, ...(mahkeme && { mahkeme }) }, ek?.());
      expect(sonuc).toMatchObject({ sure, ad, durum: "hesaplanamadi", neden, en_erken: null, en_gec: null, adimlar: [], dayanaklar: [], kapsamaz: [], surum: null });
      expect(sonuc.ne_yapmali).toMatch(ne_yapmali);
      // 6502'nin otuz günü öbür yaptırımlarda da geçer (m.78/2): idari davaya dönüş yolu yazılmaz
      const yaptirimDa = sure === "idari_dava" && kanun_no === "6502";
      expect(sonuc.ne_yapmali!.split(degilse)).toHaveLength(yaptirimDa ? 1 : 2);
      // 8 ve 9 ceza süresidir: numarayı silmek 60 günlük tarihe götürür
      if (sure !== "idari_dava" || yaptirimDa) expect(sonuc.ne_yapmali).not.toMatch(/boş bırak/);
      expect(uyarilar).toEqual(["hukuki_gorus_degildir", "hesaplanamadi"]);
      expect(notlar).toEqual([]);
    }
  });
});

describe("ceza sorusunda yanlış süre", () => {
  const metin = async (sure: HesapGirdisi["sure"], kanun_no: string, ek?: Partial<HesapBaglami>) => (await hesapla({ sure, baslangic: "2026-12-02", kanun_no }, ek)).sonuc.ne_yapmali!;

  test("8 ve 9: kullanılmayan süre adıyla yazar", async () => {
    for (const { sure, ad } of CEZA_DAVALARI.filter((c) => c.sure !== "idari_dava")) {
      // genel yolda kabahat cezasına başvuru doğru süredir: «kullanılmaz» denemez
      expect(await metin(sure, "5326")).toContain(`«${ad}» süresi bu cezada kullanılmaz`);
      expect(await metin(sure, "5326")).not.toMatch(/kabahat cezasına başvuru süresi/i);
      // kanunun kendi yolunda ikisi de yanlıştır
      expect(await metin(sure, "4854")).toContain(`«${ad}» süresi de kabahat cezasına başvuru süresi de bu cezada kullanılmaz`);
    }
  });

  // kimi kanun «idare mahkemesinde dava» der ve süre yazmaz (ör. 4054 m.55): orada genel dava süresi doğru olabilir
  test("idari_dava: genel dava süresinin kullanılmayacağı söylenmez, maddeye baktırılır", async () => {
    for (const no of ["5326", "6698", "6502", "4854", "3194", "9999"]) expect(await metin("idari_dava", no), no).not.toMatch(/mahkemesinde dava» süresi (?:de |bu cezada )/);
    expect(await metin("idari_dava", "4854")).toMatch(/kabahat cezasına başvuru süresi bu cezada kullanılmaz\. «İdare ya da vergi mahkemesinde dava» süresinin geçerli olup olmadığına maddeden bakın\./);
  });

  // reklamı durdurma kararının süresi de otuz gündür; alan silinirse altmış gün çıkar
  test("idari_dava + 6502: para cezası dışındaki yaptırım da araçtaki süreye gönderilir", async () => {
    expect(await metin("idari_dava", "6502")).toMatch(/^6502 sayılı Kanundan verilen ceza ya da yaptırım için araçta ayrı bir süre var\. sure: tuketici_cezasina_dava ile yeniden sorun\. Günü kendiniz saymayın/);
    for (const no of ["5326", "6698"]) expect(await metin("idari_dava", no), no).toMatch(/verilen ceza için araçta ayrı bir süre var\./);
  });

  // Vergi cezasına davanın süresi araçta var, ama yalnız kanun_no yazılmadan: ajan bunu yanıttan öğrenir.
  test("213: hangi süreyle sorulursa sorulsun vergi mahkemesindeki davanın çağrısı yazar, çağrı tarih verir", async () => {
    const vergili = katalogda((k) => k.ceza_yollari.push({ kanun_no: "213", ad: "Vergi Usul Kanunu", yol: "baska", odeme: "kendi", madde: "m.377 (başvuru), m.368 (ödeme)", not: null }));
    for (const g of [
      { sure: "idari_para_cezasi" },
      { sure: "idari_para_cezasi", teblig: "elektronik", tatilde_gorulur: "hayir" },
      { sure: "kabahat_cezasina_basvuru" },
      { sure: "idari_dava" },
      { sure: "idari_dava", mahkeme: "vergi" },
      { sure: "idari_dava", mahkeme: "idare" },
      { sure: "kvkk_cezasina_dava", yanit_tarihi: "yok" },
    ] as const) {
      const { sonuc } = await hesapla({ ...g, baslangic: "2026-12-02", kanun_no: "213" }, vergili);
      const ad = JSON.stringify(g);
      expect(sonuc, ad).toMatchObject({ neden: "baska_yol_var", en_erken: null });
      expect(sonuc.ne_yapmali, ad).toContain("kanun_no alanını yazmadan");
      const cagri = JSON.parse(/Örnek çağrı: hesapla (\{[^}]*\})/u.exec(sonuc.ne_yapmali!)![1]!) as HesapGirdisi;
      const { sure: _sure, yanit_tarihi: _yanit, ...kosullar } = g as Partial<HesapGirdisi>;
      expect(cagri, ad).toEqual({ ...kosullar, sure: "idari_dava", baslangic: "2026-12-02", mahkeme: "vergi" });
      expect((await hesapla(cagri, vergili)).sonuc, ad).toMatchObject({ neden: null, en_erken: expect.anything() });
      // süre araçta var: «geçerli olup olmadığına maddeden bakın» denmez
      expect(sonuc.ne_yapmali, ad).not.toContain("geçerli olup olmadığına");
    }
    // ödeme süresi kanunun kendisindedir; gümrük ve öbür kanunlar bu yola girmez
    expect(await metin("ceza_indirimli_odeme", "213", vergili)).not.toContain("Örnek çağrı");
    for (const no of ["4458", "4854", "3194", "9999"]) for (const sure of ["idari_para_cezasi", "idari_dava"] as const) expect(await metin(sure, no, vergili), `${sure} ${no}`).not.toContain("Örnek çağrı");
  });

  test("yol sorulunca tebligata ya da tutanağa, ödeme sorulunca karara baktırılır", async () => {
    const TEBLIGAT = /cezanın tebligatına ya da tutanağına baksın.*başvuru yolu, mercii ve süresi.*\(5326 m\.26\)/;
    const odemesiBelirsiz = katalogda((k) => (k.ceza_yollari.find((c) => c.kanun_no === "3194")!.odeme = "belirsiz"));
    for (const [no, odeme, ek] of [["4458", /Gümrük Kanunu\) için ödeme kuralı kanunun kendisindedir; genel ödeme süresi bu cezada kullanılmaz/, {}], ["3194", /İmar Kanunu\) tarandı, ama bu cezanın ödeme süresi metinden belirlenemedi/, odemesiBelirsiz]] as const) {
      expect(await metin("kabahat_cezasina_basvuru", no), no).toMatch(TEBLIGAT);
      expect(await metin("ceza_indirimli_odeme", no, ek), no).toMatch(odeme);
      expect(await metin("ceza_indirimli_odeme", no, ek), no).toMatch(/Ceza kararında ödeme süresi yazıyorsa ona bakın/);
      expect(await metin("ceza_indirimli_odeme", no, ek), no).not.toMatch(TEBLIGAT);
    }
  });

  test("öbür ceza sorularında «değilse» cümlesi yazmaz", async () => {
    for (const sure of ["idari_para_cezasi", "kabahat_cezasina_basvuru", "ceza_indirimli_odeme"] as const)
      for (const kanun_no of [undefined, "9999", "3194", "4854", "6698", "6502"]) {
        const { ne_yapmali } = (await hesapla({ sure, baslangic: "2026-12-02", ...(kanun_no && { kanun_no }) })).sonuc;
        if (ne_yapmali !== null) expect(ne_yapmali, `${sure} ${kanun_no}`).not.toMatch(/boş bırak|göre verildiyse/);
      }
  });

  test("numara yazılmamışsa ya da sürenin kendi kanunuysa hesaplanır", async () => {
    for (const [sure, kendi] of [["kvkk_cezasina_dava", "6698"], ["tuketici_cezasina_dava", "6502"]] as const) {
      const yazilmamis = await hesapla({ sure, baslangic: "2026-12-02", teblig: "fiziki" });
      expect(yazilmamis.sonuc.en_erken, sure).not.toBeNull();
      expect(await hesapla({ sure, baslangic: "2026-12-02", teblig: "fiziki", kanun_no: kendi }), sure).toEqual(yazilmamis);
    }
    expect((await hesapla({ sure: "idari_dava", mahkeme: "idare", baslangic: "2026-10-13", teblig: "fiziki" })).sonuc).toMatchObject({ durum: "tek_tarih", en_erken: { tarih: "2026-12-14" } });
  });
});

describe("hesaplanamadi", () => {
  test.each(DURUMLAR)("%i. %s → %s", async (_no, _ad, neden, ne_yapmali, girdi, ek) => {
    const { sonuc, uyarilar } = await hesapla(girdi, ek);
    expect(sonuc).toMatchObject({ durum: "hesaplanamadi", neden, en_erken: null, en_gec: null, adimlar: [], belirsizlikler: [], dayanaklar: [], kullanim: null });
    expect(sonuc.ne_yapmali).toMatch(ne_yapmali);
    expect(uyarilar).toEqual(["hukuki_gorus_degildir", "hesaplanamadi"]);
    expect(SURE_SECENEKLERI).toContain(sonuc.sure);
    expect(sonuc.ad).not.toBe("");
    expect(sonuc.baslangic.tarih).toBe(girdi.baslangic);
    expect(sonuc.metin_karsilastirma.durum).toBe(neden === "madde_degismis" ? "degismis" : "yapilmadi");
    // tarih yokken süre durmuş sayılmaz: iki taraf da uyarılır
    expect(sonuc.ne_yapmali).toMatch(/işi yapacak olan beklemesin, karşı tarafı bekleyen sürenin bittiğini varsaymasın\.$/);
    // maddeyi ve gün sayısını veren yanıt, elle saymanın tarifi olmasın (Karar 13)
    expect(sonuc.ne_yapmali!.split(/günü kendiniz saymayın/iu)).toHaveLength(2);
    // okunacak madde göstermeyen yanıtta da doğru kalan söz
    expect(sonuc.ne_yapmali).toContain("Günü kendiniz saymayın; madde okuduysanız onu ve resmî bağlantısını kullanıcıya verin.");
  });

  test("dokuz nedenin hepsi denendi", () => expect(new Set(DURUMLAR.map((d) => d[2]))).toEqual(new Set(HESAP_NEDENLERI)));

  test("ilk geçerli günde hesaplanır; önceki günün nedenini dosyanın notu söyler", async () => {
    const g: HesapGirdisi = { sure: "kvkk_cezasina_dava", baslangic: "2024-06-01", teblig: "fiziki", tatilde_gorulur: "evet" };
    expect((await hesapla(g)).sonuc).toMatchObject({ neden: null, en_erken: { tarih: "2024-07-31" } });
    const { ne_yapmali } = (await hesapla({ ...g, baslangic: "2024-05-31" })).sonuc;
    expect(ne_yapmali).toMatch(/1 Haziran 2024 gününden önceki başlangıçlar için hesaplamaz\. Bu sınırın nedeni, kuralın notunda: «Örnek yürürlük notu\.»/);
    expect(ne_yapmali).not.toMatch(/farklı olabilir/);
  });

  test("süresi yazmayan vergi davası, okunamayan ikinci sınır: tahmin edilmez", async () => {
    const vergisiz = katalogda((k) => delete k.sureler.find((s) => s.sure === "idari_dava")!.uzunluk_vergi);
    expect((await hesapla({ sure: "idari_dava", mahkeme: "vergi", baslangic: "2026-12-01" }, vergisiz)).sonuc.neden).toBe("kural_yayinda_degil");
    const katalog = ornekKatalog();
    katalog.sureler.find((s) => s.sure === "kvkk_kurula_sikayet")!.ikinci_sinir!.parametre = "olmayan";
    expect((await hesapla({ sure: "kvkk_kurula_sikayet", baslangic: "2026-12-01", yanit_tarihi: "2026-12-10" }, { katalog })).sonuc.neden).toBe("kural_yayinda_degil");
  });

  test("mahkeme sorusu Danıştay'ı da söyler", async () => {
    expect((await hesapla({ sure: "idari_dava", baslangic: "2026-12-01" })).sonuc.ne_yapmali).toMatch(/Danıştayda ilk derecede açılacak davada idare yazın/);
  });

  // Ajan ilk yanıttan doğru çağrıyı kurabilsin: eksik alan adıyla, çağrı kendi girdisiyle yazar. Bilinmeyen alanda değer değil tarif durur: «idare» ya da «yok» aynen gönderilirse daha geç bir son gün çıkardı.
  test.each<[string, HesapGirdisi, string[], [alan: "mahkeme" | "yanit_tarihi", tarif: string, degerler: string[]]]>([
    ["idari_dava", { sure: "idari_dava", baslangic: "2026-12-01" }, ["teblig", "tatilde_gorulur"], ["mahkeme", "idare ya da vergi", ["idare", "vergi"]]],
    ["idari_dava, tebliğ yazılı", { sure: "idari_dava", baslangic: "2026-12-01", teblig: "elektronik" }, [], ["mahkeme", "idare ya da vergi", ["idare", "vergi"]]],
    ["kvkk_kurula_sikayet", { sure: "kvkk_kurula_sikayet", baslangic: "2026-12-01" }, [], ["yanit_tarihi", "yanıtın günü, gelmediyse yok", ["yok", "2026-12-10"]]],
  ])("eksik koşul örnek çağrıyla söylenir, yerine tarif yazılır, doldurulan çağrı tarih verir: %s", async (_ad, girdi, sozler, [alan, tarif, degerler]) => {
    const { ne_yapmali, neden } = (await hesapla(girdi)).sonuc;
    expect(neden).toBe("kosul_gerekli");
    for (const soz of sozler) expect(ne_yapmali).toContain(soz);
    const cagri = JSON.parse(/Örnek çağrı: hesapla (\{[^}]*\})/u.exec(ne_yapmali!)![1]!) as Record<string, unknown>;
    expect(cagri).toEqual({ ...girdi, [alan]: tarif });
    for (const deger of degerler) expect((await hesapla({ ...cagri, [alan]: deger } as unknown as HesapGirdisi)).sonuc, deger).toMatchObject({ neden: null, en_erken: expect.anything() });
  });

  test("en eski doğrulama yazar; izi olmayan madde doğrulanmamıştır", async () => {
    const eski = katalogda((k) => {
      dayanakBul(k, "2577/m8/f1").forEach((d) => (d.dogrulama_tarihi = "2026-02-05"));
      dayanakBul(k, "2577/m8/f2").forEach((d) => (d.dogrulama_tarihi = "2026-01-05"));
      dayanakBul(k, "2577/m8/f3").forEach((d) => (d.dogrulama_tarihi = "2026-03-05"));
    });
    expect((await hesapla(DAVA, eski)).sonuc.ne_yapmali).toMatch(/en son 5 Ocak 2026 günü doğrulandı/);
    const izsiz = (await hesapla(DAVA, katalogda((k) => dayanakBul(k, "6698/m18").forEach((d) => (d.metin_sha256 = null))))).sonuc;
    expect(izsiz.dogrulama_tarihi).toBeNull();
    expect(izsiz.ne_yapmali).toMatch(/\(6698 m\.18\) doğrulanmamış/);
  });

  test("değişen maddede yalnız o madde okutulur, arşivin günü yazar", async () => {
    const { sonuc } = await hesapla(DAVA, degisen("7201 7_a"));
    expect(sonuc.metin_karsilastirma).toEqual({ durum: "degismis", arsiv_metin_tarihi: "2026-12-20" });
    expect(sonuc.ne_yapmali!.split("mevzuat_getir")).toHaveLength(2);
  });

  test("yönlendirilen ceza hesaplanamazsa varılan süre ve notu yine yazar", async () => {
    const g: HesapGirdisi = { sure: "idari_para_cezasi", baslangic: "2026-12-01", kanun_no: "5326" };
    for (const ek of [{ bugun: "2028-01-01" }, katalogda((k) => (k.sureler = []))]) {
      const y = await hesapla(g, ek);
      expect(y.sonuc).toMatchObject({ sure: "kabahat_cezasina_basvuru", ad: "Kabahat cezasına başvuru", en_erken: null });
      expect(y.notlar).toEqual([expect.stringContaining("sure: kabahat_cezasina_basvuru")]);
    }
  });

  test("bozuk katalog tahminle hesaplanmaz", async () => {
    // uzamanın bu süreye uygulandığı yazmıyorsa tartışmalıdır: iki tarih
    const araVermesiz = katalogda((k) => delete k.sureler.find((s) => s.sure === "tuketici_cezasina_dava")!.ara_verme);
    expect((await hesapla({ sure: "tuketici_cezasina_dava", baslangic: "2026-07-01", teblig: "fiziki", tatilde_gorulur: "hayir" }, araVermesiz)).sonuc).toMatchObject({ en_erken: { tarih: "2026-07-31" }, en_gec: { tarih: "2026-09-07" } });
    // hukuk davasında alan zaten yoktur
    expect((await hesapla({ sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "hayir" })).sonuc.durum).toBe("tek_tarih");
    // sayım maddeleri sessizce düşmez
    await expect(hesapla(DAVA, katalogda((k) => (k.sayim.rejimler = k.sayim.rejimler.filter((r) => r.kod !== "iyuk"))))).rejects.toThrow(RangeError);
  });

  test("doğrulama 180 günlükken hesaplanır", async () => {
    expect((await hesapla({ sure: "kvkk_basvuru_yaniti", baslangic: "2026-12-02" }, { bugun: "2027-06-13" })).sonuc.durum).toBe("iki_tarih");
  });

  test("doğrulama alanı boş dayanak tazedir denmez", async () => {
    for (const alan of ["dogrulama_tarihi", "metin_sha256"] as const) {
      const ek = katalogda((k) => dayanakBul(k, "2429/m1").forEach((d) => (d[alan] = null)));
      expect((await hesapla(DAVA, ek)).sonuc.neden, alan).toBe("kural_bayat");
    }
  });

  test("kullanılmayan maddenin eskimesi hesabı durdurmaz", async () => {
    const eskiTebligat = katalogda((k) => dayanakBul(k, "7201").forEach((d) => (d.dogrulama_tarihi = "2026-01-05")));
    expect((await hesapla({ ...DAVA, teblig: "fiziki" }, eskiTebligat)).sonuc.neden).toBeNull();
    expect((await hesapla({ ...DAVA, teblig: "bilinmiyor" }, eskiTebligat)).sonuc.neden).toBe("kural_bayat");
  });

  test("ilk tutan neden döner", async () => {
    // koşul eksik, dosya da yok: koşul önce; kural eski, liste de yok: kural önce; liste yok, madde de değişmiş: liste önce
    expect((await hesapla({ sure: "idari_dava", baslangic: "2016-01-01" }, katalogda((k) => (k.sureler = [])))).sonuc.neden).toBe("kosul_gerekli");
    expect((await hesapla({ ...DAVA, baslangic: "2016-01-01" }, { ...katalogda((k) => (k.takvim.dini = {})), bugun: "2028-01-01" })).sonuc.neden).toBe("kural_bayat");
    expect((await hesapla({ ...DAVA, baslangic: "2016-01-01" }, katalogda((k) => (k.takvim.dini = {})))).sonuc.neden).toBe("kural_o_tarihte_yoktu");
    expect((await hesapla(DAVA, { ...katalogda((k) => (k.takvim.dini = {})), ...degisen("6698 18") })).sonuc.neden).toBe("tatil_listesi_yok");
  });

  test("süre belliyse olay ve nitelik yazar, belli değilse boştur", async () => {
    const belli = (await hesapla({ sure: "idari_dava", baslangic: "2026-12-01" })).sonuc;
    expect(belli).toMatchObject({ baslangic: { olay: "İdare ya da vergi mahkemesinde dava: başlangıç olayının günü." }, nitelik: "niteliği maddede yazmıyor", surum: 3 });
    for (const g of [{ sure: "listede_yok" }, { sure: "idari_para_cezasi" }, { sure: "kabahat_cezasina_basvuru", kanun_no: "9999" }] as const)
      expect((await hesapla({ ...g, baslangic: "2026-12-01" })).sonuc, g.sure).toMatchObject({ baslangic: { olay: null }, nitelik: null, surum: null, dogrulama_tarihi: null });
  });

  test("ceza listesi yayında değilse kanun taranmamış denmez", async () => {
    const ek = katalogda((k) => {
      k.ceza_yollari = [];
      k.sureler = k.sureler.filter((s) => !s.kosullar.includes("kanun_no"));
    });
    const g: HesapGirdisi = { sure: "idari_para_cezasi", baslangic: "2026-12-01", kanun_no: "5326" };
    for (const [sure, madde] of [["idari_para_cezasi", "5326/m27"], ["kabahat_cezasina_basvuru", "5326/m27"], ["ceza_indirimli_odeme", "5326/m17"]] as const) {
      const { neden, ne_yapmali } = (await hesapla({ ...g, sure }, ek)).sonuc;
      expect(neden, sure).toBe("kural_yayinda_degil");
      expect(ne_yapmali, sure).toMatch(new RegExp(`^Bu sürenin kuralı yayında değil.*tr://kanun/${madde}`));
    }
    // kendi süresi olan iki kanun listeye bağlı değildir
    expect((await hesapla({ ...g, kanun_no: "6698" }, ek)).sonuc).toMatchObject({ sure: "kvkk_cezasina_dava", neden: null });
  });

  test("hiçbir süre dosyası yayında değilken on altısı da susar", async () => {
    const ek = katalogda((k) => (k.sureler = []));
    for (const sure of HESAP_SURELERI) {
      const { sonuc } = await hesapla({ sure, baslangic: "2026-12-01", mahkeme: "idare", yanit_tarihi: "yok", ...(!CEZA_DAVALARI.some((c) => c.sure === sure) && { kanun_no: "5326" }) }, ek);
      expect(sonuc, sure).toMatchObject({ sure, neden: "kural_yayinda_degil", en_erken: null });
      expect(sonuc.inceleme_notu, sure).not.toMatch(/ajan incelemeli/);
    }
  });

  test("sayısı ya da birimi tanınmayan uyum kuralı hesaplanmaz", async () => {
    for (const bozuk of [{ deger: "otuz" }, { deger: 0 }, { deger: 2.5 }, { birim: "yil" }, { birim: null }]) {
      const kurallar = ornekKurallar();
      Object.assign(kurallar.kurallar.find((k) => k.kimlik === "kvkk.ilgili_kisi.basvuru_sonuclandirma")!.parametreler[0]!, bozuk);
      expect((await hesapla({ sure: "kvkk_basvuru_yaniti", baslangic: "2026-12-02" }, { kurallar })).sonuc.neden, JSON.stringify(bozuk)).toBe("kural_yayinda_degil");
    }
  });
});
