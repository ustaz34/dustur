// `karsi_tez_tara` yanıtının sabit cümleleri: kapsam ve söylenemeyen (karşı görüş planı, Görev 6). Düz Node, ağ yok.
import { describe, expect, test } from "vitest";

import { KarsiTezGirdisi } from "../../src/araclar/karsi-tez";
import { MevzuatAraGirdisi } from "../../src/araclar/mevzuat";
import { BEKCI_RETLERI } from "../../src/bekci-reddi";
import { KararAraGirdisi } from "../../src/federasyon";
import type { ArsivSonu } from "../../src/karsi-tez/aday";
import type { GrupImleri } from "../../src/karsi-tez/grupla";
import { kapsamCumleleri, konuYolu, nedenYaz, sonrakiAdim, soylenemeyenCumleleri, type KapsamDurumu, type ListeDurumu } from "../../src/karsi-tez/metinler";
import { KarsiTezSonucu, SEBEPLER } from "../../src/tipler";
import { yasakSozBul } from "../yardimci/yasak-sozler";

/** Arşivin sonu; yalnız gün verilirse sınırdan yeni karar yoktur. */
const son = (enYeni: string, sinir = enYeni, sonrasi = 0): ArsivSonu => ({ sinir, enYeni, sonrasi });
const DURUM: KapsamDurumu = {
  kararlarIstendi: true,
  konuVar: true,
  yalnizMadde: false,
  sorulanMahkeme: null,
  kararAraSuzgeci: null,
  mahkemeler: [["Yargıtay", 11], ["Anayasa Mahkemesi", 5]],
  sicakAday: 12,
  sicakElenen: 0,
  sicakDustu: null,
  elenen: 0,
  gosterilmeyen: null,
  anaBos: null,
  dislamaVar: false,
  tekSoz: false,
  konuTirnakli: false,
  konuKisa: false,
  kisaKonu: null,
  canliToplam: 85,
  canliDonem: { bas: "2026-09-01", bit: "2027-03-01", sonAltiAy: true },
  canliEksik: null,
  canliKunye: 85,
  mahkemeKunyeleri: null,
  canliDustu: null,
  arsivAramasi: false,
  arsivAramasiDustu: null,
  arsivDonemi: null,
  aranmayan: null,
  danistayArsivi: null,
  kuyrukEksik: false,
  sogukSonTarih: { yargitay: son("2021-11-02"), danistay: son("2026-03-11") },
  sonTarihDustu: { yargitay: null, danistay: null },
  sogukEslesen: 7,
  sogukElenen: 0,
  sogukDustu: null,
  liste: null,
  dagilimdaBaskaTur: false,
  dagilimIstendi: true,
  metinSiniri: false,
  tekTur: false,
  gosterilen: true,
  yerVar: true,
  nedenliVar: true,
  turSayisi: 3,
  sonucuOkunan: 14,
  okunamayan: 2,
  kesikOzet: false,
  karmaVar: false,
  ilkDerece: 0,
  istisnaBakildi: false,
};
const kapsam = (ek: Partial<KapsamDurumu> = {}): string => kapsamCumleleri({ ...DURUM, ...ek }).join("\n");
const soylenemeyen = (ek: Partial<KapsamDurumu> = {}): string => soylenemeyenCumleleri({ ...DURUM, ...ek }).join("\n");
const TEK_TUR = { tekTur: true, turSayisi: 1, sonucuOkunan: 5, okunamayan: 39 } as const;
const SIFIR = { sicakAday: 0, canliToplam: 0, canliKunye: 0, sogukEslesen: 0 } as const;
const AYM = { mahkemeler: [["Anayasa Mahkemesi", 20]] } as const;
/** Arşivin dönemine giden arama düştü. */
const arsivDustu = (neden: string) => ({ arsivAramasi: true, arsivAramasiDustu: neden });
/** Arşivin dönemi ayrıca arandı. */
const ARANDI = { arsivAramasi: true, arsivDonemi: { mahkemeler: "Yargıtay ve Danıştay", bas: null, bit: "2021-11-02", toplam: 85, kunye: 85, enEski: "2019-03-04", kesik: false, atlanan: 0 } } as const;
const ALINAN = " Kaynak 85 karar bildirdi, 85 künye alındı (en eskisi 4 Mart 2019).";
/** Arşivin döneminde kaynağın bildirdiği kararların yalnız en yenileri geldi. */
const ARSIVDE_KESIK = { ...ARANDI, arsivDonemi: { ...ARANDI.arsivDonemi, toplam: 900, kunye: 100, kesik: true } } as const;
/** Yeni aramada öyle; `arsivde`: o arama arşivin günlerine de baktı. */
const YENIDE_KESIK = (arsivde: boolean) => ({ canliToplam: 900, canliEksik: { kunye: 100, enEski: "2027-01-20", kesik: true, atlanan: 0, arsivde } });
/** İki mahkemenin canlı künyeleri; metinlerinin hepsi arşivde. */
const kunyeleri = (yargitay: number, danistay: number) => ({ Yargıtay: { kunye: yargitay, arsivde: yargitay, elenen: 0, listelenen: 0 }, Danıştay: { kunye: danistay, arsivde: danistay, elenen: 0, listelenen: 0 } });
/** Cümlenin önerdiği `karar_ara` çağrısı: «(tarih_bas: 2021-01-01, …, alan: ["idare"])». */
const onerilenCagri = (soz: string): Record<string, unknown> =>
  Object.fromEntries([.../\((tarih_bas: [^)]*)\)/.exec(soz)![1]!.matchAll(/(\w+): (\[[^\]]*\]|"[^"]*"|[^,]+)/g)].map(([, ad, deger]) => [ad!, /^\d+$|^["[]/.test(deger!) ? JSON.parse(deger!) : deger!]));
/** Maddeyi anan kararların listesinden 9 aday; arşivin dönemi bu yüzden canlı kaynakta aranmadı. */
const LISTE: ListeDurumu = {
  maddeler: [], anilmayan: [], okunamayan: [], sonucsuz: [], usul: [], suzgecli: false, yalnizAym: false, toplam: 11, bakilan: 10, aday: 9, canlida: 0, okunan: 9, sinir: { turBasina: 5, ust: 3, toplam: 30 }, eksik: [], disarida: [], sayilmayan: null, dustu: null,
  aramaYerine: true,
};
const listeli = (ek: Partial<ListeDurumu> = {}): Partial<KapsamDurumu> => ({ konuVar: false, yalnizMadde: true, liste: { ...LISTE, ...ek } });
const LISTE_DUSTU: Partial<ListeDurumu> = { toplam: 0, bakilan: 0, aday: 0, okunan: 0, dustu: "zaman_asimi", aramaYerine: false };
const LISTE_BOS: Partial<ListeDurumu> = { ...LISTE_DUSTU, dustu: null };
/** Kararlar sayılmış, hiçbirinin sonucu okunamamış. */
const LISTE_SONUCSUZ: Partial<ListeDurumu> = { ...LISTE_BOS, toplam: 6 };
const YALNIZ_ARAMA = "Madde listesinden karar gelmedi: bu yanıttaki kararlar yalnız aramalardan geldi.";
/** Canlı arama düştü, arşivin dönemi ayrıca aranmadı: soğukta aranacak künye yok. */
const CANLI_DUSTU = { canliToplam: null, canliKunye: 0, canliDustu: "zaman_asimi", sogukEslesen: 0 } as const;

describe("kapsamCumleleri", () => {
  test("tek_tur_varsa_farkli_sonuc_bulunamadi_der", () => {
    // Cümle bütünüyle sabittir: yanına kesin söz eklenirse burada görünür.
    expect(kapsamCumleleri({ ...DURUM, ...TEK_TUR })[0]).toBe("Bu kapsamda farklı sonuç bulunamadı: sonucu okunan 5 kararın hepsi aynı türde (sonucu okunamayan karar: 39).");
    expect(kapsam()).not.toContain("farklı sonuç bulunamadı");
  });

  test("tek_karar_ya_da_okunamayanlar_farkli_sonuc_yok_diye_yazilmaz", () => {
    const tek = kapsamCumleleri({ ...DURUM, turSayisi: 1, sonucuOkunan: 1, okunamayan: 39 });
    expect(tek[0]).toBe("Yalnız 1 kararın sonucu okundu, sonuçlar karşılaştırılamadı (sonucu okunamayan karar: 39).");
    const hic = kapsamCumleleri({ ...DURUM, turSayisi: 0, sonucuOkunan: 0, okunamayan: 4 });
    expect(hic[0]).toBe("Sayılan 4 kararın hiçbirinin sonucu okunamadı; sonuçlar karşılaştırılamadı."); // payda elenenleri saymaz: «metni okunan» denmez
    for (const l of [tek, hic]) expect(l.join("\n")).not.toContain("farklı sonuç bulunamadı");
  });

  test("soguk_metinde_konu_aranmadigi_yazar", () => {
    for (const ek of [{}, SIFIR, { konuVar: false, yalnizMadde: true }]) expect(kapsam(ek)).toContain("Soğuk arşivin metninde arama yapılmaz");
    expect(kapsam()).toContain("7 karar");
  });

  test("aym_yalniz_sicaktan_yazar", () => {
    for (const ek of [{}, SIFIR, { canliDustu: "http_500", canliToplam: null }]) expect(kapsam(ek)).toMatch(/Anayasa Mahkemesi kararları yalnız sıcak arşivden/);
  });

  test("son_iki_ay_eksik_yazar", () => {
    for (const ek of [{}, SIFIR, { canliDustu: "zaman_asimi", canliToplam: null }]) expect(kapsam(ek)).toContain("Son iki ayın kararları kaynakta eksik yayımlanmış olabilir");
  });

  test("arsivin_en_yeni_yargitay_ve_danistay_tarihini_yazar", () => {
    expect(kapsam()).toMatch(/Yargıtay kararı 2 Kasım 2021.*Danıştay kararı 11 Mart 2026 tarihlidir/);
    // Tarihler koddan değil girdiden gelir.
    const baska = kapsam({ yerVar: false, canliDonem: null, sogukSonTarih: { yargitay: son("2027-01-05"), danistay: son("2027-02-28") } });
    expect(baska).toContain("5 Ocak 2027");
    expect(baska).toContain("28 Şubat 2027");
    expect(baska).not.toMatch(/2021|2026/);
  });

  test("sinirdan_sonra_az_karar_varsa_gunu_ve_sayisi_yazar", () => {
    const cumle = (yargitay: ArsivSonu | null, danistay: ArsivSonu | null): string => kapsamCumleleri({ ...DURUM, sogukSonTarih: { yargitay, danistay } }).find((c) => c.startsWith("Soğuk arşivde "))!;
    const SON = "; daha yeni kararın metni yalnız sıcak arşivden ya da tek bir canlı istekle okunabilir.";
    const KUYRUK = son("2026-03-11", "2025-12-16", 77);
    const DANISTAY = "Danıştay arşivinde 16 Aralık 2025 tarihinden sonra yalnız 77 karar vardır";
    expect(cumle(son("2021-11-02"), KUYRUK)).toBe(`Soğuk arşivde en yeni Yargıtay kararı 2 Kasım 2021, en yeni Danıştay kararı 11 Mart 2026 tarihlidir (${DANISTAY})${SON}`);
    expect(cumle(null, KUYRUK)).toBe(`Soğuk arşivde yüklü Yargıtay kararı yok, en yeni Danıştay kararı 11 Mart 2026 tarihlidir (${DANISTAY})${SON}`);
    expect(cumle(son("2021-11-02", "2021-11-01", 40), KUYRUK)).toContain(`tarihlidir (Yargıtay arşivinde 1 Kasım 2021 tarihinden sonra yalnız 40 karar vardır, ${DANISTAY});`);
    expect(cumle(son("2021-11-02"), son("2026-03-11"))).toBe(`Soğuk arşivde en yeni Yargıtay kararı 2 Kasım 2021, en yeni Danıştay kararı 11 Mart 2026 tarihlidir${SON}`);
  });

  test("sinirdan_sonraki_kararlara_bakilmadiysa_arsive_eksik_bakildi_der", () => {
    expect(soylenemeyen({ ...ARANDI, kuyrukEksik: true })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    expect(soylenemeyen(ARANDI)).not.toContain("Arşive");
  });

  test("arsivde_karar_olmamasi_ile_tarihin_okunamamasi_ayridir", () => {
    const cumle = (yargitay: string | null, danistay: string | null, dustu: KapsamDurumu["sonTarihDustu"] = { yargitay: null, danistay: null }) =>
      kapsamCumleleri({ ...DURUM, sogukSonTarih: { yargitay: yargitay === null ? null : son(yargitay), danistay: danistay === null ? null : son(danistay) }, sonTarihDustu: dustu }).filter((c) => /sıcak arşivden ya da tek bir canlı/.test(c));
    expect(cumle(null, "2026-03-11")).toEqual(["Soğuk arşivde yüklü Yargıtay kararı yok, en yeni Danıştay kararı 11 Mart 2026 tarihlidir; daha yeni kararın metni yalnız sıcak arşivden ya da tek bir canlı istekle okunabilir."]);
    expect(cumle(null, "2026-03-11", { yargitay: "zaman_asimi", danistay: null })[0]).toMatch(/^Soğuk arşivde en yeni Yargıtay kararının tarihi okunamadı \(süre doldu\), en yeni Danıştay kararı 11 Mart 2026 tarihlidir;/);
    expect(cumle(null, null, { yargitay: "okuma_kotasi", danistay: "okuma_kotasi" })[0]).not.toContain("yüklü");
    // Biri okunamadıysa arşiv boş sayılmaz: «daha yeni kararın» sözü kalır.
    expect(cumle(null, null, { yargitay: null, danistay: "okuma_kotasi" })).toEqual(["Soğuk arşivde yüklü Yargıtay kararı yok, en yeni Danıştay kararının tarihi okunamadı (arşivin okuma kotası doldu); daha yeni kararın metni yalnız sıcak arşivden ya da tek bir canlı istekle okunabilir."]);
    expect(cumle(null, null)).toEqual(["Soğuk arşivde yüklü Yargıtay kararı yok, yüklü Danıştay kararı yok; karar metni yalnız sıcak arşivden ya da tek bir canlı istekle okunabilir."]);
  });

  test("arsiv_donemi_aranamadiysa_eksik_yazar_aday_cikmadi_demez", () => {
    for (const [kod, soz] of [["son_tarih_okunamadi", "arşivin son karar tarihi okunamadı"], ["sure_kalmadi", "süre kalmadı"], ["mahkeme_belirsiz", "daire adından hangi mahkemenin arşivine bakılacağı anlaşılamadı"]] as const) {
      const c = kapsam({ ...SIFIR, ...arsivDustu(kod), ...(kod === "son_tarih_okunamadi" ? { sonTarihDustu: { yargitay: DUSTU, danistay: null } } : {}) });
      expect(c).toContain(`Soğuk arşivin kapsadığı dönem için canlı arama yapılamadı (${soz}); o dönemin kararları eksik olabilir.`);
      expect(c).not.toMatch(/Aday karar çıkmadı|2–4 sözcük|ayrıca arandı|bu soruda 0 karar/);
      expect(c).toContain("canlı aramadan künye gelmediği için bu soruda soğuk arşive bakılamadı");
      expect(soylenemeyen({ ...SIFIR, ...arsivDustu(kod) })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde ilgili karar olmadığını göstermez.");
      // Yeni aramanın künyeleri arandıysa sayısı yazar.
      expect(kapsam(arsivDustu(kod))).toContain("(bu soruda 7 karar)");
    }
    expect(kapsam()).not.toMatch(/kapsadığı dönem/);
  });

  test("birkac_saniye_sonra_yeniden_sorun_yalniz_soguk_d1in_suresi_dolunca_yazar", () => {
    const SOZ = /birkaç saniye sonra yeniden sorun/gi;
    const sonTarih = (yargitay: string | null, danistay: string | null) => ({ ...SIFIR, ...arsivDustu("son_tarih_okunamadi"), sogukSonTarih: { yargitay: null, danistay: null }, sonTarihDustu: { yargitay, danistay } });
    // Süresi dolan okuma arkada sürer ve D1'i uyandırır: sonraki soru yanıt bulur.
    for (const d of [sonTarih("zaman_asimi", null), sonTarih("zaman_asimi", "zaman_asimi")])
      expect(kapsam(d)).toContain("(arşivin son karar tarihi okunamadı); o dönemin kararları eksik olabilir: birkaç saniye sonra yeniden sorun.");
    expect(kapsam({ sogukEslesen: 0, sogukDustu: "zaman_asimi" })).toContain("bu soruda künye eşlemesi yapılamadı (süre doldu), o kararlar arşivde olabilir: birkaç saniye sonra yeniden sorun.");
    expect(kapsam({ sogukEslesen: 3, sogukDustu: "zaman_asimi" })).toContain("künyelerin bir bölümü eşlenemedi (süre doldu), onlar arşivde olabilir: birkaç saniye sonra yeniden sorun.");
    expect(kapsam({ ...SIFIR, sicakDustu: "http_500", sogukDustu: "zaman_asimi" })).toContain("arşivdeki kararlar bu yanıtta yok. Birkaç saniye sonra yeniden sorun.");
    expect(kapsam({ sogukEslesen: 0, sicakDustu: "http_500", sogukDustu: "zaman_asimi" })).toContain("sıcak arşivden 12 aday karar geldi. Birkaç saniye sonra yeniden sorun.");
    // Dolan okuma kotası da hata veren D1 de birkaç saniyede düzelmeyebilir.
    for (const kod of ["okuma_kotasi", "beklenmeyen", "http_500"])
      for (const d of [sonTarih(kod, kod), sonTarih(kod, null), sonTarih("zaman_asimi", kod), { sogukEslesen: 0, sogukDustu: kod }, { sogukEslesen: 3, sogukDustu: kod }, { ...SIFIR, sicakDustu: "zaman_asimi", sogukDustu: kod }])
        expect(kapsam(d), JSON.stringify(d)).not.toMatch(SOZ);
    expect(kapsam()).not.toMatch(SOZ);
  });

  test("elenen_karar_sayisi_ve_nedeniyle_yazar_aday_cikmadi_denmez", () => {
    const OKUNAN_YOK = { turSayisi: 0, sonucuOkunan: 0, okunamayan: 0 } as const;
    const MADDE = { konuVar: false, yalnizMadde: true } as const;
    const hepsi = { ...SIFIR, ...OKUNAN_YOK, sicakAday: 3, sicakElenen: 3, elenen: 3 };
    const m = kapsam({ ...hepsi, ...MADDE });
    expect(m).toContain("(sıcak arşiv) 3 aday karar geldi, 3 tanesi sayılmadı.");
    expect(m).toMatch(/Metni okunan 3 kararın hiçbiri sayılmadı: istenen madde metinde kendi kanunuyla birlikte okunamadı\. .*konu alanına.*2–4 sözcük/);
    expect(m).not.toMatch(/Aday karar çıkmadı|0 aday/);
    const k = kapsam(hepsi);
    expect(k).toMatch(/Metni okunan 3 kararın hiçbiri sayılmadı: metinde konunun bütün sözcükleri bir arada geçmiyor\. .*2–4 sözcükle/);
    expect(k).not.toContain("Aday karar çıkmadı");
    expect(kapsam({ ...hepsi, dislamaVar: true })).toContain("bütün sözcükleri bir arada geçmiyor ya da dışlanan sözcük geçiyor.");
    expect(kapsam({ ...hepsi, tekSoz: true })).toContain("Metni okunan 3 kararın hiçbiri sayılmadı: konu metinde geçmiyor.");
    expect(kapsam({ ...hepsi, tekSoz: true, dislamaVar: true })).toContain("sayılmadı: konu metinde geçmiyor ya da dışlanan sözcük geçiyor.");
    // Canlı kaynak karar buldu ya da bir kol düştü: boşluk konunun yazımına bağlanmaz.
    for (const ek of [{ canliToplam: 40, canliKunye: 40 }, { sicakDustu: "zaman_asimi" }, arsivDustu("sure_kalmadi"), { ...ARANDI, canliKunye: 2 }]) expect(kapsam({ ...hepsi, ...ek }), JSON.stringify(ek)).not.toMatch(/2–4 sözcük/);
    // Canlıdan gelip okunanların hepsi elendi: uzun konunun sözcükleri bir arada geçmemiştir, kısası önerilir. Maddede konu yazılmamıştır.
    const canlidan = { ...hepsi, canliToplam: 40, canliKunye: 40, sicakAday: 0, sicakElenen: 0, sogukEslesen: 3, sogukElenen: 3 };
    expect(kapsam(canlidan)).toMatch(/Metni okunan 3 kararın hiçbiri sayılmadı: .* bir arada geçmiyor\. .*2–4 sözcükle/);
    expect(kapsam({ ...canlidan, ...MADDE })).not.toMatch(/2–4 sözcük/);
    // Bir bölümü elendiyse «hiçbiri» denmez.
    const bir = kapsam({ sicakElenen: 5, elenen: 6 });
    expect(bir).toContain("(sıcak arşiv) 12 aday karar geldi, 5 tanesi sayılmadı.");
    expect(bir).toContain("Metni okunan 6 karar sayılmadı: metinde konunun bütün sözcükleri bir arada geçmiyor.");
    expect(kapsam({ ...hepsi, ilkDerece: 1 })).toContain("Metni okunan 3 karar sayılmadı"); // ilk derece kararı ayrıca sayıldı
    expect(kapsam({ sicakElenen: 5, elenen: 5, sicakDustu: "zaman_asimi" })).toMatch(/12 aday karar geldi, 5 tanesi sayılmadı; aramanın bir bölümü yapılamadı/);
    expect(kapsam({ sicakElenen: 5, elenen: 5, sicakDustu: "zaman_asimi", sogukEslesen: 0, sogukDustu: "zaman_asimi" })).toContain("sıcak arşivden 12 aday karar geldi, 5 tanesi sayılmadı.");
    expect(kapsam()).not.toContain("sayılmadı");
    // Arşivden sayılan karar yoksa «başka» denmez, ama arşive hiç bakılamamış da değildir.
    const ILGILI = "Arşive eksik bakıldığı için bu yanıt, arşivde ilgili karar olmadığını göstermez.";
    expect(soylenemeyen({ ...hepsi, sicakDustu: "zaman_asimi", sogukDustu: "zaman_asimi" })).toContain(ILGILI);
    const eksik = arsivDustu("sure_kalmadi");
    expect(soylenemeyen({ ...eksik, sicakAday: 0, sogukEslesen: 2, sogukElenen: 2, elenen: 2 })).toContain(ILGILI); // sayılanlar canlıdan okundu
    expect(soylenemeyen({ ...eksik, sicakAday: 1, sicakElenen: 1, sogukEslesen: 1, sogukElenen: 1, elenen: 1 })).toContain(ILGILI); // iki koldaki tek karar
    expect(soylenemeyen({ ...eksik, ...OKUNAN_YOK })).toContain(ILGILI); // gelenlerin metni okunamadı
    expect(soylenemeyen({ ...eksik, sicakAday: 0, sogukEslesen: 3, sogukElenen: 2, elenen: 2 })).toContain("arşivde başka karar olmadığını göstermez");
  });

  test("bekcinin_reddi_kaynagin_hiz_sinirindan_ve_dolan_sureden_ayri_yazar", () => {
    const cumle = (canliDustu: string, ek: Partial<KapsamDurumu> = {}) => kapsamCumleleri({ ...DURUM, ...CANLI_DUSTU, canliDustu, ...ek }).filter((c) => /^Canlı arama (?!yalnız)|kapsadığı dönem/.test(c));
    const ONERI = " Son altı ay (1 Eylül 2026 – 1 Mart 2027) için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2026-09-01, tarih_bit: 2027-03-01, boyut: 100).";
    const REDDEDILDI = `Canlı arama yapılamadı (kaynağın ortak istek sınırı dolu); yeni kararlar ve soğuk arşivdekiler eksik olabilir.${ONERI}`;
    for (const kod of ["jeton_yok", "kuyruk_dolu"]) {
      expect(cumle(kod)).toEqual([REDDEDILDI]);
      expect(cumle(kod, arsivDustu(kod))).toEqual([REDDEDILDI]); // ikisi aynı nedenle düştüyse tek cümle
    }
    expect(cumle("hiz_siniri")).toEqual(["Canlı arama sonuç vermedi (kaynağın hız sınırı); yeni kararlar ve soğuk arşivdekiler eksik olabilir."]);
    expect(cumle("zaman_asimi")).toEqual([`Canlı arama sonuç vermedi (süre doldu); yeni kararlar ve soğuk arşivdekiler eksik olabilir.${ONERI}`]);
    // `karar_ara` da aynı engele takılacaksa önerilmez.
    for (const kod of ["hiz_siniri", "kaynak_aktif_degil", "tarih_gelecekte", "daire_belirsiz"]) expect(cumle(kod).join(" "), kod).not.toContain("karar_ara");
  });

  test("kapinin_kendi_hatasi_kaynagin_yaniti_gibi_yazilmaz", () => {
    const cumleler = kapsamCumleleri({ ...DURUM, ...CANLI_DUSTU, canliDustu: "kapi_hatasi" }).join("\n");
    expect(cumleler).toContain("Canlı arama yapılamadı (kapının kendi hatası, kaynağın değil); yeni kararlar ve soğuk arşivdekiler eksik olabilir.");
    expect(cumleler).not.toContain("çözülemedi");
    expect(cumleler).not.toContain("karar_ara"); // o da aynı bekçiden geçer
  });

  test("yeni_kararlar_aranamadiysa_acikca_yazar_ve_nasil_aranacagini_soyler", () => {
    // Arşivin dönemi arandı, kovada ikinci jeton yoktu: «yeni karar yok» diye okunacak söz kalmaz.
    for (const kod of ["jeton_yok", "kuyruk_dolu"]) {
      const ek = { ...CANLI_DUSTU, ...ARANDI, canliDustu: kod, canliKunye: 7, sogukEslesen: 7 };
      expect(kapsamCumleleri({ ...DURUM, ...ek })).toContain("Yeni kararların canlı araması yapılamadı (kaynağın ortak istek sınırı dolu): son altı ay (1 Eylül 2026 – 1 Mart 2027) şimdi aranamadı, o dönemde karar olabilir; onlar için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2026-09-01, tarih_bit: 2027-03-01, boyut: 100).");
      expect(soylenemeyenCumleleri({ ...DURUM, ...ek })).toContain("Son altı ay (1 Eylül 2026 – 1 Mart 2027) canlı kaynakta aranamadığı için bu yanıt, o dönemde yeni karar olmadığını göstermez.");
      expect(soylenemeyen(ek)).not.toContain("Arşive"); // arşivin dönemine bakıldı
      expect(kapsam(ek)).not.toMatch(/Canlı kaynak .* karar bildirdi|Aday karar çıkmadı|\b0 karar/);
    }
    // Yıllar verildiyse «son altı ay» denmez; yalnız madde sorulduysa konunun yerine ne yazılacağı söylenir.
    const yilli = { ...CANLI_DUSTU, ...ARANDI, canliDustu: "jeton_yok", canliDonem: { bas: "2021-11-03", bit: "2024-12-31" } };
    expect(kapsam(yilli)).toContain("(kaynağın ortak istek sınırı dolu): 3 Kasım 2021 – 31 Aralık 2024 dönemi şimdi aranamadı, o dönemde karar olabilir; onlar için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2021-11-03, tarih_bit: 2024-12-31, boyut: 100).");
    expect(kapsam({ ...yilli, konuVar: false, yalnizMadde: true })).toContain("karar_ara aracına kanunun adıyla madde numarasını ve tarih aralığını yazın (");
    expect(soylenemeyen()).not.toContain("aranamadığı için");
  });

  test("aranan_mahkemeleri_ve_gunleri_yazar", () => {
    const TEMEL = "Soğuk arşivin kapsadığı dönem canlı kaynakta ayrıca arandı (Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar).";
    expect(kapsam(ARANDI)).toContain(TEMEL);
    expect(kapsam({ ...ARANDI, arsivDonemi: { ...ARANDI.arsivDonemi, mahkemeler: "Yargıtay", bas: "2015-01-01" } })).toContain("ayrıca arandı (Yargıtay, 1 Ocak 2015 – 2 Kasım 2021 dönemi).");
    // Aranmayan ara dönem ve Danıştay arşivinin oraya düşen bölümü.
    const ek = { ...ARANDI, aranmayan: { bas: "2021-11-03", bit: "2026-08-31" }, danistayArsivi: "2026-03-11" };
    expect(kapsam(ek)).toContain(`${TEMEL}${ALINAN} 3 Kasım 2021 – 31 Ağustos 2026 dönemi aranmadı: yil_bas ve yil_bit ile sorun. 11 Mart 2026 tarihine kadarki Danıştay kararları için daire alanına Danıştay yazın; sonrası arşivde yoktur.`);
    // Sınır gününden yeni karar varsa «yoktur» denmez: en yeni kararın günü de yanıtta yazar.
    const seyrek = kapsam({ ...ek, danistayArsivi: "2025-12-16", sogukSonTarih: { yargitay: son("2021-11-02"), danistay: son("2026-03-11", "2025-12-16", 77) } });
    expect(seyrek).toContain("16 Aralık 2025 tarihine kadarki Danıştay kararları için daire alanına Danıştay yazın; sonrası arşivde çok azdır.");
    expect(seyrek).toContain("en yeni Danıştay kararı 11 Mart 2026 tarihlidir (Danıştay arşivinde 16 Aralık 2025 tarihinden sonra yalnız 77 karar vardır);");
    expect(soylenemeyen(ek)).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    expect(kapsam({ ...ARANDI, danistayArsivi: "2026-03-11" })).toContain(`${TEMEL}${ALINAN} 11 Mart 2026 tarihine kadarki Danıştay kararları`);
    expect(soylenemeyen({ ...ARANDI, aranmayan: ek.aranmayan })).not.toContain("Arşive");
  });

  test("arsiv_doneminde_kac_kunye_geldigini_ve_en_eski_gunu_yazar", () => {
    const EKSIK = "Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.";
    const cumle = (ek: Partial<KapsamDurumu>): string => kapsamCumleleri({ ...DURUM, ...ek }).find((c) => c.includes("ayrıca arandı"))!;
    const arsivde = (ek: object) => ({ ...ARANDI, arsivDonemi: { ...ARANDI.arsivDonemi, ...ek } });
    const TEMEL = "Soğuk arşivin kapsadığı dönem canlı kaynakta ayrıca arandı (Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar).";
    expect(cumle(ARANDI)).toBe(`${TEMEL}${ALINAN}`);
    expect(cumle(arsivde({ toplam: 0, kunye: 0, enEski: null }))).toBe(`${TEMEL} Kaynak karar bildirmedi.`);
    expect(cumle(arsivde({ enEski: null }))).toBe(`${TEMEL} Kaynak 85 karar bildirdi, 85 künye alındı.`); // günü okunan künye yok
    for (const ek of [ARANDI, arsivde({ toplam: 0, kunye: 0, enEski: null })]) expect(soylenemeyen(ek)).not.toContain("Arşive");
    // Kaynağın bildirdiği kararların bir bölümü gelmedi: «dönem arandı» sözü bütün arşive bakılmış gibi kalmaz.
    expect(cumle(ARSIVDE_KESIK)).toMatch(/^.* Arşive eksik bakıldı: kaynak 900 karar bildirdi, yalnız en yeni 100 künye alındı \(4 Mart 2019 – 2 Kasım 2021 dönemi\), daha eskilerine bakılmadı\. 2018 ve öncesi için /);
    expect(cumle(arsivde({ toplam: 900, kesik: true, enEski: "2021-11-02" }))).toContain("yalnız en yeni 85 künye alındı (2 Kasım 2021 günü), daha eskilerine bakılmadı."); // geniş konuda hepsi tek günden gelebilir
    expect(cumle(arsivde({ toplam: 900, kesik: true, enEski: null }))).toBe(`${TEMEL} Arşive eksik bakıldı: kaynak 900 karar bildirdi, yalnız en yeni 85 künye alındı, daha eskilerine bakılmadı.`); // günü bilinmeyenin yılı önerilmez
    expect(soylenemeyenCumleleri({ ...DURUM, ...ARSIVDE_KESIK })).toContain(EKSIK);
  });

  test("kunyesi_okunamayan_karar_daha_eskisi_var_sayilmaz", () => {
    // Adaptör künyesi kurulamayan öğeyi atlar, toplam onu sayar: gelmeyen karar daha eski değildir.
    const atlandi = { ...ARANDI, arsivDonemi: { ...ARANDI.arsivDonemi, toplam: 86, atlanan: 1 } };
    const c = kapsam(atlandi);
    expect(c).toContain("Kaynak 86 karar bildirdi, 85 künye alındı (en eskisi 4 Mart 2019); 1 kararın künyesi okunamadı.");
    expect(c).not.toMatch(/en yeni \d+ künye|daha eski|eksik bakıldı|yil_bit alanına/);
    const yenide = kapsam({ canliToplam: 86, canliEksik: { kunye: 85, enEski: "2027-01-20", kesik: false, atlanan: 1, arsivde: true } });
    expect(yenide).toContain("için 86 karar bildirdi; bu, kaynağın kendi toplamıdır, okunan karar sayısı değildir. 1 kararın künyesi okunamadı.");
    expect(yenide).not.toMatch(/en yeni \d+ künye|daha eski|eksik bakıldı|yil_bit alanına/);
    // Bakılamayan karar yok sayılmaz.
    expect(soylenemeyen(atlandi)).toContain("Arşive eksik bakıldığı için");
    expect(soylenemeyen(ARANDI)).not.toContain("Arşive");
  });

  test("daha_eski_kararlarin_yolu_ayni_kunyeleri_getirmez", () => {
    // Kaynak hep en yeni 100 künyeyi verir: en eski künyenin yılını yeniden sormak aynı künyeleri getirir.
    const yol = (enEski: string, bas: string | null, ek: Partial<KapsamDurumu> = {}): string =>
      /daha eskilerine bakılmadı\. (.*?\))\./.exec(kapsam({ ...ARSIVDE_KESIK, arsivDonemi: { ...ARSIVDE_KESIK.arsivDonemi, enEski, bas }, ...ek }))?.[1] ?? "";
    const YIL_ICI = "20 Ekim 2021 ve öncesindeki 2021 kararları için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2021-01-01, tarih_bit: 2021-10-20, boyut: 100)";
    expect(yol("2021-10-20", null)).toBe(`2020 ve öncesi için yil_bit alanına 2020 yazın; ${YIL_ICI}`);
    expect(yol("2021-10-20", "2020-01-01")).toBe(`2020 ve öncesi için yil_bit alanına 2020 yazın; ${YIL_ICI}`);
    // Sorulan yılların öncesi önerilmez; yıl içinin aralığı sorulan günden başlar.
    expect(yol("2021-10-20", "2021-01-01")).toBe(YIL_ICI);
    expect(yol("2021-10-20", "2021-06-15")).toContain("(tarih_bas: 2021-06-15, tarih_bit: 2021-10-20, boyut: 100)");
    expect(yol("1900-05-05", null)).toMatch(/^5 Mayıs 1900 ve öncesindeki 1900/); // araç 1900'den eski yıl almaz
    expect(yol("2021-10-20", null, { konuVar: false, yalnizMadde: true })).toContain("karar_ara aracına kanunun adıyla madde numarasını ve tarih aralığını yazın (");
    // Yazılan değerleri iki araç da kabul eder: `karar_ara` iki tarihi birlikte ister.
    const yil = /yil_bit alanına (\d+) yazın/.exec(yol("2021-10-20", null))![1];
    expect(KarsiTezGirdisi.safeParse({ konu: "tahliye taahhüdü", yil_bit: Number(yil) }).success).toBe(true);
    const { tarih_bit } = onerilenCagri(yol("2021-10-20", null));
    expect(KararAraGirdisi.safeParse({ metin: "tahliye taahhüdü", tarih_bit }).success).toBe(false);
  });

  test("karar_ara_onerisi_yuz_sonuc_ister_ve_sorunun_mahkemesini_tasir", () => {
    // Varsayılan 10 sonuç, en eski günün zaten alınmış künyelerini getirirdi.
    const kesik = { ...ARSIVDE_KESIK, arsivDonemi: { ...ARSIVDE_KESIK.arsivDonemi, enEski: "2021-10-20" } };
    const yeni = { canliToplam: null, canliDustu: "jeton_yok", ...ARANDI };
    const GUNLER = { tarih_bas: "2021-01-01", tarih_bit: "2021-10-20", boyut: 100 };
    const YENI_GUNLER = { tarih_bas: "2026-09-01", tarih_bit: "2027-03-01", boyut: 100 };
    for (const [durum, gunler] of [[kesik, GUNLER], [yeni, YENI_GUNLER]] as const)
      for (const [kararAraSuzgeci, ek] of [[null, {}], ['alan: ["hukuk", "ceza"]', { alan: ["hukuk", "ceza"] }], ['alan: ["idare"]', { alan: ["idare"] }], ['daire: "3. Hukuk Dairesi"', { daire: "3. Hukuk Dairesi" }]] as const) {
        const cagri = onerilenCagri(kapsam({ ...durum, kararAraSuzgeci }));
        expect(cagri, String(kararAraSuzgeci)).toEqual({ ...gunler, ...ek });
        expect(KararAraGirdisi.safeParse({ metin: "tahliye taahhüdü", ...cagri }).success, String(kararAraSuzgeci)).toBe(true);
      }
  });

  test("yeni_aramada_da_kunyelerin_bir_bolumu_gelmediyse_yazar", () => {
    const cumle = (ek: Partial<KapsamDurumu>): string => kapsamCumleleri({ ...DURUM, ...ek }).find((c) => c.startsWith("Canlı kaynak "))!;
    const TEMEL = "Canlı kaynak son altı ay (1 Eylül 2026 – 1 Mart 2027) için 900 karar bildirdi; bu, kaynağın kendi toplamıdır, okunan karar sayısı değildir.";
    const KESIK = "alnız en yeni 100 künye alındı (20 Ocak 2027 – 1 Mart 2027 dönemi), daha eskilerine bakılmadı.";
    // Yalnız yeni kararlara baktıysa arşiv eksilmez.
    expect(cumle({ ...ARANDI, ...YENIDE_KESIK(false) })).toBe(`${TEMEL} Y${KESIK}`);
    expect(soylenemeyen({ ...ARANDI, ...YENIDE_KESIK(false) })).not.toContain("Arşive");
    for (const ek of [{}, ARANDI]) {
      // Arşivin günlerine de baktıysa daha eskilerin yolu burada da yazar.
      expect(cumle({ ...ek, ...YENIDE_KESIK(true) })).toBe(`${TEMEL} Arşive eksik bakıldı: y${KESIK} 2026 ve öncesi için yil_bit alanına 2026 yazın; 20 Ocak 2027 ve öncesindeki 2027 kararları için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2027-01-01, tarih_bit: 2027-01-20, boyut: 100).`);
      expect(soylenemeyen({ ...ek, ...YENIDE_KESIK(true) })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    }
    // Yıl sorulduysa ondan öncesi önerilmez; konu yoksa neyin yazılacağı değişir.
    const yilli = { ...YENIDE_KESIK(true), canliDonem: { bas: "2027-01-01", bit: "2027-03-01" }, konuVar: false, yalnizMadde: true };
    expect(cumle(yilli)).toMatch(/daha eskilerine bakılmadı\. 20 Ocak 2027 ve öncesindeki 2027 kararları için karar_ara aracına kanunun adıyla madde numarasını ve tarih aralığını yazın \(tarih_bas: 2027-01-01, tarih_bit: 2027-01-20, boyut: 100\)\.$/);
    expect(cumle({})).not.toMatch(/en yeni \d+ künye/);
  });

  test("iki_mahkemeden_birinden_sayilan_karar_yoksa_nedenini_ve_yolunu_yazar", () => {
    const cumle = (ek: Partial<KapsamDurumu>): string[] => kapsamCumleleri({ ...DURUM, ...ek }).filter((c) => /künyesi gelmedi|kararı bildirmedi|kararı yok/.test(c));
    const yalniz = (ad: string, yargitay: number, danistay: number) => ({ mahkemeler: [[ad, 11], ["Anayasa Mahkemesi", 5]] as [string, number][], mahkemeKunyeleri: kunyeleri(yargitay, danistay) });
    const gelmedi = (ad: string): string[] => [`${ad} künyesi gelmedi: kaynaktan yalnız en yeni künyeler alındı, daha eskiler arasında olabilir; yalnız onlar için daire alanına ${ad} yazın.`];
    for (const ek of [ARSIVDE_KESIK, YENIDE_KESIK(false)]) {
      expect(cumle({ ...ek, ...yalniz("Danıştay", 0, 85) })).toEqual(gelmedi("Yargıtay"));
      expect(cumle({ ...ek, ...yalniz("Yargıtay", 85, 0) })).toEqual(gelmedi("Danıştay"));
    }
    // Künyelerin hepsi geldiyse o mahkemeyi ayrıca sormak yeni karar getirmez.
    expect(cumle({ ...ARANDI, ...yalniz("Yargıtay", 85, 0) })).toEqual(["Kaynak, aranan dönemlerde Danıştay kararı bildirmedi."]);
    // Dağılımın hemen ardındadır.
    const c = kapsamCumleleri({ ...DURUM, ...ARANDI, ...yalniz("Yargıtay", 85, 0) });
    expect(c.indexOf("Kaynak, aranan dönemlerde Danıştay kararı bildirmedi.")).toBe(c.indexOf("Sayılan 16 karar: Yargıtay 11, Anayasa Mahkemesi 5.") + 1);
    // Tek mahkeme sorulduysa, ikisi de sayıldıysa, hiçbiri sayılmadıysa (nedeni ayrıca yazar) ve künye hiç gelmediyse cümle yoktur.
    for (const ek of [{ mahkemeKunyeleri: null }, { mahkemeler: [["Yargıtay", 1], ["Danıştay", 1]] as [string, number][] }, AYM, { mahkemeler: [] }, { canliKunye: 0, mahkemeKunyeleri: kunyeleri(0, 0) }])
      expect(cumle({ ...ARSIVDE_KESIK, ...yalniz("Danıştay", 0, 85), ...ek }), JSON.stringify(ek)).toEqual([]);
  });

  test("bakilmayan_donem_varsa_kaynak_karar_bildirmedi_denmez", () => {
    const cumle = (ad: "Yargıtay" | "Danıştay", ek: Partial<KapsamDurumu>): string | undefined =>
      kapsamCumleleri({ ...DURUM, ...ARANDI, mahkemeler: [[ad === "Danıştay" ? "Yargıtay" : "Danıştay", 11]], mahkemeKunyeleri: ad === "Danıştay" ? kunyeleri(85, 0) : kunyeleri(0, 85), ...ek }).find((c) => /künyesi gelmedi|kararı bildirmedi/.test(c));
    const YOL = "; yalnız onlar için daire alanına Danıştay yazın";
    const BOSLUK = { aranmayan: { bas: "2021-11-03", bit: "2026-08-31" } };
    // İkinci arama düştü ya da jeton bulamadı: dönemi adıyla yazar. Danıştay arşivi o döneme uzanıyorsa yolu da.
    const DUSEN = { canliToplam: null, canliDonem: { bas: "2021-11-03", bit: "2023-12-31" } };
    for (const canliDustu of ["jeton_yok", "http_503", "sure_kalmadi"]) {
      expect(cumle("Danıştay", { ...DUSEN, canliDustu, danistayArsivi: "2026-03-11" }), canliDustu).toBe(`Danıştay künyesi gelmedi: 3 Kasım 2021 – 31 Aralık 2023 dönemi aranamadı${YOL}.`);
      expect(cumle("Yargıtay", { ...DUSEN, canliDustu }), canliDustu).toBe("Yargıtay künyesi gelmedi: 3 Kasım 2021 – 31 Aralık 2023 dönemi aranamadı.");
    }
    // Arşivin dönemi 503 aldı ya da hiç aranamadı.
    for (const kod of ["http_503", "jeton_yok", "son_tarih_okunamadi"]) expect(cumle("Danıştay", { ...arsivDustu(kod), arsivDonemi: null }), kod).toBe("Danıştay künyesi gelmedi: soğuk arşivin kapsadığı dönem aranamadı.");
    // Tarihsiz soruda iki aramanın arasında kalan dönem.
    expect(cumle("Danıştay", { ...BOSLUK, danistayArsivi: "2026-03-11" })).toBe(`Danıştay künyesi gelmedi: 3 Kasım 2021 – 31 Ağustos 2026 dönemi aranmadı${YOL}.`);
    expect(cumle("Yargıtay", { ...BOSLUK, danistayArsivi: "2026-03-11" })).toBe("Yargıtay künyesi gelmedi: 3 Kasım 2021 – 31 Ağustos 2026 dönemi aranmadı.");
    expect(cumle("Danıştay", { danistayArsivi: "2026-03-11" })).not.toContain("bildirmedi");
    // Künyesi okunamayan karar o mahkemenin olabilir.
    expect(cumle("Danıştay", { arsivDonemi: { ...ARANDI.arsivDonemi, atlanan: 2 }, canliEksik: { kunye: 85, enEski: null, kesik: false, atlanan: 1, arsivde: false } })).toBe("Danıştay künyesi gelmedi: 3 kararın künyesi okunamadı.");
    // Nedenler birlikte yazılır.
    expect(cumle("Danıştay", { ...ARSIVDE_KESIK, ...DUSEN, canliDustu: "jeton_yok" })).toBe(`Danıştay künyesi gelmedi: kaynaktan yalnız en yeni künyeler alındı, daha eskiler arasında olabilir; 3 Kasım 2021 – 31 Aralık 2023 dönemi aranamadı${YOL}.`);
    // Arşiv yoksa yalnız son altı ay aranır: daha eskisi de bakılmayan dönemdir.
    const ARSIVSIZ = { arsivAramasi: false, arsivDonemi: null, aranmayan: { bas: null, bit: "2026-08-31" } };
    for (const ad of ["Yargıtay", "Danıştay"] as const) expect(cumle(ad, ARSIVSIZ)).toBe(`${ad} künyesi gelmedi: 31 Ağustos 2026 tarihine kadarki dönem aranmadı.`);
    // Bakılmayan bir şey kalmadıysa yazılır.
    for (const ad of ["Yargıtay", "Danıştay"] as const) expect(cumle(ad, {})).toBe(`Kaynak, aranan dönemlerde ${ad} kararı bildirmedi.`);
  });

  test("kunyesi_gelen_mahkemeden_sayilan_yoksa_nedeni_yazar", () => {
    const cumle = (danistay: { kunye: number; arsivde: number; elenen: number; listelenen?: number }, ek: Partial<KapsamDurumu> = {}): string | undefined =>
      kapsamCumleleri({ ...DURUM, ...ARANDI, mahkemeler: [["Yargıtay", 11]], mahkemeKunyeleri: { ...kunyeleri(73, 0), Danıştay: { listelenen: 3, ...danistay } }, ...ek }).find((c) => c.startsWith("Sayılan Danıştay kararı yok"));
    const BAS = "Sayılan Danıştay kararı yok: canlı aramadan 12 Danıştay künyesi geldi ama ";
    const YOL = "yalnız onlar için daire alanına Danıştay yazın";
    const GETIR = "canli bölümünde künyesi olanları karar_getir ile okuyun";
    // Metin arşivde yoksa o mahkemeyi ayrıca sormak metni getirmez.
    expect(cumle({ kunye: 12, arsivde: 0, elenen: 0 })).toBe(`${BAS}metinleri arşivde bulunamadı; ${GETIR}.`);
    // Listelenen künyeler arasında o mahkeme yoksa okunacak künye de yoktur: o mahkeme sorulunca liste onun olur.
    for (const ek of [{}, ARSIVDE_KESIK]) expect(cumle({ kunye: 12, arsivde: 0, elenen: 0, listelenen: 0 }, ek)).toBe(`${BAS}metinleri arşivde bulunamadı; ${YOL}.`);
    // Kaynakta görülmeyen kararları kaldıysa ayrıca sormak yeni karar getirebilir.
    for (const ek of [ARSIVDE_KESIK, YENIDE_KESIK(false), { danistayArsivi: "2026-03-11", aranmayan: { bas: "2021-11-03", bit: "2026-08-31" } }]) expect(cumle({ kunye: 12, arsivde: 0, elenen: 0 }, ek)).toBe(`${BAS}metinleri arşivde bulunamadı; ${GETIR}; ${YOL}.`);
    // Metin arşivde ama okuma sınırına takıldı: yalnız o mahkeme sorulunca sınırın hepsi onundur.
    expect(cumle({ kunye: 12, arsivde: 12, elenen: 0 })).toBe(`${BAS}metinleri okunamadı; ${YOL}.`);
    expect(cumle({ kunye: 12, arsivde: 12, elenen: 12 }, { elenen: 12 })).toBe(`${BAS}metni okunanlar sayılmadı.`);
    expect(cumle({ kunye: 12, arsivde: 12, elenen: 3 }, { elenen: 3 })).toBe(`${BAS}metni okunanlar sayılmadı; ${YOL}.`); // öbürleri okunmadı
    expect(cumle({ kunye: 12, arsivde: 0, elenen: 0 }, { sogukDustu: "okuma_kotasi" })).toBe(`${BAS}arşivdeki metinleriyle eşlenemedi (arşivin okuma kotası doldu).`);
    expect(cumle({ kunye: 12, arsivde: 3, elenen: 0 }, { sogukDustu: "okuma_kotasi" })).toBe(`${BAS}arşivdeki metinleriyle eşlenemedi (arşivin okuma kotası doldu).`);
  });

  test("tek_aramanin_onerisi_istenen_doneme_gore_yazar", () => {
    // Yalnız `yil_bit` verildi ve bütünü arşivde: `karar_ara` iki tarihi birlikte ister.
    expect(kapsam({ ...CANLI_DUSTU, canliDustu: "jeton_yok", canliDonem: { bas: null, bit: "2019-12-31" } })).toContain("31 Aralık 2019 tarihine kadarki dönem için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 1900-01-01, tarih_bit: 2019-12-31, boyut: 100).");
  });

  test("sayilan_kararlarin_mahkemeleri_hep_yazar", () => {
    const c = kapsamCumleleri({ ...DURUM, ...TEK_TUR });
    expect(c[1]).toBe("Sayılan 16 karar: Yargıtay 11, Anayasa Mahkemesi 5.");
    expect(kapsam({ mahkemeler: [["Yargıtay", 1], ["Danıştay", 2], ["öbür mahkemeler", 3]] })).toContain("Sayılan 6 karar: Yargıtay 1, Danıştay 2, öbür mahkemeler 3.");
    expect(kapsam({ mahkemeler: [["Danıştay", 1]] })).toContain("Sayılan 1 karar: Danıştay 1.");
    expect(kapsam({ mahkemeler: [], sonucuOkunan: 0, okunamayan: 0, turSayisi: 0 })).not.toMatch(/Sayılan/);
  });

  test("yalniz_aym_sayildiysa_ilk_cumle_nedenini_yazar", () => {
    const ilk = (ek: Partial<KapsamDurumu>) => kapsamCumleleri({ ...DURUM, ...TEK_TUR, ...AYM, ...ek })[0];
    const BAS = "Sayılan 20 kararın hepsi Anayasa Mahkemesi'nden; Yargıtay ve Danıştay kararı sayılamadı: ";
    // Hız sınırı: ne zaman yeniden sorulacağı yazar.
    for (const kod of ["jeton_yok", "kuyruk_dolu"]) expect(ilk({ ...CANLI_DUSTU, canliDustu: kod, ...arsivDustu(kod) })).toBe(`${BAS}canlı arama yapılamadı (kaynağın ortak istek sınırı dolu); yaklaşık 45 sn sonra yeniden sorun.`);
    expect(ilk({ ...SIFIR, ...arsivDustu("jeton_yok") })).toBe(`${BAS}arşiv döneminin canlı araması yapılamadı (kaynağın ortak istek sınırı dolu); yaklaşık 45 sn sonra yeniden sorun.`);
    // Dolan süre ve kaynağın kendi sınırı kovanın dolması değildir: 45 sn denmez.
    expect(ilk({ ...CANLI_DUSTU, ...arsivDustu("hiz_siniri") })).toBe(`${BAS}yeni kararların canlı araması sonuç vermedi (süre doldu); arşiv döneminin canlı araması sonuç vermedi (kaynağın hız sınırı).`);
    // Arama yolunda: künye geldi ama metin yok, ya da hiç karar gelmedi.
    expect(ilk({ canliKunye: 12, sogukEslesen: 0 })).toBe(`${BAS}canlı aramadan 12 künye geldi ama metinleri arşivde bulunamadı.`);
    expect(ilk({ canliKunye: 12, sogukEslesen: 0, sogukDustu: "okuma_kotasi" })).toBe(`${BAS}canlı aramadan 12 künye geldi ama arşivdeki metinleriyle eşlenemedi (arşivin okuma kotası doldu).`);
    expect(ilk({ canliKunye: 12, sogukEslesen: 3, sogukElenen: 2 })).toBe(`${BAS}canlı aramadan 12 künye geldi ama metni okunanlar sayılmadı.`);
    expect(ilk({ canliKunye: 12, sogukEslesen: 3 })).toBe(`${BAS}canlı aramadan 12 künye geldi ama metinleri okunamadı.`);
    expect(ilk({ ...SIFIR, ...ARANDI })).toBe(`${BAS}canlı arama ikisinden de karar getirmedi.`);
    // Danıştay arşivinin aranmayan bölümü de bir nedendir.
    const DANISTAY = "Danıştay arşivinin 2 Kasım 2021 tarihinden sonrası ayrıca aranmadı";
    expect(ilk({ ...SIFIR, ...ARANDI, danistayArsivi: "2026-03-11" })).toBe(`${BAS}canlı arama ikisinden de karar getirmedi; ${DANISTAY}.`);
    expect(ilk({ ...ARANDI, canliKunye: 12, sogukEslesen: 0, danistayArsivi: "2026-03-11" })).toBe(`${BAS}canlı aramadan 12 künye geldi ama metinleri arşivde bulunamadı; ${DANISTAY}.`);
    expect(ilk({ ...SIFIR, ...ARANDI, canliToplam: null, canliDustu: "jeton_yok", danistayArsivi: "2026-03-11" })).toBe(`${BAS}yeni kararların canlı araması yapılamadı (kaynağın ortak istek sınırı dolu); ${DANISTAY}; yaklaşık 45 sn sonra yeniden sorun.`);
    expect(ilk({ canliKunye: 12, sogukEslesen: 0, ...arsivDustu("zaman_asimi") })).toBe(`${BAS}arşiv döneminin canlı araması sonuç vermedi (süre doldu); canlı aramadan 12 künye geldi ama metinleri arşivde bulunamadı.`);
    expect(ilk({ ...SIFIR, mahkemeler: [["Anayasa Mahkemesi", 1]] })).toMatch(/^Sayılan 1 karar Anayasa Mahkemesi'nden;/);
    // Başka mahkemeden tek karar bile varsa ilk cümle değildir.
    expect(ilk({ ...CANLI_DUSTU, mahkemeler: [["Yargıtay", 1], ["Anayasa Mahkemesi", 20]] })).toMatch(/^Bu kapsamda farklı sonuç/);
  });

  test("mahkeme_adi_yazilan_daire_alaninin_yorumu_yazar", () => {
    expect(kapsam({ sorulanMahkeme: "Danıştay" })).toContain("Daire alanındaki «Danıştay» mahkeme adı sayıldı: yalnız Danıştay kararları arandı, daire süzgeci uygulanmadı.");
    expect(kapsam()).not.toContain("mahkeme adı sayıldı");
  });

  test("sifir_sonucta_kisa_konu_onerir", () => {
    expect(kapsam(SIFIR)).toMatch(/2–4 sözcük/);
    // Kollardan biri yanıt vermediyse boşluk konunun yazımına bağlanmaz.
    for (const ek of [{ canliToplam: null, canliDustu: "zaman_asimi" }, { canliToplam: null }, arsivDustu("zaman_asimi"), { sicakDustu: "okuma_kotasi" }, { sogukDustu: "okuma_kotasi" }]) expect(kapsam({ ...SIFIR, ...ek }), JSON.stringify(ek)).not.toMatch(/2–4 sözcük|Aday karar çıkmadı/);
    // Öneri sonucu daraltmaz: tırnak önerilmez, tırnaklı konuda kaldırılması, tek sözcükte yalnız başka yazım önerilir.
    expect(kapsam(SIFIR)).not.toContain("tırna");
    for (const tekSoz of [false, true]) {
      const tirnakli = kapsam({ ...SIFIR, konuTirnakli: true, tekSoz });
      expect(tirnakli).toContain("Tırnaklı söz metinde yan yana aranır: tırnağı kaldırarak yeniden sorun.");
      expect(tirnakli).not.toMatch(/2–4 sözcük/);
    }
    const tek = kapsam({ ...SIFIR, tekSoz: true });
    expect(tek).toContain("Eş anlamlı aranmaz: yazımı denetleyin ya da başka sözcükle yeniden sorun.");
    expect(tek).not.toMatch(/2–4 sözcük/);
    // Yalnız madde verildiyse yeniden yazılacak konu yoktur: konu eklenmesi önerilir.
    const madde = kapsam({ ...SIFIR, konuVar: false, yalnizMadde: true });
    expect(madde).toMatch(/konu alanına.*2–4 sözcük/);
    expect(madde).not.toContain("tırna");
    for (const ek of [{}, { ...SIFIR, sicakAday: 1 }, { ...SIFIR, canliToplam: 3 }, { ...SIFIR, sogukEslesen: 1 }]) expect(kapsam(ek), JSON.stringify(ek)).not.toMatch(/2–4 sözcük/);
  });

  test("kunye_geldiyse_aday_olmasa_da_yazim_ipucu_yok", () => {
    // Yeni arama 0 bildirdi, arşiv döneminin araması künye getirdi, hiçbiri arşivde yok: konu kaynakta karar buldu.
    expect(kapsam({ ...SIFIR, ...ARANDI, canliKunye: 3 })).not.toMatch(/Aday karar çıkmadı|2–4 sözcük/);
  });

  test("iki_arama_da_sifirsa_yazim_ipucu_durur", () => {
    expect(kapsam({ ...SIFIR, ...ARANDI })).toMatch(/Aday karar çıkmadı.*2–4 sözcük/);
  });

  test("yalniz_madde_aranis_bicimini_yazar", () => {
    expect(kapsam({ konuVar: false, yalnizMadde: true })).toContain("kanunun adı ve madde numarası konu gibi arandı");
    expect(kapsam()).not.toContain("konu gibi arandı");
  });

  test("sicak_arsiv_dustuyse_sifir_aday_geldi_denmez", () => {
    const dustu = kapsam({ ...SIFIR, sicakDustu: "okuma_kotasi" });
    expect(dustu).toContain("Sıcak arşivde arama yapılamadı (arşivin okuma kotası doldu); oradaki kararlar bu yanıtta yok.");
    expect(dustu).not.toMatch(/0 aday/);
    // Soğuğa bakıldıysa arşive hiç bakılamadı denmez.
    expect(soylenemeyen({ ...SIFIR, sicakDustu: "okuma_kotasi" })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde ilgili karar olmadığını göstermez.");
    // Bir bölümü aranabildiyse gelen sayı yazar, eksik olduğu da.
    expect(kapsam({ sicakAday: 4, sicakDustu: "zaman_asimi" })).toMatch(/4 aday karar geldi; aramanın bir bölümü yapılamadı \(süre doldu\)/);
    expect(kapsam({ sicakAday: 0 })).toContain("0 aday karar geldi");
    expect(kapsam()).not.toContain("yapılamadı");
  });

  test("soguk_esleme_dustuyse_sifir_karar_denmez", () => {
    const ek = { sogukEslesen: 0, sogukDustu: "okuma_kotasi" };
    expect(kapsam(ek)).toContain("Soğuk arşivin metninde arama yapılmaz: oradan yalnız canlı aramada künyesi çıkan kararlar okunur; bu soruda künye eşlemesi yapılamadı (arşivin okuma kotası doldu), o kararlar arşivde olabilir.");
    expect(kapsam(ek)).not.toMatch(/bu soruda 0 karar/);
    expect(kapsam(ek)).toContain("12 aday karar geldi"); // sıcak kolun cümlesi değişmez
    expect(soylenemeyen(ek)).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    // Düşmediyse sıfır gerçekten sıfırdır.
    expect(kapsam({ sogukEslesen: 0 })).toContain("bu soruda 0 karar");
    expect(soylenemeyen({ sogukEslesen: 0 })).not.toContain("Arşive");
  });

  test("soguk_eslemenin_bir_bolumu_dustuyse_gelen_sayi_yazar", () => {
    // Karar 1'in iki araması iki eşleme demektir: ilki 3 karar verip ikincisi düşebilir.
    const ek = { sogukEslesen: 3, sogukDustu: "okuma_kotasi" };
    const SOGUK = "Soğuk arşivin metninde arama yapılmaz: oradan yalnız canlı aramada künyesi çıkan kararlar okunur (bu soruda 3 karar); künyelerin bir bölümü eşlenemedi (arşivin okuma kotası doldu), onlar arşivde olabilir.";
    expect(kapsamCumleleri({ ...DURUM, ...ek })).toContain(SOGUK);
    // Sıcak kol da düştüyse gelen 3 karar yine yazar; «arşivdeki kararlar bu yanıtta yok» denmez.
    const ikisi = kapsamCumleleri({ ...DURUM, ...ek, sicakAday: 0, sicakDustu: "zaman_asimi" });
    expect(ikisi).toContain(SOGUK);
    expect(ikisi).toContain("Sıcak arşivde arama yapılamadı (süre doldu); oradaki kararlar bu yanıtta yok.");
    expect(ikisi.join("\n")).not.toMatch(/Arşive bakılamadı|arşivdeki kararlar bu yanıtta yok/);
    for (const s of [{}, { sicakAday: 0, sicakDustu: "zaman_asimi" }]) expect(soylenemeyen({ ...ek, ...s })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
  });

  test("canli_arama_dustuyse_soguga_bakilamadigi_yazar", () => {
    expect(kapsam(CANLI_DUSTU)).toContain("yalnız canlı aramada künyesi çıkan kararlar okunur; canlı aramadan künye gelmediği için bu soruda soğuk arşive bakılamadı.");
    expect(kapsam(CANLI_DUSTU)).toContain("Canlı arama sonuç vermedi (süre doldu); yeni kararlar ve soğuk arşivdekiler eksik olabilir. ");
    expect(kapsam(CANLI_DUSTU)).not.toMatch(/(?<!\d)0 karar/);
    expect(soylenemeyen(CANLI_DUSTU)).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    expect(soylenemeyen({ ...CANLI_DUSTU, sicakAday: 0 })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde ilgili karar olmadığını göstermez.");
    // Sıcak kol da düştüyse arşivin hiçbir yerine bakılmamıştır.
    expect(soylenemeyen({ ...CANLI_DUSTU, sicakAday: 0, sicakDustu: "okuma_kotasi" })).toContain("Arşive bakılamadığı için bu yanıt, arşivde ilgili karar olmadığını göstermez.");
    // Canlı arama yanıt verip sıfır bulduysa aranacak künye yoktur: sıfır gerçekten sıfırdır.
    expect(kapsam({ canliToplam: 0, sogukEslesen: 0 })).toContain("(bu soruda 0 karar)");
    expect(soylenemeyen({ canliToplam: 0, sogukEslesen: 0 })).not.toContain("Arşive");
  });

  test("iki_canli_aramanin_durumu_ayri_yazar", () => {
    const ARSIV_DUSTU = "Soğuk arşivin kapsadığı dönem için canlı arama sonuç vermedi (süre doldu); o dönemin kararları eksik olabilir.";
    const EKSIK = "Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.";
    const dustu = arsivDustu("zaman_asimi");
    // Yeni arama yanıt verdi, arşivin dönemi düştü: gelen künyeler arandı, sayı yazar; eksik kalan da.
    const c = kapsam({ ...dustu, sogukEslesen: 0 });
    expect(c).toContain("Canlı kaynak son altı ay (1 Eylül 2026 – 1 Mart 2027) için 85 karar bildirdi");
    expect(c).toContain("(bu soruda 0 karar)");
    expect(c).toContain(ARSIV_DUSTU);
    expect(soylenemeyen(dustu)).toContain(EKSIK);
    // Yeni arama sıfır buldu, arşivin dönemi düştü: soğukta aranacak künye hiç gelmedi.
    const bos = kapsam({ ...SIFIR, ...dustu });
    expect(bos).toContain("bu soruda soğuk arşive bakılamadı");
    expect(bos).toContain(ARSIV_DUSTU);
    // İkisi ayrı nedenle düştü: iki neden de yazar.
    const ikisi = kapsam({ ...CANLI_DUSTU, ...arsivDustu("hiz_siniri") });
    expect(ikisi).toContain("Yeni kararların canlı araması sonuç vermedi (süre doldu): son altı ay (1 Eylül 2026 – 1 Mart 2027) şimdi aranamadı, o dönemde karar olabilir; onlar için karar_ara");
    expect(ikisi).toContain("Soğuk arşivin kapsadığı dönem için canlı arama sonuç vermedi (kaynağın hız sınırı)");
    expect(ikisi).toContain("bu soruda soğuk arşive bakılamadı");
    // Yeni arama düştü, arşivin dönemi yanıt verdi: soğuğa onun künyeleriyle bakıldı, sıfır künye de sıfır karardır; bildirilen toplam yoktur.
    const yalnizArsiv = kapsam({ ...CANLI_DUSTU, ...ARANDI, canliKunye: 3, sogukEslesen: 3 });
    expect(yalnizArsiv).toContain("Yeni kararların canlı araması sonuç vermedi (süre doldu): son altı ay (1 Eylül 2026 – 1 Mart 2027) şimdi aranamadı, o dönemde karar olabilir; onlar için karar_ara");
    expect(yalnizArsiv).toContain("(bu soruda 3 karar)");
    expect(yalnizArsiv).toContain("Soğuk arşivin kapsadığı dönem canlı kaynakta ayrıca arandı (Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar).");
    expect(yalnizArsiv).not.toMatch(/Canlı kaynak .* karar bildirdi|soğuk arşivdekiler eksik/);
    expect(kapsam({ ...CANLI_DUSTU, ...ARANDI })).toContain("(bu soruda 0 karar)");
    expect(soylenemeyen({ ...CANLI_DUSTU, ...ARANDI, sogukEslesen: 3 })).not.toContain(EKSIK); // arşivin dönemi arandı
  });

  test("sicak_ve_soguk_birlikte_dustuyse_tek_cumle_yazar", () => {
    const ek = { ...SIFIR, sicakDustu: "zaman_asimi", sogukDustu: "okuma_kotasi" };
    const arsiv = kapsamCumleleri({ ...DURUM, ...ek }).filter((c) => /yapılamadı|aday karar|künyesi çıkan/.test(c));
    expect(arsiv).toEqual(["Arşive bakılamadı: sıcak arşivde arama ve soğuk arşivde künye eşlemesi yapılamadı (süre doldu; arşivin okuma kotası doldu); arşivdeki kararlar bu yanıtta yok."]);
    expect(kapsam({ ...ek, sicakDustu: "okuma_kotasi" })).toContain("yapılamadı (arşivin okuma kotası doldu);"); // ortak neden bir kez yazılır
    expect(soylenemeyenCumleleri({ ...DURUM, ...ek }).filter((c) => /arşiv/i.test(c))).toEqual(["Arşive bakılamadığı için bu yanıt, arşivde ilgili karar olmadığını göstermez."]);
    // Sıcak aramanın bir bölümü sonuç verdiyse gelen sayı kaybolmaz; yine tek cümledir.
    const kismi = kapsamCumleleri({ ...DURUM, ...ek, sicakAday: 4 }).filter((c) => /yapılamadı|aday karar|künyesi çıkan/.test(c));
    expect(kismi).toEqual(["Arşive eksik bakıldı: sıcak arşivdeki aramanın bir bölümü ve soğuk arşivde künye eşlemesi yapılamadı (süre doldu; arşivin okuma kotası doldu); sıcak arşivden 4 aday karar geldi."]);
    expect(soylenemeyen({ ...ek, sicakAday: 4 })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
  });

  test("kararlar_istenmediyse_arama_yapilmadigini_soyler", () => {
    // `bolumler: ["doktrin"]`: sıfırlar «arandı, bulunamadı» diye okunmasın.
    const ek = { ...SIFIR, kararlarIstendi: false, turSayisi: 0, sonucuOkunan: 0, okunamayan: 0, canliToplam: null };
    expect(kapsamCumleleri({ ...DURUM, ...ek })).toEqual(["Karar araması istenmedi: bu soruda karar aranmadı ve okunmadı."]);
    expect(soylenemeyenCumleleri({ ...DURUM, ...ek })).toEqual(["Karar aranmadığı için bu yanıt, farklı sonuçlu karar olup olmadığını göstermez."]);
    expect(soylenemeyen({ ...ek, istisnaBakildi: true })).toContain("maddenin tam metnini okuyun");
    // Karar aranmadıysa arşiv kollarının durumundan söz edilmez.
    for (const dustu of [{ sogukDustu: "okuma_kotasi" }, CANLI_DUSTU, arsivDustu("hiz_siniri"), { sicakDustu: "zaman_asimi", sogukDustu: "okuma_kotasi" }]) {
      expect(kapsamCumleleri({ ...DURUM, ...ek, ...dustu })).toEqual(kapsamCumleleri({ ...DURUM, ...ek }));
      expect(soylenemeyenCumleleri({ ...DURUM, ...ek, ...dustu })).toEqual(soylenemeyenCumleleri({ ...DURUM, ...ek }));
    }
  });

  test("dusme_nedeni_ham_kod_olarak_yazilmaz", () => {
    expect(["pdf_donusturulemedi", "belge_kimligi_yok", "ayristirma", "ayristirma_kaymasi", "http_404"].map(nedenYaz)).toEqual([
      "PDF'in yazısı okunamadı",
      "kararın kaynaktaki belge numarası bilinmiyor",
      "kaynağın yanıtı çözülemedi",
      "kaynağın yanıt biçimi değişmiş olabilir",
      "kaynak HTTP 404 hatası verdi",
    ]);
    // Kaynağın bildirebileceği her sebebin ve bekçinin her reddinin kendi sözü vardır.
    const BILINMEYEN = "beklenmeyen hata";
    for (const kod of [...SEBEPLER, ...BEKCI_RETLERI, "zaman_asimi", "istek_payi_bitti", "tarih_gelecekte", "tarih_araligi_bos", "daire_belirsiz", "okuma_kotasi", "bekci_durumu_okunamadi", "sure_kalmadi", "son_tarih_okunamadi", "mahkeme_belirsiz"]) {
      expect.soft(nedenYaz(kod), kod).not.toMatch(/_|^beklenmeyen hata$/);
      expect.soft(nedenYaz(kod), kod).not.toBe(kod);
      expect.soft(yasakSozBul(nedenYaz(kod)), kod).toEqual([]);
    }
    // Tabloda olmayan ad, nesnenin kendi alanlarıyla da karışmaz; kod olmayan söz olduğu gibi kalır.
    for (const kod of ["yeni_bir_kod", "hata", "http_5", "http_5030", "constructor", "toString"]) expect.soft(nedenYaz(kod), kod).toBe(BILINMEYEN);
    expect(nedenYaz("arşiv kapalı")).toBe("arşiv kapalı");
  });

  test("canli_kolun_durumu_yazar", () => {
    expect(kapsam()).toMatch(/85 karar.*okunan karar sayısı değildir/);
    const dustu = kapsam({ canliToplam: null, canliDustu: "zaman_asimi" });
    expect(dustu).toContain("Canlı arama sonuç vermedi (süre doldu)");
    expect(kapsam({ canliToplam: null, canliDustu: "http_503" })).toContain("(kaynak HTTP 503 hatası verdi)");
    // Sıfır sonuç ile düşen arama karışmaz.
    expect(kapsam({ canliToplam: 0 })).toContain("0 karar");
    expect(kapsam({ canliToplam: 0 })).not.toContain("sonuç vermedi");
    // Ne sonuç ne neden varsa toplam bilinmiyordur; arama yapılmadı da denmez.
    expect(kapsam({ canliToplam: null })).toContain("toplam sayı vermedi");
    // Toplam hangi dönemin sayısıysa o dönemle yazılır.
    expect(kapsam({ canliDonem: { bas: null, bit: "2019-12-31" } })).toContain("Canlı kaynak 31 Aralık 2019 tarihine kadarki dönem için 85 karar bildirdi");
    expect(kapsam({ canliDonem: null })).toContain("Canlı kaynak bu arama için 85 karar bildirdi");
  });

  test("metin_siniri_ve_ilk_derece_yalniz_varsa_yazar", () => {
    expect(kapsam({ metinSiniri: true })).toContain("adayların bir bölümünün metni okunmadı");
    expect(soylenemeyen({ metinSiniri: true })).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    expect(kapsam({ ilkDerece: 3 })).toMatch(/İlk derece.*3 karar/);
    expect(kapsam({ ilkDerece: 3 })).toContain("okunan karar sayısına girmez");
    expect(kapsam()).not.toMatch(/İlk derece|metni okunmadı/);
  });
});

describe("madde listesi", () => {
  const SOZ = "her sonuç türünün en yenilerini bulmak için 10 tanesine bakıldı, her türden en çok 5 karar, ayrıca en çok 3 kurul kararı okundu (bu soruda 9 karar).";

  test("sayilani_bakilani_ve_okunani_ayri_yazar", () => {
    expect(kapsam(listeli())).toContain(`Arşivde bu maddeyi anan 11 karar sayılmış; ${SOZ}\nArşivin kapsadığı dönem canlı kaynakta ayrıca aranmadı, arşivdeki madde listesi kullanıldı.\nKonu`);
    expect(kapsam(listeli({ suzgecli: true, toplam: 12_345 }))).toContain(`Arşivde bu maddeyi anan ve süzgece uyan 12.345 karar sayılmış; ${SOZ}`);
    expect(kapsam(listeli({ aday: 30, okunan: 28 }))).toContain("okundu (bu soruda 28 karar; listeden en çok 30 karar alınır).");
    expect(kapsam(listeli({ aramaYerine: false }))).not.toContain("ayrıca aranmadı");
    expect(kapsam(listeli())).not.toMatch(/yalnız [^.]*listesinden/); // o dönemin kararı sıcak aramadan da gelebilir
    expect(kapsam(listeli())).not.toMatch(/en yeni 10/); // yıllar atlanarak okunur: bakılanlar en yeni on karar değildir
  });

  test("listeyle_canli_aramanin_arasinda_kalan_donemi_ve_yolunu_yazar", () => {
    const ARA = { aranmayan: { bas: "2021-11-03", bit: "2026-08-31" } };
    const YOL = "3 Kasım 2021 – 31 Ağustos 2026 dönemi canlı kaynakta aranmadı: yil_bas ve yil_bit ile sorun.";
    expect(kapsam({ ...listeli(), ...ARA })).toContain(`madde listesi kullanıldı. ${YOL}`);
    expect(kapsam({ ...listeli(), aranmayan: { bas: null, bit: "2026-08-31" } })).toContain("31 Ağustos 2026 tarihine kadarki dönem canlı kaynakta aranmadı: yil_bas");
    // Danıştay arşivi daha geç biter: listede o günlerin kararı olabilir, «aranmadı» yalnız canlı kaynak içindir.
    expect(kapsam({ ...listeli(), ...ARA, mahkemeler: [["Yargıtay", 9]], mahkemeKunyeleri: kunyeleri(85, 0) })).toContain("Danıştay künyesi gelmedi: 3 Kasım 2021 – 31 Ağustos 2026 dönemi canlı kaynakta aranmadı.");
    // Arşivin kararları listeden geldi: canlı aramanın düşmesi onları eksiltmez.
    expect(kapsam({ ...CANLI_DUSTU, ...listeli() })).toContain("Canlı arama sonuç vermedi (süre doldu); yeni kararlar eksik olabilir.");
    expect(kapsam({ ...CANLI_DUSTU, ...listeli({ aramaYerine: false }) })).toContain("yeni kararlar ve soğuk arşivdekiler eksik olabilir.");
  });

  test("birden_cok_maddede_adlari_ve_toplam_oldugu_yazar", () => {
    expect(kapsam(listeli({ maddeler: ["6098 m.352"] }))).toContain(`Arşivde 6098 m.352 maddesini anan 11 karar sayılmış; ${SOZ}`);
    const uc = kapsam(listeli({ maddeler: ["6098 m.1", "6098 m.2", "6098 m.3"], suzgecli: true }));
    expect(uc).toContain("Arşivde 6098 m.1, 6098 m.2 ve 6098 m.3 maddelerini anan ve süzgece uyan kararlar ayrı ayrı sayılmış, toplamları 11 (birden çoğunu anan karar her birinde sayılır); ");
    expect(uc).toContain("her maddede her türden en çok 5 karar, ayrıca");
  });

  test("listeden_karar_gelmeyen_madde_adiyla_ve_nedeniyle_yazar", () => {
    const m = kapsam(listeli({ maddeler: ["6098 m.1"], anilmayan: ["6098 m.2"], okunamayan: ["6098 m.3"], usul: ["6100 m.353"], dustu: "baglanti_kesildi" }));
    expect(m).toContain(`Arşivde 6098 m.1 maddesini anan 11 karar sayılmış; ${SOZ}`);
    expect(m).toContain("\nSayılan arşiv kararları arasında 6098 m.2 maddesini anan karar bulunamadı; bu, karar olmadığını göstermez.\n");
    expect(m).toContain("\nKarar listesi okunamadı (bağlantı kesildi): 6098 m.3 maddesini anan arşiv kararları eksik olabilir.\n");
    expect(m).toContain("\nUsul maddesini anan kararların listesi tutulmaz (6100 m.353): onlar için yalnız aramalara bakıldı.\n");
    expect(m).not.toContain(YALNIZ_ARAMA);
    const ikiser = kapsam(listeli({ ...LISTE_BOS, anilmayan: ["6098 m.1", "6098 m.2"], usul: ["6100 m.353", "2004 m.363"], suzgecli: true }));
    expect(ikiser).toContain("Sayılan arşiv kararları arasında 6098 m.1 ve 6098 m.2 maddelerini anan ve süzgece uyan karar bulunamadı;");
    expect(ikiser).toContain("listesi tutulmaz (6100 m.353, 2004 m.363)");
    expect(ikiser).toContain(YALNIZ_ARAMA);
    expect(kapsam(listeli())).not.toMatch(/bulunamadı|okunamadı \(|Usul maddesi/);
  });

  test("sonucu_okunamayan_kararlar_nedeniyle_yazar", () => {
    const tek = kapsam(listeli(LISTE_SONUCSUZ));
    expect(tek).toContain(`Arşivde bu maddeyi anan 6 karar sayılmış; hiçbirinin sonucu okunamadığı için listeden karar alınmadı.\n${YALNIZ_ARAMA}`);
    expect(tek).not.toMatch(/tanesine bakıldı|listesi okunamadı|Hiçbirinin/);
    const biri = kapsam(listeli({ maddeler: ["6098 m.1", "6098 m.2"], sonucsuz: ["6098 m.2"], suzgecli: true }));
    expect(biri).toContain("tanesine bakıldı");
    expect(biri).toContain("Hiçbirinin sonucu okunamadığı için 6098 m.2 maddesini anan ve süzgece uyan kararlar listeden alınmadı.");
    // Hepsi sonuçsuzsa ilk cümle yeter. Okuma sınırına takılan ayrı sözdür.
    expect(kapsam(listeli({ ...LISTE_SONUCSUZ, maddeler: ["6098 m.1", "6098 m.2"], sonucsuz: ["6098 m.1", "6098 m.2"] }))).not.toContain("Hiçbirinin");
    expect(kapsam(listeli({ ...LISTE_SONUCSUZ, eksik: ["bozma"] }))).toMatch(/0 tanesine bakıldı.*\n.*hepsine bakılamadı: bozma;/);
  });

  test("sayilmayan_mahkeme_dagilim_istenmediyse_listede_yazar", () => {
    const ek = listeli({ sayilmayan: "İstinaf kararları bu sayımda yoktur." });
    expect(kapsam({ ...ek, dagilimIstendi: false })).toMatch(/\nArşivde bu maddeyi anan 11 karar sayılmış;.*\nİstinaf kararları bu sayımda yoktur\.\n/);
    expect(kapsam({ ...ek, dagilimIstendi: true })).not.toContain("İstinaf"); // dağılımın kendi kapsamında yazar
    expect(kapsam({ ...ek, dagilimIstendi: false }).replace("İstinaf kararları bu sayımda yoktur.\n", "")).toBe(kapsam({ ...listeli(), dagilimIstendi: false }));
  });

  test("sinirin_disinda_kalan_turleri_yazar", () => {
    expect(kapsam(listeli({ aday: 30, disarida: ["kabul_edilemez", "gonderme"] }))).toContain("listeden en çok 30 karar alınır). Bu sınır yüzünden hiç kararı alınmayan türler: kabul_edilemez, gonderme.\n");
    expect(kapsam(listeli({ aday: 29, disarida: ["gonderme"] }))).toContain("; listeden en çok 30 karar alınır). Bu sınır");
    expect(kapsam(listeli({ aday: 30 }))).not.toContain("Bu sınır");
  });

  test("listesi_okunamayan_madde_varken_farkli_sonuc_bulunamadi_denmez", () => {
    // Okunan kararların hepsi aynı türde; okunamayan listede başka tür olabilir.
    const YUMUSAK = "Sonucu okunan 5 kararın hepsi aynı türde (sonucu okunamayan karar: 39); bu yalnız okunan kararlar içindir";
    const d = { ...TEK_TUR, ...listeli({ dustu: "baglanti_kesildi", okunamayan: ["6098 m.2"] }) };
    expect(kapsamCumleleri({ ...DURUM, ...d })[0]).toBe(`${YUMUSAK}.`);
    expect(kapsamCumleleri({ ...DURUM, ...d, dagilimdaBaskaTur: true })[0]).toBe(`${YUMUSAK}, dağılımda başka sonuç türleri de sayıldı.`);
  });

  test("eksik_turde_karar_yok_denmez", () => {
    const d = { ...TEK_TUR, ...listeli({ eksik: ["bozma", "duzelterek_onama"] }) };
    expect(kapsam(d)).toContain("Okuma sınırı yüzünden şu türlerin en yeni kararlarının hepsine bakılamadı: bozma, duzelterek_onama; bu türlerde karar olmadığı söylenemez.");
    expect(kapsamCumleleri({ ...DURUM, ...d })[0]).toBe("Sonucu okunan 5 kararın hepsi aynı türde (sonucu okunamayan karar: 39); bu yalnız okunan kararlar içindir.");
    expect(kapsam(d)).not.toContain("farklı sonuç bulunamadı");
    expect(soylenemeyen(d)).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    expect(kapsam({ ...TEK_TUR, ...listeli() })).toContain("Bu kapsamda farklı sonuç bulunamadı");
    expect(kapsam({ ...TEK_TUR, dagilimdaBaskaTur: true })).toContain("(sonucu okunamayan karar: 39); bu yalnız okunan kararlar içindir, dağılımda başka sonuç türleri de sayıldı.");
    // İstenmemiş bölüme yollanmaz: bölümün nasıl isteneceği yazar.
    const istenmedi = kapsam({ ...TEK_TUR, dagilimdaBaskaTur: true, dagilimIstendi: false });
    expect(istenmedi).toContain("; bu yalnız okunan kararlar içindir. Arşiv sayımında başka sonuç türleri de var: görmek için bolumler alanına dagilim ekleyin.");
    expect(istenmedi).not.toMatch(/dağılımda|bulunamadı/);
  });

  test("listesi_dusen_ya_da_bos_kalan_maddede_kararlar_aramadandir", () => {
    const dustu = kapsam(listeli(LISTE_DUSTU));
    expect(dustu).toContain(`Karar listesi okunamadı (süre doldu): bu maddeyi anan arşiv kararları eksik olabilir.\n${YALNIZ_ARAMA}`);
    expect(dustu).not.toMatch(/sayılmış|ayrıca aranmadı|karar bulunamadı/); // okunamayan liste boş liste değildir
    expect(soylenemeyen(listeli(LISTE_DUSTU))).toContain("Arşive eksik bakıldığı için");
    const bos = kapsam(listeli({ ...LISTE_BOS, suzgecli: true }));
    expect(bos).toContain(`Sayılan arşiv kararları arasında bu maddeyi anan ve süzgece uyan karar bulunamadı; bu, karar olmadığını göstermez.\n${YALNIZ_ARAMA}`);
    for (const m of [dustu, bos]) {
      expect(m).toContain("Konu verilmediği için kanunun adı ve madde numarası konu gibi arandı;"); // yalnız arama kaldı: sözü de eskisidir
      expect(m).toContain("oradan yalnız canlı aramada künyesi çıkan kararlar okunur (bu soruda 7 karar).");
      expect(m).toContain("Anayasa Mahkemesi kararları yalnız sıcak arşivden gelir.");
    }
  });

  test("soguktan_listeyle_okunanlar_yok_sayilmaz", () => {
    const d = { ...SIFIR, ...listeli() };
    expect(kapsam(d)).toContain("Soğuk arşivin metninde arama yapılmaz: madde listesindekiler dışında oradan yalnız canlı aramada künyesi çıkan kararlar okunur (bu soruda 0 karar).");
    expect(kapsam(d)).not.toContain("Aday karar çıkmadı");
    // Canlı aramada da çıkan listedekiler o sayıya girmez; eşlemenin bir bölümü düştüyse de.
    expect(kapsam(listeli({ canlida: 5 }))).toContain("künyesi çıkan kararlar okunur (bu soruda 2 karar).");
    expect(kapsam({ ...listeli({ canlida: 7 }), sogukDustu: "zaman_asimi" })).toContain("(bu soruda 0 karar); künyelerin bir bölümü eşlenemedi (süre doldu)");
    // Canlı arama düştü: soğuğa o yolla bakılamadı, liste yine okundu.
    const dustu = kapsam({ ...CANLI_DUSTU, ...listeli() });
    expect(dustu).toContain("canlı aramadan künye gelmediği için o yolla soğuk arşive bakılamadı.");
    expect(soylenemeyen({ ...CANLI_DUSTU, ...listeli() })).not.toContain("Arşive");
    // İki arşiv kolu birden düştü: «arşivdeki kararlar bu yanıtta yok» yanlış olurdu.
    const ikisi = { ...SIFIR, sicakDustu: "http_500", sogukDustu: "http_500", ...listeli() };
    expect(kapsam(ikisi)).not.toContain("Arşive bakılamadı");
    expect(soylenemeyen(ikisi)).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    expect(kapsam(listeli())).toContain("Anayasa Mahkemesi kararları canlı aramada yoktur, yalnız arşivden gelir.");
  });

  test("yalniz_aym_sorulduysa_oburlerinin_yoklugu_yazilmaz", () => {
    expect(kapsam({ ...AYM, ...listeli({ yalnizAym: true }) })).toContain("Sayılan 20 karar: Anayasa Mahkemesi 20.");
    expect(kapsam({ ...AYM, ...listeli({ yalnizAym: true }) })).not.toContain("Yargıtay ve Danıştay kararı sayılamadı");
    expect(kapsam({ ...AYM, ...listeli() })).toContain("Yargıtay ve Danıştay kararı sayılamadı");
  });

  test("turlerin_payi_gruplardan_okunmaz", () => {
    const PAY = "Madde listesindeki kararlar her sonuç türünden en yeniler alınarak seçildi: gruplardaki karar sayıları türlerin payını göstermez; sayılar için ";
    expect(soylenemeyen(listeli())).toContain(`${PAY}dagilim bölümüne bakın.`);
    expect(soylenemeyen({ ...listeli(), dagilimIstendi: false })).toContain(`${PAY}bolumler alanına dagilim ekleyin.`);
    for (const d of [{}, listeli(LISTE_DUSTU), listeli(LISTE_BOS), listeli({ okunan: 0 })]) expect(soylenemeyen(d)).not.toContain(PAY);
  });
});

describe("soylenemeyenCumleleri", () => {
  test("ayni_soru_dogrulanmadi_hep_yazar", () => {
    for (const ek of [{}, SIFIR, TEK_TUR, { konuVar: false, yalnizMadde: true }]) {
      expect(soylenemeyen(ek)).toContain("aynı hukuki soruyu çözdüğü doğrulanmadı");
      // Payda uyarısı: sayı, bütün kararların oranı sanılmasın.
      expect(soylenemeyen(ek)).toContain("Sayılar yalnız metni okunan kararlar içindir: bütün kararların oranı değildir");
    }
  });

  test("ikiden_az_tur_goruldugu_her_durumda_yokluk_kaniti_olmadigi_yazar", () => {
    // «Farklı sonuç görünmemesi» denmez: yalnız `karma` görüldüyse o tür zaten birden çok sonucu anlatır.
    const UYARI = "Yanıtta ikinci bir sonuç türü görünmemesi, farklı sonuçlu karar olmadığını göstermez.";
    // Tek tür; yalnız karma; hepsi okunamadı; canlı kararlar var ama metin okunmadı; aday yok.
    for (const ek of [TEK_TUR, { turSayisi: 1, karmaVar: true }, { turSayisi: 0, sonucuOkunan: 0, okunamayan: 9 }, { turSayisi: 0, sonucuOkunan: 0, okunamayan: 0 }, { ...SIFIR, turSayisi: 0, sonucuOkunan: 0, okunamayan: 0 }])
      expect(soylenemeyenCumleleri({ ...DURUM, ...ek }), JSON.stringify(ek)).toContain(UYARI);
    expect(soylenemeyenCumleleri({ ...DURUM, turSayisi: 2 })).not.toContain(UYARI);
  });

  test("kesik_ozet_ve_karma_yalniz_gosteriliyorsa_yazar", () => {
    const KESIK = "Özeti kesik («; …») kararlarda ikinci bir hüküm gizli olabilir; metni okuyun.";
    expect(soylenemeyenCumleleri({ ...DURUM, kesikOzet: true })).toContain(KESIK);
    expect(soylenemeyenCumleleri(DURUM)).not.toContain(KESIK);
    // `karma` geniş bir türdür, yalnız kısmen onama sanılmasın.
    expect(soylenemeyen({ karmaVar: true })).toMatch(/«karma».*bozup davayı.*özet yetmezse metni okuyun/);
    expect(soylenemeyen()).not.toContain("karma");
  });

  test("arsiv_yoksa_son_alti_aydan_oncesinin_aranmadigi_yazar", () => {
    const CUMLE = "Canlı kaynakta 31 Ağustos 2026 tarihine kadarki dönem aranmadığı için bu yanıt, o dönemde karar olmadığını göstermez.";
    expect(soylenemeyenCumleleri({ ...DURUM, aranmayan: { bas: null, bit: "2026-08-31" } })).toContain(CUMLE);
    // Arşivin dönemi arandıysa aradaki dönemi kapsam cümlesi yazar.
    expect(soylenemeyen({ ...ARANDI, aranmayan: { bas: "2021-11-03", bit: "2026-08-31" } })).not.toContain("aranmadığı için");
    expect(soylenemeyen()).not.toContain("aranmadığı için");
  });

  test("istisna_soz_aramasidir_yalniz_bakildiysa_yazar", () => {
    expect(soylenemeyen({ istisnaBakildi: true })).toMatch(/«şu kadar ki».*madde başına en çok 3 cümle.*maddenin tam metnini okuyun/);
    expect(soylenemeyen()).not.toContain("istisna");
  });
});

/** `grupImleri`nin verebileceği hâller: okunan yok, hepsi okunamadı, tek karar, tek tür, yalnız karma, birkaç tür. */
const GRUPLAR: readonly Pick<GrupImleri, "gosterilen" | "tekTur" | "turSayisi" | "sonucuOkunan" | "okunamayan" | "karmaVar">[] = [
  { gosterilen: false, tekTur: false, turSayisi: 0, sonucuOkunan: 0, okunamayan: 0, karmaVar: false },
  { gosterilen: false, tekTur: false, turSayisi: 0, sonucuOkunan: 0, okunamayan: 4, karmaVar: false },
  { gosterilen: true, tekTur: false, turSayisi: 1, sonucuOkunan: 1, okunamayan: 0, karmaVar: true },
  { ...TEK_TUR, gosterilen: true, karmaVar: false },
  { gosterilen: true, tekTur: false, turSayisi: 1, sonucuOkunan: 3, okunamayan: 0, karmaVar: true },
  { gosterilen: true, tekTur: false, turSayisi: 3, sonucuOkunan: 9, okunamayan: 1, karmaVar: true },
];
const DUSTU = "http_500";
type Eksen = readonly Partial<KapsamDurumu>[];
/** Canlı kolun hâlleri. Künye geldiyse soğukta aranır (bulunur, bulunmaz, bir bölümü ya da hepsi aranamaz); gelmediyse aranacak bir şey yoktur. */
const KUNYE_GELDI: Eksen = [
  { canliToplam: 85 },
  { canliToplam: 85, ...ARANDI },
  { canliToplam: 85, ...ARANDI, aranmayan: { bas: "2021-11-03", bit: "2026-08-31" }, danistayArsivi: "2026-03-11" },
  { canliToplam: 85, ...ARSIVDE_KESIK, mahkemeKunyeleri: kunyeleri(85, 0) },
  { canliToplam: 85, ...ARANDI, aranmayan: { bas: "2025-12-17", bit: "2026-08-31" }, kuyrukEksik: true, sogukSonTarih: { yargitay: son("2021-11-02"), danistay: son("2026-03-11", "2025-12-16", 77) } },
  { ...YENIDE_KESIK(true), mahkemeKunyeleri: kunyeleri(80, 5), metinSiniri: true },
  { ...YENIDE_KESIK(false), ...ARANDI, mahkemeKunyeleri: kunyeleri(0, 85) },
  { canliToplam: 85, ...ARANDI, mahkemeKunyeleri: kunyeleri(85, 0) },
  { canliToplam: 85, aranmayan: { bas: null, bit: "2026-08-31" }, mahkemeKunyeleri: kunyeleri(85, 0) },
  { canliToplam: 85, ...ARANDI, arsivDonemi: { ...ARANDI.arsivDonemi, atlanan: 1 }, mahkemeKunyeleri: kunyeleri(85, 0) },
  { canliToplam: 85, ...ARANDI, aranmayan: { bas: "2021-11-03", bit: "2026-08-31" }, danistayArsivi: "2026-03-11", mahkemeKunyeleri: kunyeleri(85, 0) },
  { canliToplam: 85, ...arsivDustu(DUSTU), mahkemeKunyeleri: kunyeleri(85, 0) },
  { canliToplam: null, canliDustu: "jeton_yok", ...ARANDI, danistayArsivi: "2026-03-11", mahkemeKunyeleri: kunyeleri(85, 0) },
  { canliToplam: 85, ...arsivDustu(DUSTU) },
  { canliToplam: 0, ...ARANDI },
  { canliToplam: null, canliDustu: DUSTU, ...ARANDI },
  { canliToplam: null, canliDustu: "jeton_yok", ...ARANDI },
  { canliToplam: null },
  { canliToplam: 85, ...arsivDustu("sure_kalmadi") },
];
const KUNYE_YOK: Eksen = [
  { canliToplam: 0 },
  { canliToplam: 0, ...ARANDI },
  { canliToplam: 0, ...arsivDustu(DUSTU) },
  { canliToplam: 0, ...arsivDustu("son_tarih_okunamadi"), sogukSonTarih: { yargitay: null, danistay: null }, sonTarihDustu: { yargitay: DUSTU, danistay: DUSTU } },
  { canliToplam: null, canliDustu: DUSTU },
  { canliToplam: null, canliDustu: DUSTU, ...ARANDI },
  { canliToplam: null, canliDustu: DUSTU, ...arsivDustu(DUSTU) },
  { canliToplam: null, canliDustu: DUSTU, ...arsivDustu("jeton_yok") },
];
const SOGUK: Eksen = [0, 7].flatMap((sogukEslesen) => [null, DUSTU].map((sogukDustu) => ({ sogukEslesen, sogukDustu })));
/** Gelen adayların hiçbiri, bir bölümü ya da hepsi elenmiş olabilir. */
const SICAK: Eksen = [[0, 0], [12, 0], [12, 5], [12, 12]].flatMap(([sicakAday, elenen]) => [null, DUSTU].map((sicakDustu) => ({ sicakAday, sicakElenen: elenen, elenen, sicakDustu })));
const carp = (bas: readonly KapsamDurumu[], ...eksenler: Eksen[]): KapsamDurumu[] => eksenler.reduce<KapsamDurumu[]>((l, e) => l.flatMap((d) => e.map((ek) => ({ ...d, ...ek }))), [...bas]);
/** Liste yok; okundu; sınıra takıldı; bir bölümü düştü; bütünüyle düştü; maddeyi anan karar yok; hiçbirinin sonucu okunamadı; birden çok maddeden biri listelendi. Arşivin dönemi ayrıca arandıysa ya da aranamadıysa liste onun yerine geçmemiştir. */
const LISTELER: Eksen = [null, LISTE, { ...LISTE, eksik: ["bozma"], disarida: ["gonderme"] }, { ...LISTE, dustu: DUSTU }, { ...LISTE, ...LISTE_DUSTU, dustu: DUSTU }, { ...LISTE, ...LISTE_BOS }, { ...LISTE, ...LISTE_SONUCSUZ },
  { ...LISTE, maddeler: ["6098 m.1"], anilmayan: ["6098 m.2"], sonucsuz: ["6098 m.1"], usul: ["6100 m.353"] }].map((liste) => ({ liste: liste as ListeDurumu | null }));
const LISTESIZ = carp([...carp([DURUM], KUNYE_GELDI, SOGUK), ...carp([{ ...DURUM, sogukEslesen: 0, canliKunye: 0 }], KUNYE_YOK)], SICAK, GRUPLAR);
const BIRLESIMLER = carp(LISTESIZ, LISTELER, [{ dagilimdaBaskaTur: false }, { dagilimdaBaskaTur: true }, { dagilimdaBaskaTur: true, dagilimIstendi: false }]).map((d) =>
  d.liste === null ? d : { ...d, konuVar: false, yalnizMadde: true, liste: { ...d.liste, aramaYerine: d.liste.aramaYerine && !d.arsivAramasi } },
);

test("konusunun_yeri_yuzunden_gosterilmeyenler_sayilariyla_yazar", () => {
  const soz = "metni okunan 9 karar gösterilmedi (nedeni)";
  const cumle = (disinda: number, s: string | null = soz): string[] => kapsamCumleleri({ ...DURUM, gosterilmeyen: { toplam: 9, disinda, soz: s, sonuclar: "9 onama", kimlikler: new Set() } }).filter((c) => c.includes("gösterilmedi"));
  expect(cumle(9)).toEqual(["Metni okunan 9 karar gösterilmedi (nedeni). Gösterilmemesi ilgisiz demek değildir: kısa onama, alt mahkemenin gerekçesini yinelemez."]);
  expect(cumle(0)).toEqual(["Metni okunan 9 karar gösterilmedi (nedeni). Gösterilmemesi ilgisiz demek değildir."]); // yalnız ölçülmeyen mahkemelerden
  expect(cumle(0, null)).toEqual([]);
});

test("ana_liste_bossa_ilk_cumle_bunu_ve_sonraki_adimi_soyler", () => {
  const YOL = konuYolu("uzun bir konu", false, null);
  const [ilk] = kapsamCumleleri({ ...DURUM, anaBos: { okunamayan: 0, adim: sonrakiAdim("karar_ara aracına aynı konuyu yazın", null, YOL) } });
  expect(ilk).toBe("Ana liste (sonuc_gruplari) boş: konusu mahkemenin kendi gerekçesinde geçen Yargıtay dairesi kararı bulunamadı. İlgisi ölçülmeyen kararlar onun yerini tutmaz. Sonraki adım: konuyu gerekçede geçecek 2–3 sözcükle yeniden sorun ya da bütün künyeler için karar_ara aracına aynı konuyu yazın.");
  expect(yasakSozBul(ilk!)).toEqual([]);
  expect(sonrakiAdim(null, null, YOL)).toBe("sonraki adım: konuyu gerekçede geçecek 2–3 sözcükle yeniden sorun");
  // Uzun konuda neden boş kaldığı ve yazılacak söz.
  const kisa = konuYolu("psikolojik taciz nedeniyle tazminat", false, { konu: "psikolojik taciz", atilan: ["tazminat"] });
  expect(sonrakiAdim("karar_ara aracına aynı konuyu yazın", null, kisa)).toBe('sonraki adım: konunun bütün sözcükleri gerekçenin tek cümlesinde aranır; daha kısa konuyla yeniden sorun (örn. konu: "psikolojik taciz"; gelen kararda atılan sözcükleri ayrıca arayın: tazminat) ya da bütün künyeler için karar_ara aracına aynı konuyu yazın');
  expect(konuYolu("boşanma nedeniyle tazminat", false, { konu: "boşanma tazminat", atilan: [] })).toContain('(örn. konu: "boşanma tazminat")');
  // Konu zaten kısaysa kısaltmak önerilmez: hangi araç, hangi söz.
  const kisaysa = konuYolu("ziynet alacağı", true, null);
  expect(kisaysa).toBe('mevzuat_ara {"ifade":"ziynet alacağı"} ile kanundaki sözü ve maddeyi bulup konu ya da maddeler alanıyla yeniden sorun');
  expect(MevzuatAraGirdisi.safeParse(JSON.parse(/mevzuat_ara (\{[^}]*\})/u.exec(kisaysa)![1]!)).success).toBe(true);
  expect(konuYolu(null, false, null)).toBe("konu alanına 2–3 sözcük yazarak yeniden sorun");
  // Okunanların çoğu Danıştay kararıysa konuyu kısaltmak listeyi doldurmaz: hangi araç, hangi söz. Kaynak kendi sınırını koyduysa karar_ara da düşer, önerilmez.
  const adim = sonrakiAdim("karar_ara {}", "danistay", kisa);
  expect(adim).toBe("sonraki adım: okunan kararların çoğu Danıştay kararıdır, ana listeye girmez; karar_ara {} ile arayıp karar_getir ile metinlerini okuyun");
  expect(yasakSozBul(adim)).toEqual([]);
  expect(sonrakiAdim(null, "danistay", kisa)).toContain('(örn. konu: "psikolojik taciz"');
  // Süzgeç hepsini elediyse öneri konunun kendi sözcükleriyledir.
  expect(kapsam({ ...SIFIR, kisaKonu: "kasko sigortası" })).toContain("yeniden yazın (örn. kasko sigortası).");
  // İki sözcüklü konuya «2–4 sözcükle yazın» denmez, ilgisiz örnek verilmez.
  expect(kapsam({ ...SIFIR, konuKisa: true })).toContain("eş anlamlısı aranmaz: başka sözcükle yeniden sorun.");
  expect(kapsam({ ...SIFIR, konuKisa: true })).not.toMatch(/2–4 sözcük|tahliye taahhüdü/);
  // Yalnız Danıştay ya da genel kurul sorulduysa başka sözcük ana listeyi doldurmaz.
  expect(sonrakiAdim("karar_ara aracına aynı konuyu yazın", "gruplanmaz", YOL)).toBe("sonraki adım: sorulan mahkemenin kararları ana listeye girmez, aynı konuyu mahkeme yazmadan sorun ya da bütün künyeler için karar_ara aracına aynı konuyu yazın");
  expect(kapsamCumleleri(DURUM).join(" ")).not.toContain("Ana liste");
  // Karar bulundu ama sonucu okunamadı: «bulunamadı» denmez, konuyu yeniden yazmak önerilmez.
  const [okunamadi] = kapsamCumleleri({ ...DURUM, anaBos: { okunamayan: 2, adim: sonrakiAdim("karar_ara aracına aynı konuyu yazın", "sonucu_okunamadi", YOL) } });
  expect(okunamadi).toBe("Ana liste (sonuc_gruplari) boş: konusu mahkemenin kendi gerekçesinde geçen 2 Yargıtay dairesi kararı var, hiçbirinin sonucu okunamadı. İlgisi ölçülmeyen kararlar onun yerini tutmaz. Sonraki adım: kararları bulmak için karar_ara aracına aynı konuyu yazın, sonuçlarını karar_getir ile metinden okuyun.");
});

test("gosterilmeyen_karar_varken_farkli_sonuc_bulunamadi_denmez_sonuclari_yazilir", () => {
  const gosterilmeyen = { toplam: 7, disinda: 7, soz: "metni okunan 7 karar gösterilmedi (nedeni)", sonuclar: "4 onama, 3 bozma", kimlikler: new Set<string>() };
  const GIZLI = "Gösterilmeyen 7 kararın sonuçları: 4 onama, 3 bozma.";
  for (const durum of [TEK_TUR, { ...TEK_TUR, dagilimdaBaskaTur: true }, { tekTur: false, turSayisi: 1, sonucuOkunan: 1, okunamayan: 0 }, { tekTur: false, turSayisi: 0, sonucuOkunan: 0, okunamayan: 2 }, { tekTur: false, turSayisi: 2, sonucuOkunan: 5, okunamayan: 0 }]) {
    const c = kapsamCumleleri({ ...DURUM, ...durum, gosterilmeyen }).join(" ");
    expect(c).toContain(GIZLI);
    expect(c).not.toContain("farklı sonuç bulunamadı");
    expect(yasakSozBul(c)).toEqual([]);
  }
  // Yalnız ilgisi ölçülmeyen kararlar gösterildiyse onların aynı türde olması da bunu söyletmez.
  expect(kapsamCumleleri({ ...DURUM, ...TEK_TUR, anaBos: { okunamayan: 0, adim: "sonraki adım: x" } }).join(" ")).not.toContain("farklı sonuç bulunamadı");
  expect(kapsamCumleleri({ ...DURUM, ...TEK_TUR }).join(" ")).toContain("farklı sonuç bulunamadı");
});

test("konunun_yeri_bir_kez_aciklanir_etiketli_karar_gosterildiyse", () => {
  const acik = (d: KapsamDurumu): string[] => kapsamCumleleri(d).filter((c) => c.includes("konu_yeri"));
  const ETIKET =
    "Gruplara yalnız konusu mahkemenin kendi gerekçesinde ya da hükmünde geçen Yargıtay dairesi kararları girer; konu_alintisi oradaki cümledir, baştan atlanan yer «…» ile görünür (konu_yeri degerlendirme: yan yana; belirsiz: aynı cümlede ama dağınık). Bu, konunun çözüldüğünü ya da hangi tarafın desteklendiğini göstermez. " +
    "Yanılabilir: 26 Aralık 2026 kör okumasında hukuk dairelerinin 60 degerlendirme etiketinin 2'si, ceza dairelerinin 20'sinin 2'si yanlıştı; karara dayanmadan önce karar_getir ile metnini okuyun.";
  const NEDENLI =
    "İlgisi ölçülmeyen kararlar gruplara girmez; toplam en çok 3 tanesi ust_kararlar ve olculmeyen_kararlar bölümlerindedir, nedenini konu_yeri_nedeni yazar: Danıştay kör okumada ölçütü tutmadı (20 etiketin 3'ü yanlıştı), genel kurullar ve başka mahkemeler ölçülmedi.";
  expect(acik(DURUM)).toEqual([ETIKET, NEDENLI]);
  expect([acik({ ...DURUM, nedenliVar: false }), acik({ ...DURUM, yerVar: false })]).toEqual([[ETIKET], [NEDENLI]]);
  for (const c of acik(DURUM)) {
    expect(yasakSozBul(c)).toEqual([]);
    expect(c.replace("ilgisiz demek değildir", "")).not.toMatch(/ilgili|ilgisiz|%/);
  }
  for (const ek of [{ yerVar: false, nedenliVar: false }, { yerVar: false, nedenliVar: false, gosterilen: false }, { kararlarIstendi: false }]) expect(acik({ ...DURUM, ...ek }), JSON.stringify(ek)).toEqual([]);
});

/** Konu süzgecinin ölçülen sınırı. */
const SOZCUKLE = "Kararlar metindeki sözcüklerle seçildi, ilgileri doğrulanmadı; aralarında konuyla ilgisiz olanlar bulunabilir: dayanak göstermeden önce karar_getir ile metni okuyun.";

test("konuyla_secilen_kararlarin_ilgisi_dogrulanmadigi_en_basta_yazar", () => {
  expect(soylenemeyenCumleleri(DURUM)[0]).toBe(SOZCUKLE);
  // Yalnız madde sorulduysa o yol ölçülmedi; gösterilen karar yoksa söylenecek bir şey de yok.
  for (const ek of [{ konuVar: false, yalnizMadde: true }, { gosterilen: false }, { kararlarIstendi: false }]) expect(soylenemeyenCumleleri({ ...DURUM, ...ek }), JSON.stringify(ek)).not.toContain(SOZCUKLE);
  for (const d of BIRLESIMLER) expect(soylenemeyenCumleleri(d).indexOf(SOZCUKLE)).toBe(d.konuVar && d.gosterilen ? 0 : -1);
  // Gösterilenlerin ilgili olduğu varsayılmaz.
  for (const d of BIRLESIMLER) expect([...kapsamCumleleri(d), ...soylenemeyenCumleleri(d)].join("\n")).not.toMatch(/başka ilgili|ilgili \d+ karar|\d+ ilgili karar/);
});

test("hicbir_birlesimde_cumleler_birbiriyle_ve_durumla_celismez", () => {
  expect(BIRLESIMLER).toHaveLength((KUNYE_GELDI.length * SOGUK.length + KUNYE_YOK.length) * SICAK.length * GRUPLAR.length * LISTELER.length * 3);
  for (const d of BIRLESIMLER) {
    const m = [...kapsamCumleleri(d), ...soylenemeyenCumleleri(d)].join("\n");
    const dusenler = [d.sicakDustu, d.sogukDustu, d.canliDustu, d.arsivAramasiDustu, d.liste?.dustu ?? null];
    const dustu = dusenler.some((x) => x !== null);
    const listeden = (d.liste?.aday ?? 0) > 0;
    const olmali: RegExp[] = [];
    const olmamali: RegExp[] = [];
    // Kol düştüyse yanıt bunu iki listede de söyler ve boşluğu konunun yazımına bağlamaz; düşmediyse hiç söz etmez.
    if (dustu) {
      olmali.push(dusenler.includes(DUSTU) ? /kaynak HTTP 500 hatası verdi/ : /canlı arama(?:sı)? yapılamadı/);
      olmamali.push(/Aday karar çıkmadı/);
    } else olmamali.push(/yapılamadı|vermedi \(|eşlenemedi|bakılamadı(?!: bozma;)|aranamadı/);
    // Listeden aday geldiyse soğuk arşiv okunmuştur; gelmediyse sözü de aramaların eski sözüdür.
    if (listeden) olmamali.push(/Aday karar çıkmadı|bu soruda soğuk arşive bakılamadı|yapılmaz: oradan yalnız|yalnız sıcak arşivden gelir|yalnız aramalardan geldi/);
    else olmamali.push(/madde listesindekiler|tanesine bakıldı|payını göstermez/);
    (d.liste !== null && !listeden ? olmali : olmamali).push(/Madde listesinden karar gelmedi/);
    if (d.liste !== null && d.liste.dustu !== null) olmamali.push(/Sayılan arşiv kararları arasında/);
    if (!d.dagilimIstendi) olmamali.push(/dağılımda başka|dagilim bölümüne/);
    ((d.liste?.eksik.length ?? 0) > 0 ? olmali : olmamali).push(/bu türlerde karar olmadığı söylenemez/);
    // «Farklı sonuç bulunamadı» ancak bakılmamış ya da başka yerde sayılmış tür yoksa.
    if (d.dagilimdaBaskaTur || (d.liste?.eksik.length ?? 0) > 0 || (d.liste?.dustu ?? null) !== null) olmamali.push(/farklı sonuç bulunamadı/);
    // Arşive eksik bakıldı: bir kolu düştü, Danıştay arşivinin bir dönemi aranmadı ya da kaynak arşivin günlerinden daha çok karar bildirdi. Yalnız yeni kararlar aranamadıysa arşiv için bir şey söylenmez.
    const kesik = (d.canliEksik?.kesik === true && d.canliEksik.arsivde) || d.arsivDonemi?.kesik === true;
    const atlanan = (d.canliEksik?.atlanan ?? 0) + (d.arsivDonemi?.atlanan ?? 0);
    // «Kaynak karar bildirmedi» ancak bakılmayan dönem ve okunamayan künye yoksa.
    if ((d.canliDustu ?? d.arsivAramasiDustu) !== null) olmamali.push(/aranan dönemlerde \S+ kararı bildirmedi/);
    if (atlanan > 0 || d.aranmayan !== null || d.danistayArsivi !== null || d.canliEksik?.kesik === true || kesik) olmamali.push(/aranan dönemlerde \S+ kararı bildirmedi/);
    (kesik ? olmali : olmamali).push(/Arşive eksik bakıldı: (?:kaynak \d+ karar bildirdi, )?yalnız en yeni/);
    const arsivEksik =
      kesik || atlanan > 0 || d.kuyrukEksik || d.metinSiniri || (d.liste?.eksik.length ?? 0) > 0 || [d.sicakDustu, d.sogukDustu, d.arsivAramasiDustu, d.arsivAramasi || d.liste?.aramaYerine === true ? null : d.canliDustu, d.danistayArsivi, d.liste?.dustu ?? null].some((x) => x !== null);
    (arsivEksik ? olmali : olmamali).push(/^Arşive (?:eksik bakıldığı|bakılamadığı) için/m);
    (d.canliDustu !== null ? olmali : olmamali).push(/canlı kaynakta aranamadığı için bu yanıt, o dönemde yeni karar olmadığını göstermez/);
    if (d.canliDustu !== null) olmamali.push(/en yeni künye|yeni karar yok|Canlı kaynak .* karar bildirdi/);
    if (d.canliKunye > 0) olmamali.push(/Aday karar çıkmadı/);
    // «Metni okunan N karar» yalnız elenenlerin sözüdür; sayılan yoksa «başka karar» denmez.
    olmamali.push(/Metni okunan \d+ kararın hiçbirinin/);
    if (d.sonucuOkunan + d.okunamayan === 0) olmamali.push(/başka karar/);
    // Gelen karar sayısız kalmaz ve «arşivdekiler yok» denmez; bakılamayan yer için sıfır yazılmaz.
    if (d.sogukEslesen > 0) olmali.push(/okunur \(bu soruda 7 karar\)/);
    if (d.sicakAday > 0) olmali.push(d.sicakElenen === 0 ? /12 aday karar geldi[.;]/ : new RegExp(`12 aday karar geldi, ${d.sicakElenen} tanesi sayılmadı[.;]`));
    // Elenen kararın sayısı her cümlede aynıdır ve «gelmedi» diye okunmaz.
    if (d.elenen > 0) {
      olmali.push(new RegExp(`^Metni okunan ${d.elenen} karar${d.sonucuOkunan + d.okunamayan === 0 ? "ın hiçbiri" : ""} sayılmadı: `, "m"));
      olmamali.push(/Aday karar çıkmadı|0 aday/);
    } else olmamali.push(/sayılmadı/);
    if (d.sicakAday + d.sogukEslesen > 0 || listeden) olmamali.push(/Arşive bakılamadı|arşivdeki kararlar bu yanıtta yok/);
    if (d.sogukEslesen === 0 && (d.sogukDustu !== null || (d.canliDustu !== null && !d.arsivAramasi))) olmamali.push(/okunur \(bu soruda 0 karar\)/);
    if (d.sicakAday === 0 && d.sicakDustu !== null) olmamali.push(/0 aday/);
    if (/okunur \(bu soruda \d+ karar\)/.test(m)) olmamali.push(/bakılamadı(?!: bozma;)/);
    // `karma` tek başına da birden çok sonucu anlatır: yanında «farklı sonuç yok» anlamında söz bulunmaz.
    if (d.karmaVar) olmamali.push(/farklı sonuç (?:görünmemesi|bulunamadı)/);
    for (const r of olmali) if (!r.test(m)) expect.fail(`${r} yok: ${JSON.stringify(d)}\n${m}`);
    for (const r of olmamali) if (r.test(m)) expect.fail(`${r} var: ${JSON.stringify(d)}\n${m}`);
  }
});

test("dusme_nedenleri_turkce_yazar", () => {
  for (const ad of ["zaman_asimi", "hiz_siniri", "istek_payi_bitti", "kaynak_aktif_degil", "tarih_gelecekte", "tarih_araligi_bos", "daire_belirsiz", "okuma_kotasi", "baglanti_kesildi", "bekci_durumu_okunamadi", "jeton_yok", "kuyruk_dolu", "sure_kalmadi", "son_tarih_okunamadi", "mahkeme_belirsiz", "kapi_hatasi"])
    for (const c of [{ sicakDustu: ad, sogukDustu: ad }, { sicakDustu: ad, sicakAday: 0, sogukEslesen: 0, sogukDustu: ad }].flatMap((ek) => kapsamCumleleri({ ...DURUM, ...ek, canliToplam: null, canliDustu: ad, ...arsivDustu(ad) }))) {
      expect(c).not.toContain(ad);
      expect(yasakSozBul(c), c).toEqual([]);
    }
});

test("hicbir_birlesimde_yasak_soz_yok", () => {
  const ikili = [false, true];
  const hepsi = carp(
    LISTESIZ,
    ikili.flatMap((konuVar) => ikili.map((yalnizMadde) => ({ konuVar, yalnizMadde }))),
    [null, son("2021-11-02", "2021-11-01", 40)].flatMap((yargitay) => [null, DUSTU].map((dustu) => ({ sogukSonTarih: { yargitay, danistay: null }, sonTarihDustu: { yargitay: yargitay === null ? dustu : null, danistay: dustu } }))),
    ikili.map((v) => ({ metinSiniri: v, kesikOzet: v, dislamaVar: v, tekSoz: v, konuTirnakli: v, ilkDerece: v ? 2 : 0, sorulanMahkeme: v ? "Danıştay" : null, mahkemeler: v ? AYM.mahkemeler : DURUM.mahkemeler })),
    ikili.map((istisnaBakildi) => ({ istisnaBakildi })),
    ikili.map((kararlarIstendi) => ({ kararlarIstendi })),
  );
  const gorulen = new Set<string>();
  expect(hepsi).toHaveLength(LISTESIZ.length * 128);
  for (const d of [...hepsi, ...BIRLESIMLER, ...["6098 m.1", "6098 m.2"].flatMap((_, i, l) => carp(BIRLESIMLER.filter((x) => x.liste !== null).slice(0, 200), [true, false].map((suzgecli) => ({ liste: { ...LISTE, maddeler: l.slice(i), suzgecli } }))))]) {
    const [k, s] = [kapsamCumleleri(d), soylenemeyenCumleleri(d)];
    // Şema iki listenin de boş olmamasını ister; aynı cümle iki kez yazılmaz.
    if (k.length === 0 || s.length === 0 || new Set([...k, ...s]).size !== k.length + s.length) throw new Error(JSON.stringify(d));
    for (const c of [...k, ...s]) gorulen.add(c);
  }
  KarsiTezSonucu.shape.kapsam.parse(kapsamCumleleri(DURUM));
  for (const c of gorulen) {
    expect(yasakSozBul(c), c).toEqual([]);
    expect(c, c).not.toMatch(/undefined|null|NaN|haklı|yerleşik|lehe|aleyhe/);
    expect(c, c).toMatch(/^\p{Lu}.*\.$/u);
  }
});
