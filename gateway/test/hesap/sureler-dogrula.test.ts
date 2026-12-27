// Süre dosyaları doğrulayıcısı (`scripts/sureler-dogrula.mjs`) testleri. Ağ yoktur: tohum, bellekte kurulan sahte satırlardır. «9999 sayılı Kanun» uydurmadır.
// Betiklerin tip bildirimi yoktur; dinamik `import(url)` ile (tip: any) yüklenir.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import { parse, stringify } from "yaml";

import { parcala } from "../../src/arsiv/parcala";
import { maddeAnahtari, maddeIzi, maddeMetni } from "../../src/hesap/madde-izi";
import { HESAP_SURELERI, type SureKaydi, type Uzunluk } from "../../src/hesap/tipler";
import type { Dayanak } from "../../src/uyum/tipler";

const BETIKLER = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts");
const betik = (ad: string): Promise<any> => import(/* @vite-ignore */ pathToFileURL(join(BETIKLER, ad)).href);
const { main } = await betik("sureler-dogrula.mjs");
const { tohumSatirlari } = await betik("sureler/arsiv-metni.mjs");
const { TOHUM } = await betik("kural-dogrula/tohum.mjs");

// --- sahte tohum ----------------------------------------------------------------------------------------------------

const MADDE_1 = "MADDE 1- (1) Başvuru, tebliğden itibaren altmış gün içinde yapılır.\n(2) İtiraz süresi, kararın tebliğinden itibaren iki haftadır.";
const MADDE_2 = "MADDE 2- (Değişik: 1/1/2020-9998/1 md.) (1) Ceza, tebliğ tarihinden itibaren en geç onbeş gün içinde ödenir.";
const MADDE_3 = "MADDE 3- (1) Dava açma süresi, kurulda altmış ve vergi mahkemelerinde otuz gündür.\n(2) Şikâyet, yanıttan itibaren otuz ve her hâlde başvurudan itibaren altmış gün içinde yapılır.";
/** Fıkraları «1.» diye numaralı eski kanunlar (2577 m.7 ve m.45 gibi). */
const MADDE_4 = "Madde 4 – 1. Dilekçe, kuruma altmış gün içinde verilir.\n2. Bu süre;\na) Bildirimin yapıldığı,\nTarihi izleyen günden başlar.";
const MADDE_5 = "Madde 5 – (Değişik: 1/1/2020-9998/2 md.)\n1. Karara karşı itiraz yolu açıktır.\n2. (Ek: 1/1/2021-9997/3 md.) İtiraz, kararı veren kuruma yapılır.";
/** Numaralar fıkranın değil, sayılanların (7201 m.7/a gibi). */
const MADDE_6 = "Madde 6 – Aşağıda sayılanlara tebligat zorunludur:\n1. Kamu kurumlarının tümü.\n2. Noterler ve avukatlar.\nÖbür kişilere istekleri hâlinde tebligat yapılır.";
const MADDE_7 = "Madde 7 – Tebligat posta ile yapılır. Tebliğ, muhataba verildiği gün yapılmış sayılır.";
const MADDE_7A = "Madde 7/a - (Ek : 11/1/2011-9997/2 md.)\nElektronik tebligat, muhatabın adresine ulaştığı tarihi izleyen beşinci günün sonunda yapılmış sayılır.";
/** Veri seti, 8. maddenin son cümlesini 9. maddenin başlık hücresine koymuş; hücrenin sonu 9'un kendi başlığıdır. */
const MADDE_8 = "Madde 8 – Hak, öğrenildiği günden başlayarak bir yıl içinde kullanılır.";
const DUSEN_CUMLE = "Hak, her hâlde on yıl geçmekle düşer.[39]";
const MADDE_9 = "Madde 9 – Hakkın kullanıldığı karşı tarafa yazıyla bildirilir.";
const MADDE_10 = "Madde 10 – Bildirim deneme@example.com adresine de yapılabilir.";
const satir = (madde_no: string, metin: string, madde_baslik = "", mevzuat_id = "1") => ({ mevzuat_id, tur: "KANUN", mevzuat_no: "9999", madde_no, madde_baslik, metin });
/** 7/a, gerçek tohumdaki 7201 gibi, 7. maddenin satırına gömülüdür. */
const SATIRLAR = [satir("1", MADDE_1), satir("2", MADDE_2), satir("3", MADDE_3), satir("4", MADDE_4), satir("5", MADDE_5), satir("6", MADDE_6), satir("7", `${MADDE_7}\n${MADDE_7A}`), satir("8", MADDE_8), satir("9", MADDE_9, `${DUSEN_CUMLE} Kullanılması`), satir("10", MADDE_10)];

// --- uydurma süre dosyası --------------------------------------------------------------------------------------------

const dayanak = (madde: string, alinti: string): Dayanak => ({ tr_uri: `tr://kanun/9999/${madde}`, tertip: "5", alinti, metin_sha256: null, dogrulama_tarihi: null, dogrulama_kaynagi: null });
const ALTMIS = dayanak("m1/f1", "Başvuru, tebliğden itibaren altmış gün içinde yapılır.");
const IKI_HAFTA = dayanak("m1/f2", "İtiraz süresi, kararın tebliğinden itibaren iki haftadır.");
const ONBES = dayanak("m2/f1", "Ceza, tebliğ tarihinden itibaren en geç onbeş gün içinde ödenir.");
const DAVA = dayanak("m3/f1", "Dava açma süresi, kurulda altmış ve vergi mahkemelerinde otuz gündür.");
const SIKAYET = dayanak("m3/f2", "Şikâyet, yanıttan itibaren otuz ve her hâlde başvurudan itibaren altmış gün içinde yapılır.");
const GOMULU = dayanak("m7-a", "Elektronik tebligat, muhatabın adresine ulaştığı tarihi izleyen beşinci günün sonunda yapılmış sayılır.");

const sureKaydi = (uzunluk: Uzunluk, dayanaklar: Dayanak[]): SureKaydi => ({
  sure: "odeme_emrine_itiraz",
  surum: 1,
  durum: "taslak",
  ad: "Deneme süresi",
  baslangic_olayi: "Kararın tebliğ edildiği gün.",
  uzunluk: { ...uzunluk, tr_uri: dayanaklar[0]!.tr_uri },
  rejim: "iik",
  kosullar: ["teblig"],
  gecerli_baslangic: "2017-01-01",
  gecerli_baslangic_notu: "Daha eski başlangıç hesaplanmaz.",
  nitelik: null,
  kullanim: "Bu süre başvuranındır.",
  varsayimlar: [],
  kapsamaz: ["İdari izin günleri hesaba katılmaz."],
  dayanaklar,
});
const GUN_60: Uzunluk = { deger: 60, birim: "gun" };

const gecici: string[] = [];
const geciciDizin = (): string => {
  const dizin = mkdtempSync(join(tmpdir(), "sureler-dogrula-"));
  gecici.push(dizin);
  return dizin;
};
afterEach(() => {
  vi.unstubAllGlobals();
  for (const dizin of gecici.splice(0)) rmSync(dizin, { recursive: true, force: true });
});

/** 1–7'den bir süre: sayı, sahte uyum kuralından okunur. */
function kurala(sure: string, d: Dayanak, ek: object = {}): object {
  const { uzunluk: _u, ...temel } = sureKaydi(GUN_60, [ALTMIS]);
  return { ...temel, sure, rejim: "kanun_susuyor", kosullar: [], dayanaklar: [], sayi_kaynagi: { kural: "kvkk.test.sure", parametre: "sure", tr_uri: d.tr_uri }, ...ek };
}

/** Geçici bir depo kökü kurar; süre dosyasının yolunu döner. */
function yaz(belge: object, ad = "odeme_emrine_itiraz", kurallar: object[] = []): string {
  const kok = geciciDizin();
  mkdirSync(join(kok, "sureler", "ortak"), { recursive: true });
  mkdirSync(join(kok, "gateway", "src", "uretilen"), { recursive: true });
  writeFileSync(join(kok, "gateway", "src", "uretilen", "kurallar.json"), JSON.stringify({ kurallar }));
  const yol = join(kok, "sureler", `${ad}.yaml`);
  writeFileSync(yol, `# baştaki yorum\n${stringify(belge, { lineWidth: 0, aliasDuplicateObjects: false })}`);
  return yol;
}
const oku = (yol: string): string => readFileSync(yol, "utf-8");

async function kos(argumanlar: string[], ek: object = {}): Promise<{ kod: number; cikti: string }> {
  const satirlar: string[] = [];
  const yazdir = (s: string) => void satirlar.push(s);
  const kod = await main(argumanlar, { satirlariOku: async () => SATIRLAR, bugun: () => "2026-12-24", cikti: { yaz: yazdir, hata: yazdir }, ...ek });
  return { kod, cikti: satirlar.join("\n") };
}
const dogrula = (uzunluk: Uzunluk, ...dayanaklar: Dayanak[]) => kos([yaz(sureKaydi(uzunluk, dayanaklar))]);

// --- testler --------------------------------------------------------------------------------------------------------

test("alinti_birebir_bulunur", async () => {
  expect(await dogrula(GUN_60, ALTMIS, IKI_HAFTA)).toMatchObject({ kod: 0, cikti: expect.stringContaining("2 alıntı") });
  // birkaç sözcük her maddede geçer, bir şey kanıtlamaz
  expect(await dogrula(GUN_60, { ...ALTMIS, alinti: "altmış gün içinde" })).toMatchObject({ kod: 1, cikti: expect.stringContaining("kısa") });
  expect((await dogrula(GUN_60, { ...ALTMIS, alinti: "itibaren altmış gün içinde" })).kod).toBe(0);
  // alıntı, adresteki fıkrada aranır: doğru cümle yanlış fıkraya yazılamaz
  const yanlisFikra = await dogrula(GUN_60, ALTMIS, { ...IKI_HAFTA, tr_uri: "tr://kanun/9999/m1/f1" });
  expect(yanlisFikra).toMatchObject({ kod: 1, cikti: expect.stringContaining("dayanaklar[1]") });
  expect(await dogrula(GUN_60, ALTMIS, { ...IKI_HAFTA, tr_uri: "tr://kanun/9999/m1/f3" })).toMatchObject({ kod: 1, cikti: expect.stringContaining("fıkra") });
  expect(await dogrula(GUN_60, ALTMIS, dayanak("m44", "Bu maddenin metni tohumda bulunmuyor."))).toMatchObject({ kod: 1, cikti: expect.stringContaining("tohumda yok") });
});

test("noktali_fikra_numarasi_okunur", async () => {
  const sina = (yer: string, alinti: string) => dogrula(GUN_60, ALTMIS, dayanak(yer, alinti));
  for (const [yer, alinti] of [
    ["m4/f1", "Dilekçe, kuruma altmış gün içinde verilir."],
    ["m4/f2", "Tarihi izleyen günden başlar."],
    ["m5/f1", "Karara karşı itiraz yolu açıktır."],
    ["m5/f2", "İtiraz, kararı veren kuruma yapılır."],
  ] as const) {
    const { kod, cikti } = await sina(yer, alinti);
    expect(kod, yer).toBe(0);
    expect(cikti, yer).not.toContain("bilgi");
  }
  expect(await sina("m4/f1", "Tarihi izleyen günden başlar.")).toMatchObject({ kod: 1, cikti: expect.stringContaining("birebir") });
  expect(await sina("m4/f9", "Dilekçe, kuruma altmış gün içinde verilir.")).toMatchObject({ kod: 1, cikti: expect.stringContaining("9. fıkra yok") });
  expect(await sina("m5/f3", "İtiraz, kararı veren kuruma yapılır.")).toMatchObject({ kod: 1, cikti: expect.stringContaining("3. fıkra yok") });
  // sayılanların numarası fıkra numarası değildir: bütün maddede aranır ve bu yazılır
  expect(await sina("m6/f2", "Öbür kişilere istekleri hâlinde tebligat yapılır.")).toMatchObject({ kod: 0, cikti: expect.stringMatching(/bilgi: dayanaklar\[1\]: .*2\. fıkra/) });
});

test("bendin_sinanmadigi_yazilir", async () => {
  const { kod, cikti } = await dogrula(GUN_60, ALTMIS, { ...IKI_HAFTA, tr_uri: "tr://kanun/9999/m1/f2/b-z" });
  expect(kod).toBe(0);
  expect(cikti).toMatch(/bilgi: dayanaklar\[1\]: .*b-z/);
});

test("bir_sozcugu_degisen_alinti_reddedilir", async () => {
  const yol = yaz(sureKaydi(GUN_60, [ALTMIS, { ...IKI_HAFTA, alinti: "İtiraz süresi, kararın tebliğinden itibaren üç haftadır." }]));
  const once = oku(yol);
  const { kod, cikti } = await kos([yol, "--yaz"]);
  expect(kod).toBe(1);
  expect(cikti).toContain("odeme_emrine_itiraz.yaml: dayanaklar[1]: alıntı");
  expect(cikti).not.toContain("dayanaklar[0]");
  expect(oku(yol)).toBe(once); // bir dayanak bile düşerse dosyaya dokunulmaz
});

test("sayi_alintida_gecer", async () => {
  expect((await dogrula(GUN_60, ALTMIS)).kod).toBe(0); // 60 ↔ «altmış»
  expect((await dogrula({ deger: 2, birim: "hafta" }, IKI_HAFTA)).kod).toBe(0); // 2 hafta ↔ «iki hafta»
  expect((await dogrula({ deger: 15, birim: "gun" }, ONBES)).kod).toBe(0); // 15 ↔ «onbeş»
  for (const yanlis of [{ deger: 30, birim: "gun" }, { deger: 60, birim: "hafta" }, { deger: 60, birim: "is_gunu" }, { deger: 60, birim: "ay" }] as const) {
    expect(await dogrula(yanlis, ALTMIS), JSON.stringify(yanlis)).toMatchObject({ kod: 1, cikti: expect.stringContaining("uzunluk") });
  }
  // iki süreli alıntıda sıra: birinci `uzunluk`, ikinci `uzunluk_vergi`
  const dava = (ilk: number, vergi: number) => kos([yaz({ ...sureKaydi({ deger: ilk, birim: "gun" }, [DAVA]), sure: "idari_dava", uzunluk_vergi: { deger: vergi, birim: "gun", tr_uri: DAVA.tr_uri } }, "idari_dava")]);
  expect((await dava(60, 30)).kod).toBe(0);
  expect(await dava(60, 60)).toMatchObject({ kod: 1, cikti: expect.stringContaining("uzunluk_vergi: 60 gun") });
  expect(await dava(30, 30)).toMatchObject({ kod: 1, cikti: expect.stringContaining("uzunluk: 30 gun") });
  // sayı, `uzunluk.tr_uri` ile aynı adresteki alıntıda aranır
  const baskaAdres = sureKaydi(GUN_60, [IKI_HAFTA, ALTMIS]);
  expect((await kos([yaz(baskaAdres)])).kod).toBe(1);
});

test("gomulu_harfli_madde_bulunur", async () => {
  const { kod, cikti } = await dogrula(GUN_60, ALTMIS, GOMULU);
  expect(cikti).not.toContain("dayanaklar[1]");
  expect(kod).toBe(0);
  // 7/a'nın cümlesi 7. maddenin, 7'nin cümlesi 7/a'nın alıntısı sayılmaz
  expect((await dogrula(GUN_60, ALTMIS, { ...GOMULU, tr_uri: "tr://kanun/9999/m7" })).kod).toBe(1);
  expect((await dogrula(GUN_60, ALTMIS, dayanak("m7-a", "Tebliğ, muhataba verildiği gün yapılmış sayılır."))).kod).toBe(1);
  expect((await dogrula(GUN_60, ALTMIS, dayanak("m7", "Tebliğ, muhataba verildiği gün yapılmış sayılır."))).kod).toBe(0);
});

test("iz_worker_ile_ayni", async () => {
  const yol = yaz(sureKaydi(GUN_60, [ALTMIS, GOMULU]));
  expect((await kos([yol, "--yaz"])).kod).toBe(0);
  // Worker'ın gördüğü: kanunun bütünü kenar başlıklarıyla parçalanır, parçalar arşivden okunur
  const kanun = ["DENEME KANUNU", "Amaç", MADDE_1, "Ödeme", MADDE_2, "Tebligat", MADDE_7, "Elektronik tebligat", MADDE_7A].join("\n");
  const { parcalar } = parcala(kanun, "mevzuat");
  const yazilan: SureKaydi = parse(oku(yol));
  for (const d of yazilan.dayanaklar) {
    const { madde } = maddeAnahtari(d.tr_uri)!;
    expect(d.metin_sha256).toBe(await maddeIzi(maddeMetni(parcalar.filter((p) => p.madde_no === madde))!));
  }
  expect(new Set(yazilan.dayanaklar.map((d) => d.metin_sha256)).size).toBe(2);
});

test("iz_arsivin_kurdugu_metinden_alinir", async () => {
  // arşiv, düşen cümleyi yerine koyar (`denizMetni`): ham satırın izi, değişmemiş maddeyi her hesapta değişmiş gösterirdi
  const sekiz = dayanak("m8", "Hak, öğrenildiği günden başlayarak bir yıl içinde kullanılır.");
  const dokuz = dayanak("m9", "Hakkın kullanıldığı karşı tarafa yazıyla bildirilir.");
  const yol = yaz(sureKaydi(GUN_60, [ALTMIS, sekiz, dayanak("m8", "Hak, her hâlde on yıl geçmekle düşer."), dokuz, dayanak("m10", "Bildirim [EPOSTA] adresine de yapılabilir.")]));
  expect(await kos([yol, "--yaz"])).toMatchObject({ kod: 0 });
  const izler = parse(oku(yol)).dayanaklar.map((d: Dayanak) => d.metin_sha256);
  const tam = await maddeIzi(`${MADDE_8}\n${DUSEN_CUMLE}`);
  expect(izler).toEqual([await maddeIzi(MADDE_1), tam, tam, await maddeIzi(MADDE_9), await maddeIzi(MADDE_10.replace("deneme@example.com", "[EPOSTA]"))]); // arşiv iletişim bilgisini maskeler
  // cümle 9. maddenin değildir
  expect((await dogrula(GUN_60, ALTMIS, dayanak("m9", "Hak, her hâlde on yıl geçmekle düşer."))).kod).toBe(1);
});

test("hangi_metin_oldugu_belirsizse_reddedilir", async () => {
  const sonMadde = { ...dayanak("m10", "Bildirim [EPOSTA] adresine de yapılabilir."), metin_sha256: await maddeIzi(MADDE_10.replace("deneme@example.com", "[EPOSTA]")) };
  const sina = (...ek: object[]) => kos([yaz(sureKaydi(GUN_60, [ALTMIS, sonMadde]))], { satirlariOku: async () => [...SATIRLAR, ...ek] });
  const BASKA = "MADDE 1- (1) Bu Kanun yayımı tarihinde yürürlüğe girer.";
  expect(await sina(satir("1", BASKA))).toMatchObject({ kod: 1, cikti: expect.stringContaining("birden çok metin") }); // aynı belgede iki «Madde 1»
  expect(await sina(satir("1", BASKA, "", "2"))).toMatchObject({ kod: 1, cikti: expect.stringContaining("birden çok metin") }); // 1960 öncesinin aynı numaralı kanunu
  // öbür kanunda bu madde yok; onun başlık hücresi de bu kanunun son maddesine eklenmez
  expect((await sina(satir("55", BASKA.replace("MADDE 1-", "MADDE 55-"), `${DUSEN_CUMLE} Yürürlük`, "2"))).kod).toBe(0);
  // gömülü 7/a'nın kendi satırı yoktur: belirsizliği yalnız kurulan metin gösterir
  const gomulu = (...ek: object[]) => kos([yaz(sureKaydi(GUN_60, [ALTMIS, GOMULU]))], { satirlariOku: async () => [...SATIRLAR, ...ek] });
  expect((await gomulu()).kod).toBe(0);
  expect(await gomulu(satir("7", `${MADDE_7}\n${MADDE_7A.replace("beşinci", "onuncu")}`, "", "2"))).toMatchObject({ kod: 1, cikti: expect.stringMatching(/dayanaklar\[1\]: .*birden çok metin/) });
  expect((await sina({ ...satir("1", BASKA), tur: "TUZUK" }, { ...satir("1", BASKA), mevzuat_no: "9998" })).kod).toBe(0);
  expect(await dogrula(GUN_60, ALTMIS, { ...IKI_HAFTA, tr_uri: "tr://kanun/9999/gecici-m1" })).toMatchObject({ kod: 1, cikti: expect.stringContaining("geçici") });
});

test("yaz_yalniz_uc_alani_doldurur", async () => {
  const belge = sureKaydi(GUN_60, [ALTMIS]);
  const yol = yaz(belge);
  const once = oku(yol);
  expect((await kos([yol])).kod).toBe(0);
  expect(oku(yol)).toBe(once); // `--yaz` yoksa salt okunur

  await kos([yol, "--yaz"]);
  const sonra = oku(yol);
  const iz = await maddeIzi(MADDE_1);
  // tohum donuk bir görüntüdür: tarih bugünü değil görüntünün gününü taşır
  expect(sonra).toBe(once.replace("metin_sha256: null", `metin_sha256: "${iz}"`).replace("dogrulama_tarihi: null", "dogrulama_tarihi: 2026-12-15").replace("dogrulama_kaynagi: null", "dogrulama_kaynagi: arsiv_tohum"));
  expect((await kos([yol])).kod).toBe(0);

  // iz tutmuyorsa: okurken hata; taslakta `--yaz` yeniler, incelenmiş dosyada yenilemez
  const eskiIz = sonra.replace(iz, "0".repeat(64));
  writeFileSync(yol, eskiIz);
  expect(await kos([yol])).toMatchObject({ kod: 1, cikti: expect.stringContaining("metin_sha256") });
  expect((await kos([yol, "--yaz"])).kod).toBe(0);
  expect(oku(yol)).toBe(sonra);
  const incelenmis = eskiIz.replace("durum: taslak", "durum: ajan_incelemeli");
  writeFileSync(yol, incelenmis);
  expect((await kos([yol, "--yaz"])).kod).toBe(1);
  expect(oku(yol)).toBe(incelenmis);
  // kaynağı boş kalmış dayanak doğrulanmış sayılmaz
  writeFileSync(yol, sonra.replace("dogrulama_kaynagi: arsiv_tohum", "dogrulama_kaynagi: null"));
  expect((await kos([yol, "--yaz"])).kod).toBe(0);
  expect(oku(yol)).toBe(sonra);
  // daha yeni bir kaynaktan doğrulanmış tarih geri çekilmez
  const canli = sonra.replace("2026-12-15", "2026-12-20").replace("arsiv_tohum", "bedesten");
  writeFileSync(yol, canli);
  expect((await kos([yol, "--yaz"])).kod).toBe(0);
  expect(oku(yol)).toBe(canli);
  // izi de tutmuyorsa madde o günden önce değişmiş olabilir: tohumun eski metni taslakta da üzerine yazılmaz
  const canliFarkli = canli.replace(iz, "0".repeat(64));
  writeFileSync(yol, canliFarkli);
  expect(await kos([yol, "--yaz"])).toMatchObject({ kod: 1, cikti: expect.stringMatching(/dayanaklar\[0\]: metin_sha256.*2026-12-20/) });
  expect(oku(yol)).toBe(canliFarkli);
});

test("ortak_dosyanin_ic_ice_dayanaklari_da_sinanir", async () => {
  const rejim = (kod: string, dayanaklar: Dayanak[]) => ({ kod, aciklama: "Deneme.", dayanaklar });
  const sayim = (vergi: Dayanak) => ({
    surum: 1,
    durum: "taslak",
    rejimler: [rejim("hmk", [ALTMIS]), rejim("iyuk", [ALTMIS]), rejim("iik", [ALTMIS]), rejim("kanun_susuyor", [])],
    elektronik_teblig: { genel: [GOMULU], vergi: [vergi] },
  });
  const yol = yaz(sayim(GOMULU), "ortak/sayim");
  expect((await kos([yol, "--yaz"])).kod).toBe(0);
  expect(parse(oku(yol)).elektronik_teblig.vergi[0].metin_sha256).toBe(await maddeIzi(MADDE_7A));
  expect(await kos([yaz(sayim({ ...GOMULU, tr_uri: "tr://kanun/9999/m7" }), "ortak/sayim")])).toMatchObject({ kod: 1, cikti: expect.stringContaining("elektronik_teblig.vergi[0]") });
});

test("kurala_bagli_surede_kuralin_alintisi_sinanir", async () => {
  const belge = kurala("cayma", ALTMIS);
  const kural = (alinti: string, iz: string, deger = 60) => ({ kimlik: "kvkk.test.sure", durum: "ajan_incelemeli", parametreler: [{ ad: "sure", deger, birim: "gun" }], dayanaklar: [{ ...ALTMIS, alinti, metin_sha256: iz }] });
  const iz = await maddeIzi(MADDE_1);
  const sonuc = (k: object) => kos([yaz(belge, "cayma", [k]), "--yaz"]);
  expect(await sonuc(kural(ALTMIS.alinti, iz))).toMatchObject({ kod: 0, cikti: expect.stringContaining("1 alıntı") });
  expect(await sonuc(kural("Başvuru, tebliğden itibaren yetmiş gün içinde yapılır.", iz))).toMatchObject({ kod: 1, cikti: expect.stringContaining("kvkk.test.sure") });
  expect((await sonuc(kural(ALTMIS.alinti, iz, 30))).kod).toBe(1);
  // kuralın izi başka yoldan hesaplanmışsa araç bu maddeyi her çağrıda değişmiş sanırdı
  expect(await sonuc(kural(ALTMIS.alinti, "0".repeat(64)))).toMatchObject({ kod: 1, cikti: expect.stringContaining("metin_sha256") });
  expect(await kos([yaz(belge, "cayma", [])])).toMatchObject({ kod: 1, cikti: expect.stringContaining("kvkk.test.sure") });

  // iki sınırlı süre: ikinci sınır alıntının ikinci süresidir
  const sikayet = (ikinciDeger: number, ikinciAlinti = SIKAYET.alinti) =>
    kos([
      yaz(kurala("kvkk_kurula_sikayet", SIKAYET, { ikinci_sinir: { kural: "kvkk.test.ust", parametre: "ust", tr_uri: SIKAYET.tr_uri } }), "kvkk_kurula_sikayet", [
        { kimlik: "kvkk.test.sure", durum: "ajan_incelemeli", parametreler: [{ ad: "sure", deger: 30, birim: "gun" }], dayanaklar: [{ ...SIKAYET, metin_sha256: iz3 }] },
        { kimlik: "kvkk.test.ust", durum: "taslak", parametreler: [{ ad: "ust", deger: ikinciDeger, birim: "gun" }], dayanaklar: [{ ...SIKAYET, alinti: ikinciAlinti, metin_sha256: iz3 }] },
      ]),
    ]);
  const iz3 = await maddeIzi(MADDE_3);
  expect(await sikayet(60)).toMatchObject({ kod: 0, cikti: expect.stringMatching(/bilgi: ikinci_sinir: .*'taslak'/) });
  expect(await sikayet(30)).toMatchObject({ kod: 1, cikti: expect.stringContaining("ikinci_sinir: kvkk.test.ust: 30 gun") });
  expect(await sikayet(60, SIKAYET.alinti.replace("yapılır", "yapılabilir"))).toMatchObject({ kod: 1, cikti: expect.stringContaining("ikinci_sinir: kvkk.test.ust kuralında alıntı") });
});

test("tohum_yoksa_indirmez", async () => {
  const istek = vi.fn(() => Promise.reject(new Error("test: ağ yok")));
  vi.stubGlobal("fetch", istek);
  const onbellek = geciciDizin();
  const { kod, cikti } = await kos([yaz(sureKaydi(GUN_60, [ALTMIS]))], { satirlariOku: () => tohumSatirlari(onbellek) });
  expect(kod).toBe(2);
  expect(cikti).toContain("tohum_onbellekte_yok");
  // yarım inmiş dosya da kullanılmaz; ileti yokluğu ve bozukluğu birlikte söyler
  writeFileSync(join(onbellek, `maddeler-${TOHUM.commit.slice(0, 12)}.parquet`), "yarım");
  const bozuk = await kos([yaz(sureKaydi(GUN_60, [ALTMIS]))], { satirlariOku: () => tohumSatirlari(onbellek) });
  expect(bozuk).toMatchObject({ kod: 2, cikti: expect.stringMatching(/eksik ya da bozuk/) });
  expect(istek).not.toHaveBeenCalled();
});

test("dosya_verilmezse_hepsi_sinanir", async () => {
  const kok = dirname(dirname(yaz(sureKaydi(GUN_60, [ALTMIS]))));
  const { kod, cikti } = await kos([], { kok });
  expect(cikti).toContain("odeme_emrine_itiraz.yaml: tamam (1 alıntı)");
  for (const ad of [...HESAP_SURELERI.filter((s) => s !== "odeme_emrine_itiraz"), "ortak/sayim", "ortak/tatil-gunleri"]) expect(cikti).toContain(`${ad}.yaml: YAML okunamadı`);
  expect(cikti).not.toContain("ceza-yollari"); // dayanağı yoktur
  expect(cikti).toContain(`${HESAP_SURELERI.length + 2} dosya, 1 alıntı; ${HESAP_SURELERI.length + 1} dosyada sorun var`);
  expect(kod).toBe(1);
});

test("okunamayan_dosyanin_adi_yazilir", async () => {
  // aynı dayanağa YAML takma adı: yama yapılamaz, dosyaya dokunulmaz
  const yol = yaz(sureKaydi(GUN_60, [ALTMIS]));
  const takmaAdli = oku(yol).replace("dogrulama_tarihi: null", "dogrulama_tarihi: &bos null").replace("dogrulama_kaynagi: null", "dogrulama_kaynagi: *bos");
  writeFileSync(yol, takmaAdli);
  expect(await kos([yol, "--yaz"])).toMatchObject({ kod: 1, cikti: expect.stringMatching(/odeme_emrine_itiraz\.yaml: .*yazılamadı.*takma ad/) });
  expect(oku(yol)).toBe(takmaAdli);

  const katalog = join(dirname(dirname(yol)), "gateway", "src", "uretilen", "kurallar.json");
  for (const icerik of ["{}", "{", null]) {
    if (icerik === null) rmSync(katalog);
    else writeFileSync(katalog, icerik);
    expect(await kos([yol]), String(icerik)).toMatchObject({ kod: 2, cikti: expect.stringContaining("gateway/src/uretilen/kurallar.json") });
  }
});

test("yanlis_arguman", async () => {
  expect((await kos(["--indir"])).kod).toBe(2);
  expect((await kos([join(geciciDizin(), "baska.yaml")])).kod).toBe(2);
});
