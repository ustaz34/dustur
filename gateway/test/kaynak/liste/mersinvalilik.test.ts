// Mersin Valiliği genel emirleri: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Tablonun yapısı (numara, tarih ve sayı, sonraki kararın tarihi, konu) 25 Aralık 2026'da kaydedilen sayfanınkidir; içerik uydurmadır.

import { expect, test } from "vitest";

import { adaptorBul } from "../../../src/kaynak/kayit";
import { istemciYap } from "../yardimci";
import { arac, kimlikler, listele, notlar, sayac, sayacOgeyeEsit, YASAK_YOL, YURURLUK_NOTU } from "./duzen";

const KURUM = "mersinvalilik";
const LISTE = "https://www.mersin.gov.tr/genelemirler";
const KLASOR = "/kurumlar/mersin.gov.tr/Genelgeler Yonergeler/GenelEmirler";
const ROBOTS_NOTU = "belge robots.txt ile kapalı, resmî bağlantıdan okuyun";

const baglanti = (dosya: string, ad: string): string => `<a href="${dosya.includes("/") || dosya === "" || dosya === "#" ? dosya : `${KLASOR}/${dosya}`}" target="_blank">${ad}</a>`;
const hucreli = (no: string, tarih: string, sonraki: string, konu: string): string => `<tr> <td class="xl70">${no}</td> <td class="xl71">${tarih}</td> <td class="xl73">${sonraki || "&nbsp;"}</td> <td class="xl72"><span>${konu}</span></td> </tr>`;
const satir = (no: string, tarih: string, konu: string, { sonraki = "", dosya = `ornek_${no.replace(/\D+/g, "_")}.pdf` } = {}): string => hucreli(no, tarih, sonraki, baglanti(dosya, konu));
const MENU = ["GENELGELER", "İL KURUL MEVZUATI", "YÖNERGELER"].map((ad) => `<tr><td colspan="4"><a href="/ornek-${ad.length}">${ad}</a></td></tr>`).join("");
const sayfa = (...satirlar: string[]): string =>
  `<!DOCTYPE html><html><body><nav><a href="/genelemirler">Genel Emirler</a> <span>25.12.2026</span></nav><table><tbody><tr><td>GENEL EMİR NO</td><td>GENEL EMİR TARİH-SAYI</td><td>SONRAKİ KARAR TARİH-SAYI</td><td>KONUSU</td></tr>${satirlar.join(" ")}<tr><td colspan="4">DİĞER</td></tr>${MENU}</tbody></table><a href="">Kullanım ve Gizlilik</a></body></html>`;
const UC = [satir("2026/2", "15.05.2026", "Örnek Alanlara Girişin Yasaklanması"), satir("2025/4", "04.09.2025 - 174150", "Örnek Yerlerde Satış"), satir("2022/2", "25.02.2022-36776", "Örnek Araçların Kullanımı")];

test("liste: numara ve tarih ilk iki sütundan; menü satırı ne belge ne okunamayan satırdır", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...UC), 3);
  expect(s.ogeler[0]).toMatchObject({
    tip: "kurum_belgesi",
    kurum: "Mersin Valiliği",
    tur: "MERSIN_GENEL_EMRI",
    kimlik: "mersinvalilik:2026-2",
    sayi: "2026/2",
    tarih: "2026-05-15",
    baslik: "Örnek Alanlara Girişin Yasaklanması",
    metin_durumu: "verilmiyor",
    resmi_link: "https://www.mersin.gov.tr/kurumlar/mersin.gov.tr/Genelgeler%20Yonergeler/GenelEmirler/ornek_2026_2.pdf",
    tr_uri: "tr://kurul/mersinvalilik/2026-2",
  });
  expect(s.ogeler.map((o) => [o.sayi, o.tarih])).toEqual([["2026/2", "2026-05-15"], ["2025/4", "2025-09-04"], ["2022/2", "2022-02-25"]]);
});

test("emir_numarasinin_yazilisi: üç yazım da aynı kimliktir", async () => {
  for (const no of ["2026/04", "2026-4", "2026 / 4"]) expect((await listele(KURUM, sayfa(satir(no, "01.06.2026", "Örnek")))).ogeler.map((o) => [o.kimlik, o.sayi, o.tarih]), no).toEqual([["mersinvalilik:2026-4", "2026/4", "2026-06-01"]]);
});

test("ikinci_tarih_sutunu_alinmaz: emrin kendi tarihi verilir, sonraki kararınki değil", async () => {
  const s = await sayacOgeyeEsit(
    KURUM,
    sayfa(
      satir("2022/2", "25.02.2022-36776", "Örnek A", { sonraki: "21.02.2022" }),
      satir("2021/2", "08.04.2021-8294", "Örnek B", { sonraki: "31.03.2021-5790" }),
      satir("2020/1", "03.05.2020-12", "2020/1 - Örnek C, 01.02.2019 tarihli karar", { sonraki: "04.06.2020-7494" }),
      satir("", "11.06.2025 - 164527", "Örnek D", { sonraki: "12.07.2025-11", dosya: "ornek_d.pdf" }),
    ),
    4,
  );
  expect(s.ogeler.map((o) => [o.sayi, o.tarih])).toEqual([["2022/2", "2022-02-25"], ["2021/2", "2021-04-08"], ["2020/1", "2020-05-03"], [null, "2025-06-11"]]);
});

test("bozuk_yil_tahmin_edilmez: tarih boş kalır, yerine sonraki kararın tarihi de yazılmaz", async () => {
  for (const sonraki of ["", "14.03.2018-5"]) {
    const s = await sayacOgeyeEsit(KURUM, sayfa(satir("2018/1", "17.10.2018-27745", "Örnek A"), satir("2017/3", "13.02.20217", "Örnek B", { sonraki })), 2);
    expect(s.ogeler[1], sonraki).toMatchObject({ kimlik: "mersinvalilik:2017-3", tarih: null });
  }
  const d = arac(KURUM, sayfa(satir("2018/1", "17.10.2018-27745", "Örnek A"), satir("2017/3", "13.02.20217", "Örnek B")));
  expect(notlar(await d.ara())).toContain("tarihi yazmıyor");
  const suzulen = await d.ara({ tarih_baslangic: "2018-01-01" });
  expect(kimlikler(suzulen)).toEqual(["mersinvalilik:2018-1"]);
  expect(notlar(suzulen)).toContain("tarihi okunamayan 1 belge tarih süzgecine girmedi");
});

test("numarasiz_emir_listede: kimliği dosya adından okunur ve listeden geri bulunur", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(UC[0]!, satir("", "11.06.2025 - 164527", "Örnek Numarasız Emir", { dosya: "Örnek_Yasağı.pdf" }), UC[1]!), 3);
  const [, emir] = s.ogeler;
  expect(emir).toMatchObject({ sayi: null, tarih: "2025-06-11", baslik: "Örnek Numarasız Emir", kimlik: expect.stringMatching(/^mersinvalilik:bornek-yasagi-[0-9a-z]{8}$/) });
  const d = arac(KURUM, sayfa(UC[1]!, UC[0]!, satir("", "11.06.2025 - 164527", "Örnek Numarasız Emir", { dosya: "Örnek_Yasağı.pdf" })));
  expect(await d.getir(emir!.kimlik)).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: emir!.kimlik, baslik: "Örnek Numarasız Emir" }] });
  // Numarası listede olmayan emir, numarası yazmayan satır olabilir.
  expect(await d.getir("2024/9")).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
});

test("dusen_satir_soylenir: bağlantısı bozulan satır sayılır, numarası ardındaki tarihli emre geçmez", async () => {
  const NUMARASIZ = satir("", "11.06.2025 - 164527", "Örnek Numarasız Emir", { dosya: "ornek.pdf" });
  for (const dosya of ["", "#", "/ornek-sayfa", "https://ornek.invalid/kurumlar/ornek.pdf"]) {
    const kayip = satir("2025/4", "04.09.2025 - 174150", "Örnek Yerlerde Satış", { dosya });
    // Kayıp satırın ardından gelen numarasız emir onun numarasını almaz; bozuk bağlantı satırları ayırmıyorsa tarih de yazılmaz.
    const HALLER: [string, [string | null, string | null]][] = [
      [sayfa(UC[0]!, kayip, UC[2]!), ["2022/2", "2022-02-25"]],
      [sayfa(UC[0]!, kayip, NUMARASIZ), [null, dosya.endsWith(".pdf") ? "2025-06-11" : null]],
      [sayfa(UC[0]!, NUMARASIZ, kayip), [null, "2025-06-11"]],
    ];
    for (const [i, [bozuk, kalan]] of HALLER.entries()) {
      expect(sayac(KURUM, bozuk)).toBe(3);
      const s = await listele(KURUM, bozuk);
      expect(s, `${dosya} ${i}`).toMatchObject({ toplam: 2, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
      expect(s.ogeler.map((o) => [o.sayi, o.tarih]), `${dosya} ${i}`).toEqual([["2026/2", "2026-05-15"], kalan]);
      const z = await arac(KURUM, bozuk).ara({ sorgu: "örnek" });
      expect(z.sonuclar).toHaveLength(2);
      expect(notlar(z)).toContain(`listede 3 satır var, 1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
    }
  }
});

test("yasak_yola_istek_gitmez: her yanıt yalnız liste sayfasından, belgenin kapalı olduğunu yazarak", async () => {
  const d = arac(KURUM, sayfa(...UC));
  for (const z of [await d.getir("2026/2"), await d.getir("tr://kurul/mersinvalilik/2026-2"), await d.getir("Genel Emir No: 2026/02")]) {
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "mersinvalilik:2026-2", resmi_link: expect.stringMatching(YASAK_YOL) }] });
    expect(notlar(z)).toContain(ROBOTS_NOTU);
  }
  for (const g of [{}, { sorgu: "2026/2" }, { sorgu: "girişin yasaklanması" }]) expect(kimlikler(await d.ara(g))).toContain("mersinvalilik:2026-2");
  expect(new Set(d.istekler())).toEqual(new Set([LISTE]));
  // Uyarlayıcı da istek kurmaz: metnin kapalı olduğu istekten önce söylenir.
  const { istemci, ag } = istemciYap(KURUM, () => new Response("yok", { status: 404 }));
  const adres = (await listele(KURUM, sayfa(...UC))).ogeler[0]!.resmi_link;
  await expect(adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
  expect(ag.cagri).toBe(0);
});

/** Numarası ve tarihi yalnız sütunda yazan emirler: başlık ne ili ne yılı söyler. */
const NUMARASIZ_2025 = satir("", "11.06.2025 - 164527", "Örnek Numarasız Emir", { dosya: "ornek_numarasiz.pdf" });

test("il_ve_belge_adiyla_sorulan_numara: listede duran emir bulunur, olmayan numara için de numara yolu işler", async () => {
  const d = arac(KURUM, sayfa(...UC, NUMARASIZ_2025));
  for (const sorgu of ["Mersin Valiliği 2025/4 sayılı genel emri", "MERSİN VALİLİĞİNİN 2025/04 SAYILI GENEL EMRİ", "Mersin Valiliği'nin 2025-4 numaralı emri", "Mersin 2025/4", "2025/4 nolu emir", "genel emir 2025 / 4 (Mersin)", "04.09.2025 tarihli ve 2025/4 sayılı genel emir", "Mersin Valiliğinin 4/9/2025 TARİH VE 2025/4 SAYILI Genel Emri", "2025/4 sayılı ve 4 Eylül 2025 tarihli genel emir"]) {
    for (const z of [await d.ara({ sorgu }), await d.getir(sorgu)]) expect([z.durum, kimlikler(z)], sorgu).toEqual(["sonuc_var", ["mersinvalilik:2025-4"]]);
  }
  expect(await d.ara({ sorgu: "Mersin Valiliği 2024/9 sayılı genel emri" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" }); // numarası yazmayan emir o olabilir
  expect(kimlikler(await d.ara({ sorgu: "2025/4 yerlerde satış" }))).toEqual(["mersinvalilik:2025-4"]);
});

test("yalniz_tarihli_atif: numarası yazmayan atıfta tarih süzgeci önerilir, öneri emri bulur", async () => {
  const kalabalik = Array.from({ length: 11 }, (_, i) => satir(`2024/${i + 1}`, "05.01.2024 - 1", "Örnek Yasak"));
  const d = arac(KURUM, sayfa(...UC, ...kalabalik));
  const ONERI = "sorgudaki tarih başlıklarda arandı, emrin kendi tarihi değildir; tarih süzgeciyle sorun";
  // Ayı yazıyla yazılan tarihin yılı ayrı sözdür: o yılın emirleri de verilir, eşleşme sayılmadan.
  for (const [sorgu, verilen] of [["04.09.2025 tarihli genel emir", []], ["4/9/2025 tarihli satış emri", []], ["Mersin Valiliğinin 4 Eylül 2025 tarihli emri", ["mersinvalilik:2025-4"]]] as const) {
    const z = await d.ara({ sorgu });
    expect(kimlikler(z), sorgu).toEqual(verilen);
    expect(notlar(z), sorgu).toContain(`${ONERI}: tarih_baslangic ve tarih_bitis 2025-09-04, sorguda tarih olmadan`);
  }
  expect(kimlikler(await d.ara({ sorgu: "genel emir", tarih_baslangic: "2025-09-04", tarih_bitis: "2025-09-04" }))).toEqual(["mersinvalilik:2025-4"]);
  // Takvimde olmayan gün süzgece yazılmaz, okura söylenir.
  const n = notlar(await d.ara({ sorgu: "31.02.2025 tarihli genel emir" }));
  expect(n).toContain("sorgudaki tarih takvimde yok ya da okunamadı; tarihi düzeltip tarih süzgeciyle sorun");
  expect(n).not.toContain("tarih_baslangic");
  // Numara yazan atıf numarasıyla bulunur; tarihsiz sorguda ve başka ilin emrinde öneri yoktur.
  for (const sorgu of ["04.09.2025 tarihli ve 2025/4 sayılı genel emir", "satış", "genel emirler", "Ankara 04.09.2025 tarihli genel emir"]) expect(notlar(await d.ara({ sorgu })), sorgu).not.toContain("tarih süzgeciyle sorun");
});

test("yilla_sorulan_emirler: yalnız o yılın emirleri; yıl numaradan, numara yoksa tarihten", async () => {
  const d = arac(KURUM, sayfa(...UC, NUMARASIZ_2025));
  const IKI = ["mersinvalilik:2025-4", expect.stringMatching(/^mersinvalilik:bornek-numarasiz-/)];
  for (const sorgu of ["2025", "2025 genel emirleri", "2025 yılı genel emirleri", "Mersin Valiliğinin 2025 yılında çıkardığı emirler", "2025'in emirleri"]) {
    const z = await d.ara({ sorgu });
    expect([z.durum, kimlikler(z)], sorgu).toEqual(["sonuc_var", IKI]);
    expect(notlar(z), sorgu).toContain("yalnız 2025 yılının emirleri");
    if (!sorgu.includes("çıkardığı")) expect(notlar(z), sorgu).not.toContain("bulunmadı"); // yılın adı da emrin adı da başlıkta aranmaz
  }
  // Başlığı başka bir yılı anan emir o yılın emri değildir; konusuyla sorulunca bulunur.
  const anan = arac(KURUM, sayfa(...UC, satir("2024/7", "20.12.2024 - 9", "2025 Yılı Örnek Sezonu")));
  expect(kimlikler(await anan.ara({ sorgu: "2025 genel emirleri" }))).toEqual(["mersinvalilik:2025-4"]);
  expect(kimlikler(await anan.ara({ sorgu: "2025 yılı örnek sezonu" }))).toEqual(["mersinvalilik:2024-7"]);
  expect(kimlikler(await d.ara({ sorgu: "2025 satış" }))).toEqual(["mersinvalilik:2025-4"]);
  expect(kimlikler(await d.ara({ sorgu: "2022 ve 2026 genel emirleri" }))).toEqual(["mersinvalilik:2026-2", "mersinvalilik:2022-2"]);
  const yok = await d.ara({ sorgu: "2019 genel emirleri" });
  expect(yok).toMatchObject({ durum: "sonuc_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
  expect(notlar(yok)).toContain("listede 2019 yılının emri yok");
  // Konusu tutmayan sorgu, o yılın emirleri dururken «o yılın emri yok» demez.
  const kalabalik = await arac(KURUM, sayfa(...Array.from({ length: 11 }, (_, i) => satir(`2025/${i + 1}`, "04.09.2025 - 1", "Örnek Yasak")))).ara({ sorgu: "2025 avlanma" });
  expect(kalabalik).toMatchObject({ durum: "sonuc_yok", sonuclar: [] });
  expect(notlar(kalabalik)).not.toContain("yılının emri yok");
  expect(notlar(kalabalik)).toContain("hiçbir başlıkta bulunmadı");
});

test("yil_ve_tarih_suzgeci_birlikte: süzgecin elediği emir için «listede yok» denmez", async () => {
  const d = arac(KURUM, sayfa(...UC, NUMARASIZ_2025, satir("2017/3", "13.02.20217", "Örnek Bozuk Yıl")));
  for (const [sorgu, tarih, kac] of [
    ["2017 genel emirleri", { tarih_baslangic: "2017-01-01", tarih_bitis: "2017-12-31" }, 1],
    ["2026 genel emirleri", { tarih_baslangic: "2026-06-01" }, 1],
    ["2025 genel emirleri", { tarih_baslangic: "2025-10-01" }, 2],
  ] as const) {
    const z = await d.ara({ sorgu, ...tarih });
    expect(z, sorgu).toMatchObject({ sonuclar: [], agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z), sorgu).toContain(`listede ${sorgu.slice(0, 4)} yılının ${kac} emri var, tarih süzgecine girmedi`);
    expect(notlar(z), sorgu).not.toContain("yılının emri yok");
  }
  expect(kimlikler(await d.ara({ sorgu: "2025 genel emirleri", tarih_baslangic: "2025-09-01" }))).toEqual(["mersinvalilik:2025-4"]);
  // Yılı bilinmeyen emri tarih süzgeci de eler: o yılın olabilir.
  const yilsiz = await arac(KURUM, sayfa(...UC, satir("", "", "Örnek Tarihsiz .2026", { dosya: "tarihsiz.pdf" }))).ara({ sorgu: "2019 genel emirleri", tarih_baslangic: "2019-01-01" });
  expect(yilsiz).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  expect(notlar(yilsiz)).toContain("1 emrin yılı listede kesin yazmıyor");
});

test("baska_ilin_adi: o ilin emri bu listede bulunmuş sayılmaz", async () => {
  const d = arac(KURUM, sayfa(...UC));
  for (const sorgu of ["Giresun 2025/4", "Giresun Valiliği 2025/4 sayılı genel emri", "Şanlıurfa 2025 genel emirleri", "Ankara Valiliği genel emirleri", "Adana'nın satış emri"]) {
    const z = await d.ara({ sorgu });
    expect([z.durum, z.sonuclar], sorgu).toEqual(["sonuc_yok", []]);
    expect(notlar(z), sorgu).toContain("mersinvalilik yalnız kendi ilinin emirlerini taşır");
  }
  // İl adı başlıkta geçiyorsa konudur.
  expect(kimlikler(await arac(KURUM, sayfa(UC[0]!, satir("2025/1", "05.01.2025 - 7", "Örnek Adana Yolunda Bekleme"))).ara({ sorgu: "Adana yolu" }))).toEqual(["mersinvalilik:2025-1"]);
});

test("basliktaki_tarih_emrin_tarihi_degildir: emin olunmayan tarih boş kalır", async () => {
  const ATIF = "Örnek Yasağına İlişkin 01.02.2016 tarihli Emrin Değişikliği";
  const HALLER: [string, string, string, string, string | null][] = [
    ["2017/3", "13.02.20217", ATIF, "", null],
    ["2017/3", "13.02.20217", "Örnek Yasağı 01.02.2016", "", null],
    ["2017/3", "13.02.2017-12", ATIF, "", "2017-02-13"],
    ["", "11.06.2025 - 164527", ATIF, "", "2025-06-11"],
    ["", "11.06.2025 - 164527", "Örnek Yasağının Değiştirilmesi 01.02.2016", "", null], // önceki satırın mı, başlığın mı: bilinmez
    ["", "11.06.2005 - E-83116987-164527", "Örnek", "14.03.2004-5", "2005-06-11"],
    ["", "11.06.2005 tarih ve 164527 sayılı", "Örnek", "14.03.2004-5", "2005-06-11"],
  ];
  for (const [no, tarih, konu, sonraki, beklenen] of HALLER) {
    const s = await sayacOgeyeEsit(KURUM, sayfa(UC[0]!, satir(no, tarih, konu, { sonraki, dosya: "ornek.pdf" }), UC[2]!), 3);
    expect(s.ogeler.map((o) => o.tarih), `${tarih} | ${konu} | ${sonraki}`).toEqual(["2026-05-15", beklenen, "2022-02-25"]);
  }
  expect(notlar(await arac(KURUM, sayfa(satir("2017/3", "13.02.20217", ATIF))).ara())).toContain("Tarihi boş olan emrin listede kesin okunur bir tarihi yazmıyor");
  // Bağlantısı bozulan numarasız emrin tarihi, ardındaki numarasız emre geçmez.
  for (const dosya of ["", "#", "/ornek-sayfa"]) {
    const s = await listele(KURUM, sayfa(UC[0]!, satir("", "10.01.2020 - 5", "Örnek Kayıp Emrin Uzunca Konusu", { dosya }), NUMARASIZ_2025));
    expect([s.okunamayan_satir, s.ogeler.map((o) => o.tarih)], dosya).toEqual([1, ["2026-05-15", null]]);
    // Önceki satır numaralıysa numarasız emrin yalnız başlığına bakılır: oradaki tarih de alınmaz.
    for (const konu of [ATIF, "01.02.2016 tarihli Emrin Değişikliği", "Örnek Yasağı 01.02.2016"]) {
      const n = await listele(KURUM, sayfa(UC[0]!, satir("2025/4", "04.09.2025 - 174150", "Örnek Yerlerde Satış", { dosya }), satir("", "11.06.2025 - 164527", konu, { dosya: "ornek.pdf" })));
      expect([n.okunamayan_satir, n.ogeler.map((o) => o.tarih)], `${dosya} ${konu}`).toEqual([1, ["2026-05-15", null]]);
    }
  }
});

test("tek_haneli_gun: numara da tarih de okunur", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(satir("2017/1", "3.2.2017 - 41", "Örnek A"), satir("", "7.11.2016", "Örnek B", { dosya: "b.pdf" })), 2);
  expect(s.ogeler.map((o) => [o.sayi, o.tarih])).toEqual([["2017/1", "2017-02-03"], [null, "2016-11-07"]]);
});

test("emrin_yururlugu_soylenmez: söz her yanıttadır", async () => {
  const d = arac(KURUM, sayfa(...UC));
  for (const z of [await d.ara(), await d.ara({ sorgu: "2026/2" }), await d.ara({ sorgu: "ormana girmek yasak mı" }), await d.getir("2026/2"), await d.getir("2019/9"), await arac(KURUM, "<html></html>").ara()]) expect(notlar(z)).toContain(YURURLUK_NOTU);
});

test("tur_sozu_konu_sayilmaz: «genel emir», valilik ve il adı başlıkta aranmaz", async () => {
  const d = arac(KURUM, sayfa(...UC));
  for (const sorgu of ["girişin yasaklanması genel emri", "Mersin girişin yasaklanması", "Mersin Valiliği girişin yasaklanması genel emirleri"]) expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual(["mersinvalilik:2026-2"]);
  const z = await d.ara({ sorgu: "Mersin genel emirleri" });
  expect(z.sonuclar).toHaveLength(3);
  expect(notlar(z)).toContain("sorguda yalnız belge türü yazıyor; listenin tamamı verildi");
});
