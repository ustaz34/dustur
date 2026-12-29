// Listesi canlı okunan kurumların kimlikleri ve manifest ayarı (Tur 13 ve 17, Görev 1): `src/kurumlar.ts`. Saf mantık, Node ortamı. Bütün örnekler sentetiktir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, test } from "vitest";

import { LISTE_KURUMLARI, belgeKimligi, bultenKurumuMu, dosyaKimligi, kurumKimligiCoz, listeAyari, listeKurumuMu, sayiKimligi, type ListeBelgeAyari, type SatirSayaci, type ListeKurumu } from "../src/kurumlar";
import { ayristir } from "../src/tr-uri";
import manifestler from "../src/uretilen/manifestler.json";

const UUID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const KARAR_ADRESI = `https://www.rekabet.gov.tr/Karar?kararId=${UUID}`;

describe("kimlik_cozumu", () => {
  test.each<[ListeKurumu, string, string, string]>([
    ["reklam", "374", "reklam:374", "374"],
    ["reklam", "374 sayılı", "reklam:374", "374"],
    ["reklam", "374 SAYILI", "reklam:374", "374"],
    ["reklam", "  374  ", "reklam:374", "374"],
    ["reklam", "reklam:374", "reklam:374", "374"],
    ["reklam", "tr://kurul/reklam/374", "reklam:374", "374"],
    ["reklam", "  tr://kurul/reklam/374\n", "reklam:374", "374"],
    ["reklam", " reklam:374", "reklam:374", "374"],
    ["reklam", "9999", "reklam:9999", "9999"],
    ["spk", "2026/92", "spk:2026-92", "2026/92"],
    ["spk", "2026-92", "spk:2026-92", "2026/92"],
    ["spk", "2026/05", "spk:2026-5", "2026/5"],
    ["spk", "2026 / 92", "spk:2026-92", "2026/92"],
    ["spk", "2026 - 92 sayılı", "spk:2026-92", "2026/92"],
    ["spk", "spk:2026-92", "spk:2026-92", "2026/92"],
    ["spk", "tr://kurul/spk/2026-92", "spk:2026-92", "2026/92"],
    ["rekabet", "26-32/939-397", "rekabet:26-32-939-397", "26-32/939-397"],
    ["rekabet", "26-32-939-397", "rekabet:26-32-939-397", "26-32/939-397"],
    ["rekabet", "26-32 / 939-397", "rekabet:26-32-939-397", "26-32/939-397"],
    ["rekabet", "13-07/70-39", "rekabet:13-07-70-39", "13-07/70-39"], // toplantı numarasının sıfırı numaranın parçasıdır
    ["rekabet", "rekabet:26-32-939-397", "rekabet:26-32-939-397", "26-32/939-397"],
    ["rekabet", "tr://kurul/rekabet/26-32-939-397", "rekabet:26-32-939-397", "26-32/939-397"],
    ["rtuk", "2026/45-5", "rtuk:2026-45-5", "2026/45-5"],
    ["rtuk", "2026-45-5", "rtuk:2026-45-5", "2026/45-5"],
    ["rtuk", "2026 / 45 - 05 sayılı", "rtuk:2026-45-5", "2026/45-5"],
    ["rtuk", "tr://kurul/rtuk/2026-45-5", "rtuk:2026-45-5", "2026/45-5"],
    ["tbb", "2026/907", "tbb:2026-907", "2026/907"],
    ["tbb", "tbb:2026-907", "tbb:2026-907", "2026/907"],
    ["csgb", "2026-2027", "csgb:2026-2027", "2026-2027"], // dönemin tiresi numaranın kendisidir
    ["csgb", "tr://kurul/csgb/2026-2027", "csgb:2026-2027", "2026-2027"],
    ["csgb", "2026 - 2027", "csgb:2026-2027", "2026-2027"], // sitenin yazdığı biçim
    ["cigm", "169", "cigm:169", "169"],
    ["cigm", "5/2", "cigm:5-2", "5/2"],
    ["cigm", "5-2", "cigm:5-2", "5/2"],
    ["cigm", "cigm:5-2", "cigm:5-2", "5/2"],
    ["higm", "169 sayılı", "higm:169", "169"],
    ["higm", "2026/2", "higm:2026-2", "2026/2"],
    ["bilirkisilik", "tr://kurul/bilirkisilik/5-2", "bilirkisilik:5-2", "5/2"],
    ["arabuluculuk", "2026", "arabuluculuk:2026", "2026"],
    ["arabuluculuk", "arabuluculuk:2026", "arabuluculuk:2026", "2026"],
    ["tihek", "2026/95", "tihek:2026-95", "2026/95"],
    ["tihek", "2026 - 0095", "tihek:2026-95", "2026/95"],
    ["tihek", "tihek:2026-95", "tihek:2026-95", "2026/95"],
    ["tihek", "tr://kurul/tihek/2026-95", "tihek:2026-95", "2026/95"],
    ["tihek", "2026/95 sayılı TİHEK kararı", "tihek:2026-95", "2026/95"],
    ["tihek", "TİHEK Kurul Kararı No: 2026/95", "tihek:2026-95", "2026/95"],
    ["bursabelediye", "i00.y.001", "bursabelediye:İ00.Y.001", "İ00.Y.001"],
    ["bursabelediye", "I00.Y.001", "bursabelediye:I00.Y.001", "I00.Y.001"],
    ["bursabelediye", "bursabelediye:öz00.y.001", "bursabelediye:ÖZ00.Y.001", "ÖZ00.Y.001"],
    ["bursabelediye", "Bursa'nın A002.Y.001 kodlu yönetmeliği", "bursabelediye:A002.Y.001", "A002.Y.001"],
    ["mersinvalilik", "2026/04", "mersinvalilik:2026-4", "2026/4"],
    ["mersinvalilik", "2026-4", "mersinvalilik:2026-4", "2026/4"],
    ["mersinvalilik", "2026 / 4", "mersinvalilik:2026-4", "2026/4"],
    ["mersinvalilik", "Genel Emir No: 2026/4", "mersinvalilik:2026-4", "2026/4"],
    ["giresunvalilik", "2021-01", "giresunvalilik:2021-1", "2021/1"],
    ["mersinvalilik", "Mersin Valiliğinin 2026/4 sayılı genel emri", "mersinvalilik:2026-4", "2026/4"],
    ["sanliurfavalilik", "SANLIURFA VALILIGI 2026/5 SAYILI GENEL EMRI", "sanliurfavalilik:2026-5", "2026/5"],
    ["giresunvalilik", "05.03.2026 tarihli ve 2026/4 sayılı Genel Emir", "giresunvalilik:2026-4", "2026/4"],
    ["giresunvalilik", "GİRESUN 2026/04 NOLU EMİR", "giresunvalilik:2026-4", "2026/4"],
    ["sanliurfavalilik", "Şanlıurfa'nın 2026/5 numaralı emri", "sanliurfavalilik:2026-5", "2026/5"],
    ["sanliurfavalilik", "2026/5 sayılı Genel Emri", "sanliurfavalilik:2026-5", "2026/5"],
    ["sanliurfavalilik", "2026-5 sayılı GENEL EMİR", "sanliurfavalilik:2026-5", "2026/5"],
    ["sanliurfavalilik", "tr://kurul/sanliurfavalilik/2026-5", "sanliurfavalilik:2026-5", "2026/5"],
  ])("%s: %j", (kurum, girdi, kimlik, sayi) => {
    expect(kurumKimligiCoz(kurum, girdi)).toEqual({ kurum, kimlik, sayi, adres: null });
  });

  test.each([KARAR_ADRESI, `rekabet:k${UUID}`, KARAR_ADRESI.replace(UUID, UUID.toUpperCase())])("rekabet, numarasız karar: %s", (girdi) => {
    expect(kurumKimligiCoz("rekabet", girdi)).toEqual({ kurum: "rekabet", kimlik: `rekabet:k${UUID}`, sayi: null, adres: KARAR_ADRESI });
  });

  test("Bursa'nın tr:// adresi koda geri çevrilmez, belge adresiyle istenir", () => {
    for (const girdi of ["tr://kurul/bursabelediye/oz00-y-001", "bursabelediye:oz00-y-001"]) expect(kurumKimligiCoz("bursabelediye", girdi), girdi).toEqual({ kurum: "bursabelediye", kimlik: "bursabelediye:oz00-y-001", sayi: null, adres: null });
  });

  test.each<ListeKurumu>(["hsk", "higm", "yuksekogretim", "kgk", "bedk",
    "kayseribelediye",
    "gaziantepbelediye",
    "denizlibelediye",
    "sanliurfavalilik",
    "mersinvalilik",
    "giresunvalilik",
  ])("%s, numarasız belge: yalnız künyedeki kimliğiyle", (kurum) => {
    const beklenen = { kurum, kimlik: `${kurum}:b0123456789abc`, sayi: null, adres: null };
    for (const girdi of [`${kurum}:b0123456789abc`, `tr://kurul/${kurum}/b0123456789abc`]) expect(kurumKimligiCoz(kurum, girdi), girdi).toEqual(beklenen);
    for (const kotu of ["b0123456789abc", `${kurum}:0123456789abc`, `${kurum}:b012345678`, `${kurum}:b${"0".repeat(65)}`, `${kurum}:b01234_6789abc`]) expect(kurumKimligiCoz(kurum, kotu), kotu).toBeNull();
  });

  test.each<[ListeKurumu, unknown]>([
    ["tbb", "tr://kurul/rtuk/2026-45-5"],
    ["tbb", "2026/45-5"],
    ["tbb", "tbb:b0123456789abc"], // her belgesi numaralı kurumda `b…` kimlik değildir
    ["rtuk", "2026/45"],
    ["csgb", "2026/2027"],
    ["csgb", "2026"],
    ["cigm", "5/2/1"],
    ["cigm", "0"],
    ["arabuluculuk", "26"],
    ["hsk", "2026/5"],
    ["yuksekogretim", "169"],
    ["tihek", "TİHEK"],
    ["tihek", "2026"],
    ["tihek", "2025/81 başvuru numaralı karar"], // başvuru numarası karar numarası değildir
    ["tihek", "tihek:b0123456789abc"],
    ["kgk", "2026-48"], // numara belgede yazar, listede yazmaz
    ["bursabelediye", "oz00-y-001"],
    ["bursabelediye", "A002.Y.001 ve A003.Y.001"],
    ["bursabelediye", "A002.Y.0011"],
    ["bursabelediye", "XA002.Y.00.1"],
    ["bursabelediye", "bursabelediye:b0123456789abc"],
    ["yuksekogretim", "A002.Y.001"],
    ["mersinvalilik", "2026"],
    ["mersinvalilik", "2026/0"],
    ["mersinvalilik", "2026/2/1"],
    ["mersinvalilik", "15.05.2026"],
    ["mersinvalilik", "sanliurfavalilik:2026-5"],
    ["giresunvalilik", "Genel Emir-3"],
    ["giresunvalilik", "Mersin 2026/4"],
    ["giresunvalilik", "2026/4 ve 2026/3 sayılı emirler"],
    ["giresunvalilik", "2026/4 ve sayılı emir"],
    ["giresunvalilik", "05.03.2026 tarihli genel emir"],
    ["giresunvalilik", "05.03.2026 tarihli ve 06.03.2026 tarihli 2026/4"],
    ["giresunvalilik", "2026/4 sayılı emrin değişikliği"],
    ["giresunvalilik", "2026/4/1 sayılı emir"],
    ["giresunvalilik", "Giresun 15.05.2026"],
    ["cigm", "Mersin 5/2"],
    ["reklam", "kvkk:2024-2196"],
    ["reklam", "37x"],
    ["reklam", "0"],
    ["reklam", "10000"],
    ["reklam", "reklam:10374"],
    ["reklam", "374\n375"],
    ["reklam", "reklam:374 sayılı"],
    ["reklam", "tr://kurul/spk/2026-92"],
    ["reklam", "tr://kanun/374"],
    ["reklam", "https://ticaret.gov.tr/data/sentetik/374.pdf"],
    ["reklam", KARAR_ADRESI],
    ["reklam", `reklam:k${UUID}`],
    ["reklam", ""],
    ["reklam", "   "],
    ["reklam", null],
    ["reklam", undefined],
    ["reklam", 374],
    ["spk", "tr://kurul/kvkk/2024-2196"], // numarası SPK biçimine uyar, kurumu uymaz
    ["spk", "kvkk:2024-2196"],
    ["spk", "92"],
    ["spk", "2026/0"],
    ["spk", "1826/92"],
    ["spk", "spk:2026/92/1"],
    ["rekabet", "2026/92"],
    ["rekabet", "26-32/939"],
    ["rekabet", "26 - 32/939 - 397"], // boşluk yalnız iki yarının arasındadır
    ["rekabet", UUID],
    ["rekabet", `${KARAR_ADRESI}&x=1`],
    ["rekabet", KARAR_ADRESI.replace("https:", "http:")],
    ["rekabet", KARAR_ADRESI.replace("www.rekabet.gov.tr", "www.rekabet.gov.tr.ornek.invalid")],
    ["rekabet", `x${KARAR_ADRESI}`],
  ])("tanınmayan girdi null: %s %j", (kurum, girdi) => {
    expect(kurumKimligiCoz(kurum, girdi)).toBeNull();
  });

  test("uzun boşluklu girdi doğrusal sürede reddedilir", () => {
    const bas = performance.now();
    expect(kurumKimligiCoz("reklam", `374${" ".repeat(200_000)}x`)).toBeNull();
    expect(performance.now() - bas).toBeLessThan(1_000);
  });
});

describe("sayiKimligi", () => {
  test.each<[ListeKurumu, string, string, string]>([
    ["reklam", "374", "reklam:374", "tr://kurul/reklam/374"],
    ["spk", "2026/92", "spk:2026-92", "tr://kurul/spk/2026-92"],
    ["rekabet", "26-32/939-397", "rekabet:26-32-939-397", "tr://kurul/rekabet/26-32-939-397"],
  ])("%s %s", (kurum, sayi, kimlik, trUri) => {
    expect(sayiKimligi(kurum, sayi)).toEqual({ kimlik, tr_uri: trUri });
    expect(ayristir(trUri)).not.toBeNull();
    // kimlik ile adres aynı kaydı gösterir
    expect(kurumKimligiCoz(kurum, trUri)).toEqual(kurumKimligiCoz(kurum, kimlik));
  });

  test("okunamayan numara null", () => {
    for (const kurum of LISTE_KURUMLARI) for (const kotu of ["", "x", "374a", "99-58/624-398(a)"]) expect(sayiKimligi(kurum, kotu), `${kurum} ${kotu}`).toBeNull();
  });
});

describe("belgeKimligi", () => {
  const yok = "https://www.yok.gov.tr/documents/0123456789ABC.pdf";
  test("numara varsa numaradan, yoksa adresten", () => {
    const ayar = { ...AYAR, kimlik_kalibi: "/documents/([0-9a-f-]+)\\.pdf" };
    expect(belgeKimligi("yuksekogretim", ayar, { sayi: null, adres: yok })).toEqual({ kimlik: "yuksekogretim:b0123456789abc", tr_uri: "tr://kurul/yuksekogretim/b0123456789abc" });
    expect(belgeKimligi("higm", ayar, { sayi: "169", adres: yok })).toEqual({ kimlik: "higm:169", tr_uri: "tr://kurul/higm/169" });
    expect(belgeKimligi("higm", ayar, { sayi: "sayısız", adres: yok })).toBeNull(); // okunamayan numara adresin parçasına düşmez
    // kimlik geri okunur
    expect(kurumKimligiCoz("yuksekogretim", "yuksekogretim:b0123456789abc")).toMatchObject({ sayi: null, adres: null });
  });

  test("parça bulunamazsa ya da biçime sığmazsa null", () => {
    expect(belgeKimligi("cigm", AYAR, { sayi: null, adres: yok })).toBeNull(); // kimlik_kalibi yok
    for (const parca of ["012345678", "0".repeat(65)]) expect(belgeKimligi("hsk", { ...AYAR, kimlik_kalibi: "/documents/([0-9a-f]+)\\.pdf" }, { sayi: null, adres: `https://ornek.gov.tr/documents/${parca}.pdf` }), parca).toBeNull();
  });

  test("tr:// dilbilgisine sığmayan parça: kimlik var, tr_uri null", () => {
    expect(belgeKimligi("hsk", { ...AYAR, kimlik_kalibi: "/d/([0-9a-z-]+)\\.pdf" }, { sayi: null, adres: "https://ornek.gov.tr/d/ornek--belge-1.pdf" })).toEqual({ kimlik: "hsk:bornek--belge-1", tr_uri: null });
  });
});

describe("dosyaKimligi: numarasız belgenin kimliği dosya adından", () => {
  const KOK = "https://dosya.x.bel.tr/belgeler";
  const AYARI = { ...AYAR, kimlik_dosya_adindan: true };
  const kimligi = (adres: string) => belgeKimligi("hsk", AYARI, { sayi: null, adres });

  test("okunur baş ve karma; sürümden sürüme değişmez", () => {
    expect(dosyaKimligi(`${KOK}/Zabıta Yönetmeliği.pdf`)).toBe("zabita-yonetmeligi-oi34ab8n");
    expect(dosyaKimligi("https://www.x.bel.tr/2026-4-genel-emir-orman")).toBe("2026-4-genel-emir-orman-dwrw733k");
    expect(dosyaKimligi(`${KOK}/ÇĞİIÖŞÜ çğıiöşü.PDF`)).toMatch(/^cgiiosu-cgiiosu-[a-z0-9]{8}$/);
    expect(dosyaKimligi(`${KOK}/${"uzun ad ".repeat(20)}.pdf`)).toMatch(/^(?:uzun-ad-){5}[a-z0-9]{8}$/); // baş en çok 40 karakter
  });

  test("dosya_kimligi_kararli: sürüm eki, yüzde kodunun yazımı ve ayrık harf kimliği değiştirmez", () => {
    const adres = `${KOK}/${encodeURIComponent("İmar Yönetmeliği.pdf")}`;
    const beklenen = dosyaKimligi(adres)!;
    expect(beklenen).toMatch(/^imar-yonetmeligi-/);
    for (const baska of [
      `${adres}?v=3`,
      `${adres}?v=4&_=17#sayfa=2`,
      `${adres}?VER=1.2&ts=5&rev=a`,
      `${adres}?v11`, // Denizli'nin yazımı: alanın değeri yok
      `${adres}?`,
      adres.replace(/%[0-9A-F]{2}/g, (kod) => kod.toLowerCase()),
      `${KOK}/İmar Yönetmeliği.pdf`,
      `${KOK}/${encodeURIComponent("İmar Yönetmeliği.pdf".normalize("NFD"))}`,
      adres.replace("dosya.x.bel.tr", "DOSYA.X.BEL.TR"),
    ]) expect(dosyaKimligi(baska), baska).toBe(beklenen);
    // Türkçe 8 bitlik kodlama UTF-8 olarak çözülmez: kod olduğu gibi kalır, yazımı yine fark etmez.
    expect(dosyaKimligi(`${KOK}/%DDmar.pdf`)).toBe(dosyaKimligi(`${KOK}/%ddmar.pdf`));
  });

  test("yalnız sorgusu ayrı olan belgelerin kimliği ayrıdır; alanların sırası ve yazımı fark etmez", () => {
    const [bir, iki] = ["id=1", "id=2"].map((s) => dosyaKimligi(`${KOK}/indir.aspx?${s}`)!);
    expect(bir).toMatch(/^indir-[a-z0-9]{8}$/);
    expect(new Set([bir, iki, dosyaKimligi(`${KOK}/indir.aspx`)]).size).toBe(3);
    expect(dosyaKimligi(`${KOK}/indir.aspx?v=3&id=1`)).toBe(bir);
    const ad = dosyaKimligi(`${KOK}/indir.aspx?ad=${encodeURIComponent("İmar Planı")}&id=1`);
    expect(dosyaKimligi(`${KOK}/indir.aspx?id=1&ad=${encodeURIComponent("İmar Planı".normalize("NFD")).replace("%20", "+")}`)).toBe(ad);
    expect(ad).not.toBe(bir);
  });

  test("dosya_kimligi_cakismaz: klasörü, ana makinesi ya da adı ayrı dosyanın kimliği ayrıdır", () => {
    const ayri = [`${KOK}/a/yonetmelik.pdf`, `${KOK}/b/yonetmelik.pdf`, "https://www.x.bel.tr/belgeler/a/yonetmelik.pdf", `${KOK}/a/yonetmelik.docx`, `${KOK}/a/yönetmelik.pdf`];
    expect(new Set(ayri.map(dosyaKimligi)).size).toBe(ayri.length);
    // Okunur başı aynı on bin dosya: ayıran yalnız karmadır.
    const karmalar = new Set<string>();
    for (let i = 0; i < 10_000; i++) karmalar.add(dosyaKimligi(`${KOK}/${i % 100}/${Math.floor(i / 100)}/yonetmelik.pdf`)!);
    expect(karmalar.size).toBe(10_000);
  });

  test("kimlik kurumun biçimindedir ve geri okunur; dosya adı yoksa kimlik yoktur", () => {
    for (const ad of ["Zabıta Yönetmeliği.pdf", "a.pdf", "--Ek -- 2--.pdf", "–.pdf", `${"ş".repeat(300)}.pdf`, "%E0%A4%A.pdf"]) {
      const k = kimligi(`${KOK}/${ad}`);
      expect(k, ad).toEqual({ kimlik: expect.stringMatching(/^hsk:b[a-z0-9-]{10,49}$/), tr_uri: expect.stringMatching(/^tr:\/\/kurul\/hsk\/b/) });
      for (const girdi of [k!.kimlik, k!.tr_uri!]) expect(kurumKimligiCoz("hsk", girdi), ad).toEqual({ kurum: "hsk", kimlik: k!.kimlik, sayi: null, adres: null });
    }
    for (const adres of [`${KOK}/`, "https://www.x.bel.tr"]) expect([dosyaKimligi(adres), kimligi(adres)], adres).toEqual([null, null]);
    // Numarası yazan belge yine numarasıyla tanınır; ayar yazılmamışsa dosya adına bakılmaz.
    expect(belgeKimligi("higm", AYARI, { sayi: "169", adres: `${KOK}/a.pdf` })!.kimlik).toBe("higm:169");
    for (const kimlik_dosya_adindan of [false, null, undefined]) expect(belgeKimligi("hsk", { ...AYAR, ...(kimlik_dosya_adindan === undefined ? {} : { kimlik_dosya_adindan }) }, { sayi: null, adres: `${KOK}/a.pdf` })).toBeNull();
  });
});

describe("manifestlerle uyum", () => {
  const ayarlar = LISTE_KURUMLARI.map((k): [ListeKurumu, ListeBelgeAyari] => [k, listeAyari(k, manifestler)!]);

  test("her kurumun manifestte ayarı var; belge türü kurumdan kuruma ayrı", () => {
    for (const [k, ayar] of ayarlar) expect(ayar, k).not.toBeNull();
    expect(new Set(ayarlar.map(([, a]) => a.belge_turu)).size).toBe(LISTE_KURUMLARI.length);
  });

  test("satırları süzülen her kurum, süzülenin benzerini de tanır; kalıplar derlenir", () => {
    for (const [k, ayar] of ayarlar) {
      expect((ayar.benzeri ?? null) !== null, k).toBe(ayar.alinan !== null);
      for (const kalip of [ayar.baglanti, ayar.alinan, ayar.benzeri, ayar.kimlik_kalibi, ...Object.values(ayar.alanlar)]) if (typeof kalip === "string") expect(() => new RegExp(kalip, "giu"), `${k}: ${kalip}`).not.toThrow();
    }
  });

  test("numarasız kimliği tanınan kurumlar, manifestinde kimliği adresten okunanlardır", () => {
    for (const [k, ayar] of ayarlar) expect(kurumKimligiCoz(k, `${k}:b0123456789abc`) !== null, k).toBe(ayar.kimlik_kalibi !== null || ayar.kimlik_dosya_adindan === true);
  });
});

test("bultenKurumuMu yalnız Reklam ve SPK", () => {
  expect(LISTE_KURUMLARI.filter(bultenKurumuMu)).toEqual(["reklam", "spk"]);
  for (const k of ["kvkk", "", "toString"]) expect(bultenKurumuMu(k), k).toBe(false);
});

test("listeKurumuMu yalnız bağlı kurumları tanır", () => {
  expect(LISTE_KURUMLARI).toEqual(["reklam", "rekabet", "spk", "rtuk", "tbb", "hsk", "csgb", "cigm", "higm", "arabuluculuk", "bilirkisilik", "yuksekogretim", "tihek", "kgk", "bedk",
    "bursabelediye", "kayseribelediye", "gaziantepbelediye", "denizlibelediye",
    "sanliurfavalilik", "mersinvalilik", "giresunvalilik", "btk", "sayistay", "tcmb", "bddk",
  ]);
  for (const k of LISTE_KURUMLARI) expect(listeKurumuMu(k)).toBe(true);
  for (const k of ["kvkk", "uyusmazlik", "Reklam", "", "toString", "__proto__"]) expect(listeKurumuMu(k), k).toBe(false);
});

// `satisfies` + şema: TS tipi, JSON Schema ve (Python testi üzerinden) pydantic aynı alanları taşır.
const AYAR = {
  tur: "liste_belge",
  kurum: "Örnek Kurul",
  tanim: "Örnek Kurul",
  belge_turu: "ORNEK_BULTENI",
  tip: "kurum_belgesi",
  sinif: "karar",
  baslik: "{sayi} sayılı örnek bülten",
  adres: "https://ornek.gov.tr/bultenler/{yil}",
  taban: null,
  sayfa_parametresi: "s",
  sayfa_satiri: 30,
  baglanti: "/data/[^\"]+\\.pdf",
  belge_ana_makineleri: null,
  http_duzelt: null,
  alinan: null,
  benzeri: null,
  satir_sayaci: null,
  kimlik_kalibi: null,
  kimlik_dosya_adindan: null,
  numara_uzakligi: 120,
  alanlar: { sayi: "([0-9]+) sayılı", esas: null, tarih: "([0-9]{2}\\.[0-9]{2}\\.[0-9]{4})", konu: null },
  arama: { yontem: "get", metin: "metin", baslik: "baslik", sayi: "sayi", sabit: {} },
  metin: "izinli_bolumler",
  izinli_basliklar: ["Örnek başlık"],
  belge: null,
  sabit_not: null,
} satisfies ListeBelgeAyari;
/** Yokluğu `null`dır. `belge_turu` yalnız `tip: resmi_veri` iken atlanır; kurumda zorunluluğunu `politika_hatalari` denetler (`test_manifest_politika.py`). */
const ISTEGE_BAGLI = ["belge_turu", "taban", "belge_ana_makineleri", "http_duzelt", "benzeri", "satir_sayaci", "kimlik_dosya_adindan"];
const ZORUNLU = Object.keys(AYAR).filter((alan) => !ISTEGE_BAGLI.includes(alan));

describe("listeAyari", () => {
  test("manifestteki bloğu verir; blok yoksa null", () => {
    expect(listeAyari("spk", { kaynaklar: { spk: { genel_adaptor: AYAR } } })).toEqual(AYAR);
    for (const kaynaklar of [{}, { spk: {} }, { spk: { genel_adaptor: null } }, { spk: null }, { spk: { genel_adaptor: { ...AYAR, tur: "baska" } } }, { reklam: { genel_adaptor: AYAR } }]) {
      expect(listeAyari("spk", { kaynaklar }), JSON.stringify(kaynaklar)).toBeNull();
    }
  });

  test("tip ile manifest şeması aynı alanları taşır", () => {
    const yol = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "contract", "schemas", "kaynak-manifest.schema.json");
    const sema = JSON.parse(readFileSync(yol, "utf-8"));
    const dogrula = new Ajv2020({ strict: false }).addSchema(sema).compile({ $ref: `${sema.$id}#/$defs/ListeBelgeAyari` });
    expect(dogrula(AYAR), JSON.stringify(dogrula.errors)).toBe(true);
    expect(dogrula({ ...AYAR, sayfa_parametresi: null, sayfa_satiri: null, arama: null, metin: "tam", izinli_basliklar: [] })).toBe(true);
    expect(dogrula({ ...AYAR, sinif: null, alinan: "genelge", kimlik_kalibi: "/([0-9a-f]+)\\.pdf", belge: { bas: "<main>", son: "</main>" }, sabit_not: "Örnek not." })).toBe(true);
    for (const n of [0, 3001, 1.5]) expect(dogrula({ ...AYAR, numara_uzakligi: n }), String(n)).toBe(false);
    for (const alan of ZORUNLU) expect(dogrula(Object.fromEntries(Object.entries(AYAR).filter(([ad]) => ad !== alan))), `${alan} yok`).toBe(false);
    expect(dogrula({ ...AYAR, ek: 1 })).toBe(false);
    expect(Object.keys(sema.$defs.ListeBelgeAyari.properties)).toEqual(Object.keys(AYAR));
    expect(sema.$defs.ListeBelgeAyari.required).toEqual(ZORUNLU);
    expect(dogrula(Object.fromEntries(Object.entries(AYAR).filter(([ad]) => ZORUNLU.includes(ad))))).toBe(true);
    for (const [taban, gecerli] of [["https://ornek.gov.tr/", true], ["http://ornek.gov.tr/", false], ["/belgeler", false], ["", false]] as const) expect(dogrula({ ...AYAR, taban }), taban).toBe(gecerli);
    const SAYAC: SatirSayaci = { bas: "<tr", son: "</tr>", iceren: ".20", icermeyen: null };
    for (const [alan, gecerli] of [[{ alan_bas: "<main", alan_son: "</main>" }, true], [{ alan_bas: "<main", alan_son: null }, true], [{ alan_bas: null }, true], [{ alan_bas: "<m" }, false], [{ alan_bas: "<main", alan_son: "" }, false]] as const) {
      expect(dogrula({ ...AYAR, satir_sayaci: { ...SAYAC, ...alan } }), JSON.stringify(alan)).toBe(gecerli);
    }
    expect(dogrula({ ...AYAR, sinif: "genel_emir", belge_ana_makineleri: ["dosya.x.bel.tr"], http_duzelt: true, satir_sayaci: SAYAC, kimlik_dosya_adindan: true })).toBe(true);
    for (const ek of [{ belge_ana_makineleri: [] }, { belge_ana_makineleri: ["https://x.bel.tr"] }, { belge_ana_makineleri: ["*.x.bel.tr"] }, { belge_ana_makineleri: ["x.bel.tr", "x.bel.tr"] }, { http_duzelt: "evet" }, { satir_sayaci: "<tr" }, { satir_sayaci: { bas: "<tr" } }, { satir_sayaci: { ...SAYAC, bas: "<l" } }, { satir_sayaci: { ...SAYAC, bas: "x".repeat(201) } }, { satir_sayaci: { ...SAYAC, iceren: "" } }, { satir_sayaci: { ...SAYAC, ek: 1 } }, { kimlik_dosya_adindan: 1 }]) expect(dogrula({ ...AYAR, ...ek }), JSON.stringify(ek).slice(0, 60)).toBe(false);
    for (const [benzeri, gecerli] of [["x".repeat(200), true], ["x".repeat(201), false], ["", false], [5, false]] as const) expect(dogrula({ ...AYAR, benzeri }), String(benzeri).slice(0, 5)).toBe(gecerli);
  });
});
