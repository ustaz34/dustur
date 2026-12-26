// Maddenin kendi metnindeki istisna cümleleri (karşı görüş planı, Görev 6; tasarım §6.4). Metinler kanun metnidir ya da onun biçimindedir; isabet ölçümü `tools/dayanak-olcum/istisna.mjs`.
import { describe, expect, test } from "vitest";

import { istisnaCumleleri } from "../../src/karsi-tez/istisna";

const KIRA_344_4 =
  "Sözleşmede kira bedeli yabancı para olarak kararlaştırılmışsa 20/2/1930 tarihli ve 1567 sayılı Türk Parasının Kıymetini Koruma Hakkında Kanun hükümleri saklı kalmak şartıyla, beş yıl geçmedikçe kira bedelinde değişiklik yapılamaz.";
/** 6098 m.344'ün biçimi: fıkralar numarasızdır, her satır bir fıkradır. */
const TBK_344 = `MADDE 344 - Tarafların yenilenen kira dönemlerinde uygulanacak kira bedeline ilişkin anlaşmaları geçerlidir. Bu kural, bir yıldan daha uzun süreli kira sözleşmelerinde de uygulanır.
Taraflarca bu konuda bir anlaşma yapılmamışsa, kira bedeli hâkim tarafından belirlenir.
Her beş yıldan sonraki kira yılında belirlenen kira bedeli değiştirilebilir.
${KIRA_344_4} Ancak, bu Kanunun, “Aşırı ifa güçlüğü” başlıklı 138 inci maddesi hükmü saklıdır. Beş yıl geçtikten sonra kira bedelinin belirlenmesinde, üçüncü fıkra hükmü uygulanır.`;

describe("istisnaCumleleri: sözler", () => {
  const ORNEKLER: [soz: string, metin: string, beklenen: { fikra: string | null; alinti: string }[]][] = [
    [
      "ancak",
      "MADDE 6 – (1) Tedbir kararı hâkim tarafından verilir.\n(2) Tedbir kararı ilk defasında en çok altı ay için verilebilir. Ancak tehlikenin devam edeceğinin anlaşıldığı hâllerde, sürenin uzatılmasına karar verilebilir.",
      [{ fikra: "2", alinti: "Ancak tehlikenin devam edeceğinin anlaşıldığı hâllerde, sürenin uzatılmasına karar verilebilir." }],
    ],
    [
      "saklıdır",
      "MADDE 26- (1) Hâkim, tarafların talep sonuçlarıyla bağlıdır; ondan fazlasına veya başka bir şeye karar veremez. Duruma göre, talep sonucundan daha azına karar verebilir.\n(2) Hâkimin, tarafların talebiyle bağlı olmadığına ilişkin kanun hükümleri saklıdır.",
      [{ fikra: "2", alinti: "Hâkimin, tarafların talebiyle bağlı olmadığına ilişkin kanun hükümleri saklıdır." }],
    ],
    [
      "uygulanmaz",
      "MADDE 1401- (1) Sigorta sözleşmesi, sigortacının bir prim karşılığında yükümlendiği sözleşmedir.\n(2) Ruhsatsız bir şirketle yapılan sigorta sözleşmeleri hakkında Türk Borçlar Kanununun 604 ve 605 inci maddeleri uygulanır. Türkiye’de yerleşik olmayan sigorta şirketleriyle kurulan sigorta sözleşmelerinde bu hüküm uygulanmaz.",
      [{ fikra: "2", alinti: "Türkiye’de yerleşik olmayan sigorta şirketleriyle kurulan sigorta sözleşmelerinde bu hüküm uygulanmaz." }],
    ],
    [
      "hariç",
      "Madde 58- (1) Tekerrür hükümleri uygulanır.\n(2) Kasten öldürme, kasten yaralama ve yağma suçları hariç olmak üzere; yabancı ülke mahkemelerinden verilen hükümler tekerrüre esas olmaz.",
      [{ fikra: "2", alinti: "Kasten öldürme, kasten yaralama ve yağma suçları hariç olmak üzere; yabancı ülke mahkemelerinden verilen hükümler tekerrüre esas olmaz." }],
    ],
    [
      "dışında",
      "MADDE 346- Kiracıya, kira bedeli ve yan giderler dışında başka bir ödeme yükümlülüğü getirilemez. Özellikle, ceza koşulu ödeneceğine ilişkin anlaşmalar geçersizdir.",
      [{ fikra: null, alinti: "Kiracıya, kira bedeli ve yan giderler dışında başka bir ödeme yükümlülüğü getirilemez." }],
    ],
  ];
  test.each(ORNEKLER)("%s", (_, metin, beklenen) => {
    expect(istisnaCumleleri(metin)).toEqual(beklenen);
  });

  test("sayilan_haller_disinda_istisnadir", () => {
    expect(istisnaCumleleri("MADDE 5 – Kanunda belirtilen hâller dışında, kayıtlar üçüncü kişilere açıklanamaz.")).toHaveLength(1);
  });

  test("disinda_yer_anlaminda_ise_alinmaz", () => {
    for (const cumle of [
      "Yurt dışında öğrenim gören öğrencilere burs verilir.",
      "Yurt dışında başka bir okula kaydolanlar bildirimde bulunur.",
      "Memurlara yurt dışında başka bir ödeme yapılamaz.",
      "Memuriyet mahalli dışında geçirilen günler için gündelik ödenir.",
      "Birlik, kuruluş amacı dışında faaliyette bulunamaz.",
      "Bu ödenek kapsam dışında başka bir iş için kullanılamaz.",
      "Çalışma saatleri dışında yapılan iş için ücret ödenir.",
    ])
      expect(istisnaCumleleri(`MADDE 5 – ${cumle}`), cumle).toEqual([]);
  });

  test("ancak_yalniz_anlaminda_ise_alinmaz", () => {
    expect(istisnaCumleleri("MADDE 418- (4) Hakemin reddi için ancak mahkemeye başvurulabilir. Mahkemenin kararı kesindir.")).toEqual([]);
    expect(istisnaCumleleri("MADDE 30- (5) Gündemde değişiklik yapılması; ancak üye tam sayısının salt çoğunluğunun kararı ile olur.")).toEqual([]);
    // Noktalı virgülden sonra gelen «ancak», önünde bitmiş bir yargı varsa onu sınırlar.
    expect(istisnaCumleleri("MADDE 7- Şirket, sadece bir tüzel kişiye iştirak edebilir; ancak ayrı bir şirket kuramaz.")).toHaveLength(1);
  });

  test("lar_ile_biten_yargi_da_yargidir", () => {
    // «bağlar» çoğul ad değil çekimli fiildir (6098 m.345).
    for (const cumle of ["Ancak, bu süre içinde açılan davada belirlenen kira bedeli kiracıyı bağlar.", "Ancak süre, kararın tebliğinden itibaren başlar.", "Kanunda belirtilen hâller dışında giderleri idare karşılar.", "Özel hükümler saklı kalmak üzere belgeleri memurlar düzenlerler."])
      expect(istisnaCumleleri(`MADDE 5 – Kurul toplanır. ${cumle}`).map((x) => x.alinti), cumle).toEqual([cumle]);
    expect(istisnaCumleleri("MADDE 5 – Süre bir ay sonra işler; ancak hâkim süreyi uzatamaz.")).toHaveLength(1);
    // Çoğul adla biten parça yargı değildir.
    expect(istisnaCumleleri("MADDE 5 – Ancak yukarıda yazılı davalar.")).toEqual([]);
  });

  test("su_kadar_ki_cumle_basinda_istisnadir", () => {
    const cumle = "Şu kadar ki, verilecek süre bir ayı geçemez.";
    expect(istisnaCumleleri(`MADDE 5 – Kurul süre verir. ${cumle}`)).toEqual([{ fikra: null, alinti: cumle }]);
    expect(istisnaCumleleri("MADDE 5 – Kurul süre verebilir; şu kadar ki bu süre uzatılamaz.")).toHaveLength(1);
    expect(istisnaCumleleri("MADDE 5 – Gider, yazılı olduğu şu kadar ki işlerde ödenir.")).toEqual([]);
  });

  test("vergisiz_tutar_aciklamasi_istisna_degildir", () => {
    expect(istisnaCumleleri("MADDE 35 – Muayene için 40 lira ücret (katma değer vergisi hariç) alınır.")).toEqual([]);
    expect(istisnaCumleleri("MADDE 4 – Bedel, faturadaki (özel tüketim vergisi hariç) tutar üzerinden ödenir.")).toEqual([]);
    for (const vergi of ["KDV", "ÖTV"]) expect(istisnaCumleleri(`MADDE 4 – Bedel, faturadaki (${vergi} hariç) tutar üzerinden ödenir.`), vergi).toEqual([]);
    // Ayraçsız yazım (6802 m.34; 4734 m.9).
    expect(istisnaCumleleri("MADDE 34 – Verginin matrahı, hizmetler karşılığında, katma değer vergisi hariç, her ne suretle olursa olsun alınan değerler toplamıdır.")).toEqual([]);
    expect(istisnaCumleleri("MADDE 9 – İhale yapılmadan önce idarece katma değer vergisi hariç olmak üzere yaklaşık maliyet belirlenir ve bir hesap cetvelinde gösterilir.")).toEqual([]);
    // Aynı cümlede başka bir istisna sözü varsa cümle kalır (193 m.68: ayraçla başlayan «Şu kadar ki»).
    expect(istisnaCumleleri("MADDE 68 – Amortismanlar indirilir. (Şu kadar ki katma değer vergisi hariç ilk iktisap bedeli 135.000 Türk lirasını aşan otomobillerin amortismanının en fazla bu tutara isabet eden kısmı gider yazılabilir.")).toHaveLength(1);
    expect(istisnaCumleleri("MADDE 6 – Katma değer vergisi hariç bedelin tamamı ödenir; binek araçları hariç, bu tutar artırılamaz.")).toHaveLength(1);
    // Vergi muafiyetinin dışında bırakılan vergi ise gerçek istisnadır (3796 m.13; 7440 m.5).
    for (const soz of ["gelirler Katma Değer Vergisi hariç resim ve harçtan muaftır", "sözleşmelerden doğan, katma değer vergisi hariç, her türlü vergi Kurumca karşılanır", "işlemler katma değer vergisi hariç resim ve harçtan müstesnadır", "teslimler, özel tüketim vergisi hariç, istisna kapsamında değerlendirilir", "tutar, özel tüketim vergisi ve katma değer vergisi hariç olmak üzere tahakkuk etmiş diğer vergi borçlarından terkin edilir", "ödemeler katma değer vergisi hariç herhangi bir vergiye tabi tutulmaz", "ödemeler katma değer vergisi hariç hiçbir vergiye tabi değildir", "tahsil edilen özel tüketim vergisi hariç olmak üzere, genel bütçe vergi gelirleri toplamının yüzde 6’sı pay olarak ayrılır"])
      expect(istisnaCumleleri(`MADDE 17 – Bu Kanuna göre ${soz}.`), soz).toHaveLength(1);
    expect(istisnaCumleleri("MADDE 13 – Kurum her türlü vergi (katma değer vergisi hariç), resim ve harçtan muaftır; bu muafiyet devredilemez.")).toHaveLength(1);
    expect(istisnaCumleleri("MADDE 5 – Peşin ödemede bu vergilerden (damga vergisi hariç) %10 indirim yapılır.")).toHaveLength(1);
  });

  test("disinda_kalan_ve_uygulanmayan_faiz_alinmaz", () => {
    // Kalanlara da yetki vermek istisna değil genişletmedir.
    expect(istisnaCumleleri("MADDE 4 – Yukarıda sayılanlar dışında kalan kurumlar da bu Kanun kapsamında ağaçlandırma yapabilirler.")).toEqual([]);
    // Uygulanmayan, hüküm değil faizdir.
    expect(istisnaCumleleri("MADDE 11 – Bu fıkra hükümlerine uygun ödeme yapıldığı takdirde sonraki sürelere faiz ve zam uygulanmaz.")).toEqual([]);
    expect(istisnaCumleleri("MADDE 69 – Bu hüküm kısmi muafiyete tabi geçici ithalat rejimine uygulanamaz.")).toHaveLength(1);
  });

  test("sinir_gunu_haric_ve_ceza_uygulanmaz_alinmaz", () => {
    expect(istisnaCumleleri("MADDE 5 – Süre, 1/1/2020 (hariç) ile 1/6/2020 (dâhil) tarihleri arasında işlemektedir; bu süre uzatılmaz.")).toEqual([]);
    expect(istisnaCumleleri("MADDE 5 – Çocuklara hücre cezası uygulanmaz.")).toEqual([]);
    // Başka kanunun aykırı hükmünü uygulatmamak bu maddenin istisnası değildir.
    expect(istisnaCumleleri("MADDE 5 – Diğer kanunların bu maddeye aykırı hükümleri uygulanmaz.")).toEqual([]);
    expect(istisnaCumleleri("MADDE 45 – Bu konuda, yönetim planındaki aksine hükümler uygulanmaz.")).toEqual([]);
  });

  test("istisna_sozu_yoksa_bos_doner", () => {
    for (const metin of ["", "   ", "MADDE 1 –", "MADDE 1 – Bu Kanunun amacı trafik düzenini sağlamaktır.", "(Mülga: 1/2/2010-6000/1 md.)"]) expect(istisnaCumleleri(metin)).toEqual([]);
  });
});

describe("istisnaCumleleri: fıkra", () => {
  test("fikra_numarasi_dogru", () => {
    expect(istisnaCumleleri(TBK_344).map((x) => x.fikra)).toEqual(["4", "4"]); // numarasız fıkralar satırla sayılır
    const numarali = "Madde 20- (1) Karar verilemez.\n(2) Süre;\na) Bir yıl,\nb) Üç yıl,\nuygulanır.\n(3) (Değişik: 6/12/2006-5560/33 md.) Süre sekiz yıldır. Ancak, bu süre uzatılamaz.\n(4) Özel hükümler saklıdır.";
    expect(istisnaCumleleri(numarali)).toEqual([
      { fikra: "3", alinti: "Ancak, bu süre uzatılamaz." },
      { fikra: "4", alinti: "Özel hükümler saklıdır." },
    ]);
  });

  test("basliktan_sonraki_ayrac_satiri_fikra_degildir", () => {
    for (const not of ["(Değişik: 31/5/2005-5358/9 md.)", "(3095 sayılı Kanunun kendi numarasız geçici maddesi olup teselsül ettirilmiştir.)"])
      expect(istisnaCumleleri(`Geçici Madde 1 – ${not}\nBu Kanun hükümleri uygulanır.\nAncak, eski davalar sonuçlandırılır.`), not).toEqual([{ fikra: "2", alinti: "Ancak, eski davalar sonuçlandırılır." }]);
    // Kaldırılan fıkranın yerinde duran not ise sırasını korur.
    expect(istisnaCumleleri("Madde 1 – Kurul toplanır.\n(Mülga ikinci fıkra: 1/2/2010-6000/1 md.)\nÖzel hükümler saklıdır.")[0]!.fikra).toBe("3");
  });

  test("kaldirilan_birinci_fikra_baslik_satirinda_da_sayilir", () => {
    const l = istisnaCumleleri("Madde 1 - (Mülga birinci fıkra: 2/7/2018 – KHK-703/74 md.)\nİşçiler hakkında bu Kanun hükümleri uygulanmaz.\n(Mülga üçüncü fıkra: 2/7/2018 – KHK-703/74 md.)\nÖzel hükümler saklıdır.");
    expect(l.map((x) => x.fikra)).toEqual(["2", "4"]);
    // Kaldırıldığı notun sonunda ya da ters sözle yazılan fıkra da sayılır.
    for (const not of ["(Ek fıkra: 3/10/2001-4709/15 md.; Mülga fıkra: 7/5/2004-5170/5 md.)", "(İkinci fıkra mülga: 14/1/1988 - KHK - 311/15 md.)", "(Ek fıkra: 9/2/2008-5735/2 md.; İptal: Anayasa Mahkemesinin 5/6/2008 tarihli ve E.: 2008/16, K.: 2008/116 sayılı Kararı ile.)"])
      expect(istisnaCumleleri(`Madde 1 - Kurul toplanır.\n${not}\nÖzel hükümler saklıdır.`)[0]!.fikra).toBe("3");
    // Başlık satırındaki not birinci fıkrayı göstermiyorsa sıra bilinmez.
    expect(istisnaCumleleri("Madde 1 - (İptal ikinci fıkra: 2/7/2018 – KHK-703/74 md.)\nKurul toplanır.\nÖzel hükümler saklıdır.")[0]!.fikra).toBeNull();
    // Tek notla kaldırılan birkaç fıkradan sonrası sayılmaz.
    expect(istisnaCumleleri("Madde 1 - Kurul toplanır.\n(Mülga ikinci ve üçüncü fıkralar: 2/7/2018 – KHK-703/74 md.)\nÖzel hükümler saklıdır.")[0]!.fikra).toBeNull();
  });

  test("ayracla_baslayip_biten_ilk_satir_metin_tasiyorsa_fikradir", () => {
    const l = istisnaCumleleri("Madde 22 – (Değişik birinci fıkra: 24/4/2001 - 4650/13 md.) Taşınmaz geri alınır. Özel hükümler saklıdır. (Mülga cümle: 10/9/2014-6552/100 md.)\n(Ek fıkra: 10/9/2014-6552/100 md.) Bu madde hükümleri beş yıl geçmişse uygulanmaz.");
    expect(l).toEqual([{ fikra: "1", alinti: "Özel hükümler saklıdır." }, { fikra: "2", alinti: "Bu madde hükümleri beş yıl geçmişse uygulanmaz." }]);
  });

  test("tek_fikrali_maddede_numara_yazilmaz", () => {
    expect(istisnaCumleleri("MADDE 9 – Kurul karar verir. Özel hükümler saklıdır.")).toEqual([{ fikra: null, alinti: "Özel hükümler saklıdır." }]);
  });

  test("numarasi_belirsiz_fikra_null_kalir", () => {
    // Bentli fıkradan sonra gelen satırın kaçıncı fıkra olduğu metinden anlaşılmaz.
    const bentli = "Madde 7 – Kurul toplanır.\nAşağıdaki işler yapılır:\na) Birinci iş.\nb) İkinci iş.\nÖzel hükümler saklıdır.";
    expect(istisnaCumleleri(bentli)).toEqual([{ fikra: null, alinti: "Özel hükümler saklıdır." }]);
    // Baştan başlayan numara fıkranın değil, içindeki listenindir.
    const ic = "Madde 7 – (1) Kurul toplanır.\n(2) Şu işler yapılır:\n(1) Birinci iş.\n(2) İkinci iş. Özel hükümler saklıdır.";
    expect(istisnaCumleleri(ic).map((x) => x.fikra)).toEqual([null]);
    // Satır başındaki dipnot numarası fıkra numarası değildir; ardındaki numaralar yine okunur.
    const dipnotlu = "Madde 70 – (1) Üyeler azlolunamaz.\n(64) Ancak suç işleyenlerin görevi sona erer.\n(2) Özel hükümler saklıdır.";
    expect(istisnaCumleleri(dipnotlu)).toEqual([{ fikra: null, alinti: "Ancak suç işleyenlerin görevi sona erer." }, { fikra: "2", alinti: "Özel hükümler saklıdır." }]);
    // «(1) sayılı cetvel» satır başında da fıkra numarası değildir.
    expect(istisnaCumleleri("Madde 7 – (1) Kurul toplanır.\n(2) Ek listeler yayımlanır.\n(9) sayılı cetvel saklıdır.")[0]?.fikra).not.toBe("9");
  });
});

describe("istisnaCumleleri: alıntı", () => {
  test("alinti_birebir_metinde_gecer", () => {
    const metinler = [TBK_344, "MADDE 7 – (1) Şirket iştirak edebilir;  ancak\tşirket kuramaz.\r\n(2) “Özel” hükümler\nsaklıdır.[12]", "MADDE 3 – Kurul, I. sınıf işlerde karar verir. İşbu hüküm İstanbul’da uygulanmaz."];
    for (const metin of metinler) {
      const l = istisnaCumleleri(metin);
      expect(l.length, metin).toBeGreaterThan(0);
      for (const { alinti } of l) expect(metin.includes(alinti), alinti).toBe(true);
    }
    expect(istisnaCumleleri(TBK_344).map((x) => x.alinti)).toEqual([KIRA_344_4, "Ancak, bu Kanunun, “Aşırı ifa güçlüğü” başlıklı 138 inci maddesi hükmü saklıdır."]);
  });

  test("kisaltma_ve_sira_sayisi_cumleyi_bolmez", () => {
    const cumle = "Türkiye Petrolleri A.O. ile T.C. Ziraat Bankası A.Ş. hakkında 5. derece kadrolara ilişkin hükümler uygulanmaz.";
    expect(istisnaCumleleri(`MADDE 3 – Kadrolar cetvelde gösterilir. ${cumle}`)).toEqual([{ fikra: null, alinti: cumle }]);
  });

  test("degisiklik_notu_alintiya_girmez", () => {
    const basta = "Madde 20- (1) (Değişik: 6/12/2006-5560/33 md.) Süre üç yıldır. (Ek cümle: 13/2/2011-6111/22 md.) Ancak, bu süre iki yıl daha uzatılabilir.[1]\n(2) (Ek:12/7/2012-6353/32 md.) Özel hükümler saklıdır.";
    expect(istisnaCumleleri(basta).map((x) => x.alinti)).toEqual(["Ancak, bu süre iki yıl daha uzatılabilir.", "Özel hükümler saklıdır."]);
    // Notu ortasında taşıyan cümle birebir ve notsuz alıntılanamaz: alınmaz.
    expect(istisnaCumleleri("Madde 5 – Ancak, sigortalılar (Ek ibare: 17/4/2008-5754/2 md.) ve hak sahipleri hakkında bu hüküm uygulanmaz.")).toEqual([]);
    // Bütünüyle not olan ayraç cümle değildir.
    expect(istisnaCumleleri("Madde 5 – Kurul toplanır.\n(İptal ikinci fıkra: Anayasa Mahkemesinin 5/7/2018 tarihli ve E.: 2018/1, K.: 2018/2 sayılı Kararı ile. Ancak bu hüküm uygulanmaz.)")).toEqual([]);
  });

  test("noktaya_bitisik_dipnot_numarasi_cumleyi_bitirir", () => {
    const metin = "Madde 39- Vergi alınır.\nBeyana ilişkin olarak 47 nci madde hükmü uygulanmaz.23\nBu maddede hüküm bulunmayan hâllerde genel hükümler uygulanır.";
    expect(istisnaCumleleri(metin)).toEqual([{ fikra: "2", alinti: "Beyana ilişkin olarak 47 nci madde hükmü uygulanmaz." }]);
    // Numara ardındaki cümleye de katılmaz.
    expect(istisnaCumleleri("Madde 39- (1) Vergi alınır.23\nAncak, bu oran artırılamaz.")).toEqual([{ fikra: "1", alinti: "Ancak, bu oran artırılamaz." }]);
  });

  test("noktadan_sonra_bosluk_yoksa_da_cumle_biter", () => {
    // 2644 m.26: «… hükümler saklıdır.11 Ocak 1926 tarihli …».
    expect(istisnaCumleleri("MADDE 26 – Tanık istenebilir. Kanunların zorunlu kıldığı hükümler saklıdır.11 Ocak 1926 tarihli Kanun gereğince de aynı usul uygulanır.").map((x) => x.alinti)).toEqual(["Kanunların zorunlu kıldığı hükümler saklıdır."]);
    // Kısaltmanın içindeki nokta cümleyi bitirmez.
    expect(istisnaCumleleri("MADDE 26 – Ancak Ar.Ge birimleri hakkında bu hüküm uygulanmaz.")).toHaveLength(1);
  });

  test("tablo_satirlari_cumleye_katilmaz", () => {
    expect(istisnaCumleleri("Ek Madde 5 – Ek ödeme şöyledir.\nKADRO UNVANI\nORAN (%)\nDiğerleri (Adaylar hariç)\n217\nBu ödeme hesaplamada dikkate alınmaz.")).toEqual([]);
  });

  test("bent_imi_atilir_bentten_soz_eden_ayrac_kalir", () => {
    const alintilar = (metin: string): string[] => istisnaCumleleri(metin).map((x) => x.alinti);
    // «(a) bendi»: ayraç cümlenin parçasıdır, atılırsa alıntı «bendi hariç» diye başlar (5275 m.48).
    expect(alintilar("MADDE 48 – Cezalar kalkmış sayılır. (a) bendi hariç, bu süreler uzatılamaz.")).toEqual(["(a) bendi hariç, bu süreler uzatılamaz."]);
    expect(alintilar("MADDE 12 – (1) Vergi alınır.\n(2) (II) sayılı listedeki mallar hariç, oranlar artırılamaz.")).toEqual(["(II) sayılı listedeki mallar hariç, oranlar artırılamaz."]);
    // Fıkra numarasının ardındaki bent imi de atılır.
    expect(alintilar("MADDE 80 – (1) Borç ödenir.\n(8) a) Özel hükümler saklıdır.")).toEqual(["Özel hükümler saklıdır."]);
  });

  test("listeli_cumle_butun_alinir_yarim_alinmaz", () => {
    const liste = "Aşağıdaki hâllerde bu hüküm uygulanmaz:\na) Acele işler,\nb) Gizli işler.";
    expect(istisnaCumleleri(`MADDE 3 – (1) Kurul ilan eder. ${liste}\n(2) İlan yayımlanır.`)).toEqual([{ fikra: "1", alinti: liste }]);
    // Bendin yarım sözü, bağlı olduğu cümle olmadan yazılmaz.
    expect(istisnaCumleleri("MADDE 11 – (1) Aşağıdaki giderler indirilemez:\na) Faizler.\nb) Ceza şartı hariç olmak üzere tazminatlar.\nc) Kur farkları.")).toEqual([]);
    // Bendi satır ortasında biten listenin girişi, bentleri eksik kalacağı için; ardındaki bent de girişsiz kalacağı için atlanır.
    expect(istisnaCumleleri("MADDE 3 – Aşağıdaki hâllerde bu hüküm uygulanmaz:\na) Acele işler görülür. Bunlar sayılır.\nb) Gizli işler görülür.")).toEqual([]);
    expect(istisnaCumleleri("MADDE 3 – Kurul şu işleri görür:\na) Acele işler görülür. Bunlar sayılır.\nb) Gizli işler hakkında özel hükümler saklıdır.\nc) Öbür işler görülür.")).toEqual([]);
  });

  test("baska_maddenin_metni_ve_dipnotlar_alinmaz", () => {
    const metin = "Madde 95 – Kurul toplanır.\nMadde 95/A – Kurul karar verir. Özel hükümler saklıdır.";
    expect(istisnaCumleleri(metin)).toEqual([]);
    // Kanuna işlenemeyen hüküm başka kanunun geçici maddesidir.
    expect(istisnaCumleleri("Madde 4 – Bu kanun hükümleri yürütülür.\n24/2/1968 TARİHLİ VE 1005 SAYILI KANUNA\nİŞLENEMEYEN HÜKÜMLER\n1) 4/8/1999 tarihli ve 4432 sayılı Kanunun Geçici Maddesi:\nAylık bağlanır. Ancak, önceki süre için ödeme yapılmaz.")).toEqual([]);
    expect(istisnaCumleleri("Madde 95 – Kurul toplanır.\n——————————\n(1) Bu hüküm 2010 yılında uygulanmaz.")).toEqual([]);
  });

  test("en_cok_uc_cumle", () => {
    const metin = `MADDE 5 – ${["Birinci", "İkinci", "Üçüncü", "Dördüncü"].map((x) => `${x} kısım hükümleri saklıdır.`).join(" ")}`;
    expect(istisnaCumleleri(metin).map((x) => x.alinti)).toEqual(["Birinci kısım hükümleri saklıdır.", "İkinci kısım hükümleri saklıdır.", "Üçüncü kısım hükümleri saklıdır."]);
  });

  test("cok_uzun_cumle_kesilmez_atlanir", () => {
    const orta = `Ancak, ${"uzunca bir sayım, ".repeat(35)}bu hüküm uygulanmaz.`;
    expect(orta.length).toBeGreaterThan(600);
    expect(istisnaCumleleri(`MADDE 5 – ${orta}`).map((x) => x.alinti)).toEqual([orta]);
    const uzun = `Ancak, ${"çok uzun bir sayım, ".repeat(60)}bu hüküm uygulanmaz.`;
    expect(istisnaCumleleri(`MADDE 5 – ${uzun} Özel hükümler saklıdır.`).map((x) => x.alinti)).toEqual(["Özel hükümler saklıdır."]);
  });

  test("tek_satirda_cok_cumle_de_dogrusaldir", () => {
    // Satır sonu olmayan metinde her cümle metnin sonuna kadar taranırsa süre karesel büyür.
    for (const parca of ["Kurul karar verir. ", "Kurul (1) sayılı listeyi yazar. "]) {
      const metin = `MADDE 5 – ${parca.repeat(Math.ceil(1_500_000 / parca.length))}`;
      const t = performance.now();
      istisnaCumleleri(metin);
      expect(performance.now() - t, parca).toBeLessThan(4_000);
    }
  });

  test("sure_uzunlukla_dogrusaldir", () => {
    for (const parca of ["ancak ", "(", "(Ek: 1/1/2020 ", "a) b. ", "hariç; ancak\n", "(1) A.\n", "dışında başka ", "Madde 5 – ", "1. "]) {
      const metin = `MADDE 5 – ${parca.repeat(Math.ceil(300_000 / parca.length))}`;
      const t = performance.now();
      istisnaCumleleri(metin);
      expect(performance.now() - t, parca).toBeLessThan(2_000);
    }
  });
});
