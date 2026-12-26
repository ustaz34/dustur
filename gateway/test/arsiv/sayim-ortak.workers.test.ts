// Tam sayımın ortak testi: gerçek yazıcının (`sayAdimi` … `kovaAdimi` … `ozetAdimi` … `yayimlaAdimi`) yazdığı sürümü kapının gerçek okuyucusu (`sayim/oku.ts`) okur. Beklenen sayılar kayıt ve toplama koduna
// dokunmadan, metinleri üreten karar listesinden sayılır. Yerel D1 ve R2; ağ yoktur, metinler sentetiktir.

import { expect, test } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { baslaAdimi, dizinAdimi, sayAdimi, yaz } from "../../src/arsiv/ice-aktarma/karar-sayimi";
import { denetimAdimi, ozetAdimi, silAdimi, yayimlaAdimi, type DenetimSonucu } from "../../src/arsiv/ice-aktarma/sayim-bitis";
import { kovaAdimi, type KovaSonucu } from "../../src/arsiv/ice-aktarma/sayim-kova";
import { maddeDagilimi, maddeKararlari, sayimBilgisi, sayimOnbelleginiBosalt, type SayimSuzgeci } from "../../src/arsiv/sayim/oku";
import { GUNCEL_ANAHTARI, KOVA_SAYISI } from "../../src/arsiv/sayim/surum";
import type { SonucTuru } from "../../src/tipler";
import { kunyeleriYaz, ortam, paketAdi, paketYaz, R2, r2Sayaci, S, saklanan, sayimKancalari } from "./sayim-arsivi";

sayimKancalari();

/** `birim`: yanıttaki ad. `null`: ilk derece, hiçbir maddenin sayısına girmez. */
type Mahkeme = { kaynak: string; daire: string; birim: string | null; hukumler: readonly (readonly [string, SonucTuru])[] };
const YARGITAY_HUKUMLERI = [["hükmün ONANMASINA", "onama"], ["hükmün BOZULMASINA", "bozma"], ["temyiz isteminin REDDİNE", "istemin_reddi"], ["hükmün DÜZELTİLEREK ONANMASINA", "duzelterek_onama"]] as const;
const MAHKEMELER: readonly Mahkeme[] = [
  { kaynak: "yargitay", daire: "3. Hukuk Dairesi", birim: "3. Hukuk Dairesi", hukumler: YARGITAY_HUKUMLERI },
  { kaynak: "yargitay", daire: "6. Hukuk Dairesi", birim: "6. Hukuk Dairesi", hukumler: YARGITAY_HUKUMLERI },
  { kaynak: "danistay", daire: "6. Daire", birim: "Danıştay 6. Daire", hukumler: [["İdare Mahkemesi kararının ONANMASINA", "onama"], ["İdare Mahkemesi kararının BOZULMASINA", "bozma"]] },
  { kaynak: "emsal", daire: "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi", birim: "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi", hukumler: [["davacının istinaf başvurusunun ESASTAN REDDİNE", "esastan_ret"]] },
  { kaynak: "emsal", daire: "Örnek 1. Asliye Hukuk Mahkemesi", birim: null, hukumler: [["Davanın REDDİNE", "ret"]] },
];
const MADDELER = [
  ["TBK'nın 352. maddesi", "6098/352"],
  ["TBK'nın 344. maddesi", "6098/344"],
  ["TMK'nın 2. maddesi", "4721/2"],
  ["TBK'nın geçici 1. maddesi", "6098/geçici 1"],
  ["HMK'nın 353. maddesi", "6100/353"], // usul
] as const;
const TARIHLER = [null, "2019-03-01", "2020-12-31", "2021-01-01", "2021-05-04", "2024-01-31"];

type Karar = { kimlik: string; m: Mahkeme; hukum: string; tur: SonucTuru; tarih: string | null; maddeler: string[]; sozler: string[]; karsiOy: string | null };

/** İlk madde çok, öbürleri az anılır. */
function uret(adet: number, bas: number): Karar[] {
  let a = 7 + bas;
  const r = (n: number): number => Math.floor(((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n);
  const sec = <T>(l: readonly T[]): T => l[r(l.length)]!;
  return Array.from({ length: adet }, (_, i) => {
    const m = sec(MAHKEMELER);
    const [hukum, tur] = sec(m.hukumler);
    const secilen = MADDELER.filter((_, n) => r(n === 0 ? 2 : 6) === 0);
    const kalan = MADDELER.slice(0, 4).filter((x) => !secilen.includes(x));
    const karsi = m.kaynak === "yargitay" && kalan.length > 0 && r(8) === 0 ? sec(kalan) : null;
    return { kimlik: `${m.kaynak}:${bas + i}`, m, hukum, tur, tarih: sec(TARIHLER), maddeler: secilen.map(([, x]) => x), sozler: secilen.map(([x]) => x), karsiOy: karsi?.[0] ?? null };
  });
}
const metni = (k: Karar): string =>
  `MAHKEMESİ : Örnek Mahkemesi\n\nDosya incelendi, gereği düşünüldü:\n${k.kimlik.split(":")[1]}. dosyada ${k.sozler.length === 0 ? "genel hükümler" : k.sozler.join(" ile ")} uygulanmıştır.\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${k.hukum}, ` +
  (k.karsiOy === null ? "oybirliğiyle karar verildi." : `oyçokluğuyla karar verildi.\n\nKARŞI OY\nOlayda ${k.karsiOy} uygulanmalıydı.`);

const PAKET_KARARI = 20;
async function yukle(kararlar: readonly Karar[], ilkPaket: number): Promise<void> {
  for (let i = 0; i < kararlar.length; i += PAKET_KARARI) {
    const l = kararlar.slice(i, i + PAKET_KARARI);
    await kunyeleriYaz(await paketYaz(paketAdi(ilkPaket + i / PAKET_KARARI), { adet: l.length, metin: (n) => metni(l[n]!), kunye: (n) => ({ corpus_id: l[n]!.kimlik, source: l[n]!.m.kaynak, daire: l[n]!.m.daire, karar_tarihi: l[n]!.tarih }) }));
  }
}

/** İşin adımları, küçük üyelerle: çok anılan madde yıla, yıl da üyelere bölünür. */
async function sayVeYayimla(ab: ArsivBaglami, surum: string, taban?: string): Promise<void> {
  const plan = await baslaAdimi(ab, { is: "say", surum, ...(taban === undefined ? {} : { taban }) });
  const baslar: number[] = [];
  for (let sira = plan.bas; sira <= plan.son; ) {
    baslar.push(sira);
    sira = (await sayAdimi(ab, plan, sira)).son + 1;
  }
  expect(baslar.length).toBeGreaterThan(1);
  const dizin = await dizinAdimi(ab, plan, baslar);
  const kovalar: KovaSonucu[] = [];
  for (let kova = 0; kova < KOVA_SAYISI; kova++) kovalar.push(await kovaAdimi(ab, { surum, taban: plan.taban, kova }, { yaz: (ad, bayt) => yaz(ab, ad, bayt, "application/octet-stream"), uyeSatiri: 12, gecisSatiri: 30 }));
  const denetimler: DenetimSonucu[] = [];
  for (const kaynak of Object.keys(dizin.kaynaklar)) denetimler.push(await denetimAdimi(ab, plan, kaynak));
  expect(await ozetAdimi(ab, plan, dizin, kovalar, denetimler)).toMatchObject({ durum: "tamam" });
  await yayimlaAdimi(ab, surum);
}

const SUZGECLER: [SayimSuzgeci, (k: Karar) => boolean][] = [
  [{}, () => true],
  [{ daire: "3. HD" }, (k) => k.m.birim === "3. Hukuk Dairesi"],
  [{ daire: "Danıştay 6. D." }, (k) => k.m.birim === "Danıştay 6. Daire"],
  [{ yil_bas: 2021, yil_bit: 2021 }, (k) => k.tarih?.startsWith("2021") === true],
  [{ daire: "6. Hukuk Dairesi", yil_bit: 2020 }, (k) => k.m.birim === "6. Hukuk Dairesi" && k.tarih !== null && k.tarih < "2021"],
];

/** Okuyucunun her maddede ve süzgeçte verdiği sayı, kararlardan ayrıca sayılanla aynıdır. */
async function karsilastir(ab: ArsivBaglami, kararlar: readonly Karar[], surum: string, gun: string): Promise<void> {
  sayimOnbelleginiBosalt();
  const b = (await sayimBilgisi(ab))!;
  expect(b).toMatchObject({ surum, sayim_tarihi: gun });
  for (const [kaynak, ad] of [["yargitay", "Yargıtay"], ["danistay", "Danıştay"], ["emsal", "istinaf ve ilk derece"]] as const) expect.soft(b.arsiv).toContain(`${ad} ${kararlar.filter((k) => k.m.kaynak === kaynak).length} karar (1 Mart 2019 – 31 Ocak 2024)`);

  for (const anahtar of [...MADDELER.map(([, x]) => x), "6098/999"]) {
    const [kanun_no, madde] = anahtar.split("/") as [string, string];
    for (const [suzgec, uyar] of SUZGECLER) {
      const ad = `${anahtar} ${JSON.stringify(suzgec)}`;
      const beklenen = kararlar.filter((k) => k.m.birim !== null && k.maddeler.includes(anahtar) && uyar(k));
      const say = <T>(l: readonly T[], anahtari: (x: T) => string, adet: (x: T) => number): Record<string, number> => l.reduce<Record<string, number>>((t, x) => ({ ...t, [anahtari(x)]: (t[anahtari(x)] ?? 0) + adet(x) }), {});
      const d = await maddeDagilimi(ab, b, { kanun_no, madde }, suzgec, 10_000);
      expect.soft(d.payda, ad).toBe(beklenen.length);
      expect.soft(Object.fromEntries(Object.entries(d.tur_toplamlari).filter(([, n]) => n > 0)), ad).toEqual(say(beklenen, (k) => k.tur, () => 1));
      expect.soft(say(d.satirlar, (x) => `${x.yil} ${x.daire} ${x.tur}`, (x) => x.sayi), ad).toEqual(say(beklenen, (k) => `${k.tarih === null ? null : Number(k.tarih.slice(0, 4))} ${k.m.birim} ${k.tur}`, () => 1));

      const usul = anahtar === "6100/353";
      const l = await maddeKararlari(ab, b, { kanun_no, madde }, suzgec, { turBasina: 1, ust: 0 });
      expect.soft(l.toplam, ad).toBe(usul ? 0 : beklenen.length);
      expect.soft(l.suzgecsiz, ad).toBe(usul ? 0 : kararlar.filter((k) => k.m.birim !== null && k.maddeler.includes(anahtar)).length);
      for (const x of l.secilen) {
        // Seçilen karar listededir, türünün en yenisidir.
        const k = beklenen.find((y) => y.kimlik === x.corpus_id);
        expect.soft([x.tarih, x.tur], `${ad} ${x.corpus_id}`).toEqual([k?.tarih, k?.tur]);
        expect.soft(beklenen.some((y) => y.tur === x.tur && (y.tarih ?? "") > (x.tarih ?? "")), ad).toBe(false);
      }
      // Okuyucu en çok dört üyeye bakar; bütün liste okunduysa her tür bulunmuş olmalıdır.
      if (l.bakilan === l.toplam) expect.soft(new Set(l.secilen.map((x) => x.tur)), ad).toEqual(new Set(usul ? [] : beklenen.map((k) => k.tur)));
    }
  }
}

test("yazilan_surumu_kapi_okur_sayilar_kararlarinkidir", async () => {
  const ilk = uret(240, 1);
  await yukle(ilk, 0);
  const ab = ortam("2027-01-24T21:30:00.000Z").ab; // İstanbul'da 25 Ocak
  await sayVeYayimla(ab, S);
  await karsilastir(ab, ilk, S, "2027-01-25");
  // Örnek boş değil: madde bölünmüştür, karşı oyda ve ilk derecede geçen madde vardır.
  const sayisi = (anahtar: string): number => ilk.filter((k) => k.m.birim !== null && k.maddeler.includes(anahtar)).length;
  expect(sayisi("6098/352")).toBeGreaterThan(60);
  expect(sayisi("6098/geçici 1")).toBeGreaterThan(12);
  expect(ilk.filter((k) => k.karsiOy !== null).length).toBeGreaterThan(3);
  expect(ilk.filter((k) => k.m.birim === null && k.maddeler.includes("6098/352")).length).toBeGreaterThan(3);

  // Yeni kararlar tabana eklenir; ara parçalar ve eski sürüm silinince de okunur.
  const ek = uret(120, 1_001);
  await yukle(ek, 12);
  const sonra = ortam("2027-02-20T09:00:00.000Z").ab;
  await sayVeYayimla(sonra, "2027-02", S);
  await silAdimi(sonra, "2027-02", "ara");
  await silAdimi(ortam("2027-02-21T09:00:00.000Z").ab, S, "surum");
  await karsilastir(sonra, [...ilk, ...ek], "2027-02", "2027-02-20");
  expect((await sayimBilgisi(sonra))?.surum).toBe("2027-02");
  expect(await r2Sayaci()).toBe((await saklanan()) - (await R2.head(GUNCEL_ANAHTARI))!.size); // yalnız işaret sayaçta değildir
  await yayimlaAdimi(sonra, null);
  sayimOnbelleginiBosalt();
  expect(await sayimBilgisi(sonra)).toBeNull();
}, 120_000);
