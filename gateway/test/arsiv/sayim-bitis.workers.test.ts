// Tam sayımın bitişi (tam sayım planı, Görev 4): src/arsiv/ice-aktarma/sayim-bitis.ts ve işin bütünü (`kararlariSay`). Yerel D1 ve yerel R2 üzerinde, sahte Workflow adımıyla; ağ yoktur. Metinler ve künyeler sentetiktir.

import { NonRetryableError } from "cloudflare:workflows";
import { describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { yaz, type DizinSonucu } from "../../src/arsiv/ice-aktarma/karar-sayimi";
import { denetimAdimi, ozetAdimi, silAdimi, yayimlaAdimi, type DenetimSonucu } from "../../src/arsiv/ice-aktarma/sayim-bitis";
import { KOVA_SURUMU, kovaAdimi, type KovaSonucu } from "../../src/arsiv/ice-aktarma/sayim-kova";
import { PaketYazici, uyeCoz } from "../../src/arsiv/paket";
import { BICIM_SURUMU, GUNCEL_ANAHTARI, KOVA_SAYISI, kovaAdi, kovaNo, parcaAdi, SAYIM_SURUMU, surumYolu, type DenetimOrnegi, type GuncelSurum, type KovaDizini, type SurumOzeti } from "../../src/arsiv/sayim/surum";
import {
  arsivKur, baskaGzip, bayti, doldur, esit, hata, inenPaketler, isKos, json, kaliciHata, KARISIK, kos, kunyeleriYaz, metni, ortam, PAKET_ONEKI, paketAdi, paketYaz, plani, R2, r2Bosalt, r2Hali, r2Sayaci, S, saklanan, say, sayimKancalari, SICAK, SOGUK, tekSayim,
  type PaketTanimi, type Uye,
} from "./sayim-arsivi";

sayimKancalari();

const YENI = "2027-02";
const TBK352 = "6098/352";

/** Sürümün 64 kovası; az satırda da yıla bölünsün diye `uyeSatiri` verilebilir. */
async function kovalariYaz(ab: ArsivBaglami, surum = S, uyeSatiri?: number): Promise<KovaSonucu[]> {
  const { taban } = await plani(surum);
  const l: KovaSonucu[] = [];
  for (let kova = 0; kova < KOVA_SAYISI; kova++) l.push(await kovaAdimi(ab, { surum, taban, kova }, { yaz: (ad, bayt) => yaz(ab, ad, bayt, "application/octet-stream"), ...(uyeSatiri === undefined ? {} : { uyeSatiri }) }));
  return l;
}

async function kovaOku(surum: string, madde: string): Promise<{ dizin: KovaDizini; bin: Uint8Array }> {
  const kova = kovaNo(madde);
  return { dizin: JSON.parse(await uyeCoz(await bayti(surumYolu(surum, kovaAdi(kova, "json.gz"))))) as KovaDizini, bin: await bayti(surumYolu(surum, kovaAdi(kova, "bin"))) };
}
/** Maddenin son listesindeki satırlar, üye üye. */
async function listesi(madde: string, surum = S): Promise<string[][]> {
  const { dizin, bin } = await kovaOku(surum, madde);
  return await Promise.all((dizin.maddeler[madde]?.l ?? []).map(async ([, , , ofset, uzunluk]) => (await uyeCoz(bin.subarray(ofset, ofset + uzunluk))).trimEnd().split("\n")));
}
/** Maddenin `sira`ncı liste üyesini değiştirir: yeni üye dosyanın sonuna eklenir, dizin ona çevrilir. */
async function listeyiBoz(madde: string, degistir: (satirlar: string[]) => string[], { surum = S, sira = 0 } = {}): Promise<void> {
  const { dizin, bin } = await kovaOku(surum, madde);
  const uye = dizin.maddeler[madde]!.l[sira]!;
  const satirlar = degistir((await listesi(madde, surum))[sira]!);
  const y = new PaketYazici();
  const { uzunluk } = await y.ekle(satirlar.map((x) => `${x}\n`).join(""));
  const yeni = new Uint8Array(bin.byteLength + uzunluk);
  yeni.set(bin);
  yeni.set(y.bitir(), bin.byteLength);
  dizin.maddeler[madde]!.l[sira] = [uye[0], uye[1], satirlar.length, bin.byteLength, uzunluk];
  const d = new PaketYazici();
  await d.ekle(JSON.stringify(dizin));
  await R2.put(surumYolu(surum, kovaAdi(kovaNo(madde), "bin")), yeni);
  await R2.put(surumYolu(surum, kovaAdi(kovaNo(madde), "json.gz")), d.bitir());
}
const kimligi = (satir: string): string => (JSON.parse(satir) as unknown[])[4] as string;

/** Bu kararların listelerdeki satırları, sayımdan ayrı sayılır. */
const satirSayisi = (uyeler: readonly Uye[], secilen?: ReadonlySet<string>): number => [...tekSayim(uyeler).liste.values()].flat().filter((x) => secilen?.has(kimligi(x)) !== false).length;

const isaret = async (): Promise<GuncelSurum | null> => (await (await R2.get(GUNCEL_ANAHTARI))?.json<GuncelSurum>()) ?? null;
/** `guncel.json` sayaca girmez; öbür her nesne girer. */
const sayactaki = async (): Promise<number> => (await saklanan()) - ((await R2.head(GUNCEL_ANAHTARI))?.size ?? 0);
/** Yalnız yayın ve temizlik koşullarının okuduğu alanlarla. */
const kisaOzet = async (surum: string, ek: Partial<SurumOzeti> = {}): Promise<void> => void (await R2.put(surumYolu(surum, "ozet.json"), JSON.stringify({ surum, bicim: BICIM_SURUMU, sayim_surumu: SAYIM_SURUMU, durum: "tamam", kismi: false, ...ek })));
const yayimla = (surum: string | null) => ({ is: "yayimla", surum });
const temizle = (surum: string, kapsam: "ara" | "surum") => ({ is: "temizle", surum, kapsam });

describe("denetim", () => {
  test("denetim_farki_kimligiyle_yazar", async () => {
    await arsivKur(esit(3, 10));
    const ab = ortam().ab;
    const d = await kos(ortam(), say());
    const kovalar = await kovalariYaz(ab);
    const plan = await plani();
    const aranan = d.liste_cifti; // bütün kararlar örnektir
    expect(aranan).toBeGreaterThan(20);
    expect(await denetimAdimi(ab, plan, "yargitay")).toEqual({ bakilan: 30, ayni: 30, aranan, farkli: [] });
    const [liste] = await listesi(TBK352);
    const kurban = kimligi(liste![2]!);
    const bozmalar: [string, (l: string[]) => string[]][] = [
      ["satır silinmiş", (l) => l.filter((x) => kimligi(x) !== kurban)],
      ["satır yinelenmiş", (l) => l.flatMap((x) => (kimligi(x) === kurban ? [x, x] : [x]))],
      ["satır başka türle yazılmış", (l) => l.map((x) => (kimligi(x) === kurban ? x.replace(/"(?:onama|bozma|istemin_reddi)"/, '"iptal"') : x))],
      ["satır başka türle bir daha yazılmış", (l) => l.flatMap((x) => (kimligi(x) === kurban ? [x, x.replace(/"(?:onama|bozma|istemin_reddi)"/, '"iptal"')] : [x]))],
    ];
    const hal = await kovaOku(S, TBK352);
    let son: DenetimSonucu | undefined;
    for (const [ad, boz] of bozmalar) {
      await listeyiBoz(TBK352, boz);
      expect.soft((son = await denetimAdimi(ab, plan, "yargitay")), ad).toEqual({ bakilan: 30, ayni: 29, aranan, farkli: [kurban] });
      const y = new PaketYazici();
      await y.ekle(JSON.stringify(hal.dizin));
      await R2.put(surumYolu(S, kovaAdi(kovaNo(TBK352), "bin")), hal.bin);
      await R2.put(surumYolu(S, kovaAdi(kovaNo(TBK352), "json.gz")), y.bitir());
    }
    expect(await ozetAdimi(ab, plan, d, kovalar, [son!])).toMatchObject({ durum: "denetim_farkli", denetim: { bakilan: 30, ayni: 29, aranan, farkli: [kurban] } });
    expect(await json<SurumOzeti>("ozet.json")).toMatchObject({ durum: "denetim_farkli", denetim: { farkli: [kurban] } });
  });

  test("bolunmus_listede_ve_tarihsiz_kararda_da_bulur", async () => {
    // Üye başına iki satır: çok anılan madde yıla, yıl da üyelere bölünür; tarihsizler kendi üyelerindedir.
    await arsivKur(Array.from({ length: 4 }, () => ({ adet: 10, kunye: (i) => (i % 4 === 0 ? { karar_tarihi: null } : i % 4 === 1 ? { karar_tarihi: "2021-12-31" } : {}) })));
    const ab = ortam().ab;
    const { liste_cifti } = await kos(ortam(), say());
    await kovalariYaz(ab, S, 2);
    const uyeler = await listesi(TBK352);
    expect(uyeler.length).toBeGreaterThan(3);
    const plan = await plani();
    expect(await denetimAdimi(ab, plan, "yargitay")).toEqual({ bakilan: 40, ayni: 40, aranan: liste_cifti, farkli: [] });
    // Son üye tarihsizdir, ilki en yeni yıldır.
    for (const sira of [uyeler.length - 1, 0]) {
      const kurban = kimligi(uyeler[sira]![0]!);
      await listeyiBoz(TBK352, (l) => l.slice(1), { sira });
      expect.soft((await denetimAdimi(ab, plan, "yargitay")).farkli).toContain(kurban);
    }
  });

  const KAYNAKLAR = [["yargitay", "3. Hukuk Dairesi"], ["danistay", "6. Daire"], ["emsal", "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi"], ["aym_norm", ""], ["aym_bb", "Birinci Bölüm"]] as const;
  const kaynakPaketi = ([source, daire]: readonly [string, string], adet = 6): PaketTanimi => ({ adet, kunye: (i) => ({ corpus_id: `${source}:${i}`, source, daire }) });

  test("denetim_her_kaynaga_bakar", async () => {
    const paketler = await arsivKur(KAYNAKLAR.map((k) => kaynakPaketi(k)));
    const aranan = new Map(KAYNAKLAR.map(([k], i) => [k, satirSayisi(paketler[i]!)]));
    expect(Math.min(...aranan.values())).toBeGreaterThan(0);
    const o = ortam();
    const ozet = await isKos(o, say());
    expect(o.adim.adimlar.filter((x) => x.startsWith("denetim:")).sort()).toEqual(KAYNAKLAR.map(([k]) => `denetim:${k}`).sort());
    for (const [k] of KAYNAKLAR) expect.soft(o.sonuclar.get(`denetim:${k}`), k).toEqual({ bakilan: 6, ayni: 6, aranan: aranan.get(k), farkli: [] });
    expect(ozet).toMatchObject({ durum: "tamam", denetim: { bakilan: 30, ayni: 30, aranan: ozet.liste_cifti, farkli: [] } });
    // Her kaynağın bozuk satırını kendi denetimi bulur.
    const [ab, plan] = [ortam().ab, await plani()];
    const kurbanlar = new Map<string, string>();
    for (const satir of (await listesi(TBK352))[0]!) kurbanlar.set(kimligi(satir).split(":")[0]!, kimligi(satir));
    expect(kurbanlar.size).toBe(5);
    await listeyiBoz(TBK352, (l) => l.filter((x) => ![...kurbanlar.values()].includes(kimligi(x))));
    for (const [k] of KAYNAKLAR) expect.soft(await denetimAdimi(ab, plan, k), k).toEqual({ bakilan: 6, ayni: 5, aranan: aranan.get(k), farkli: [kurbanlar.get(k)] });
  });

  test("ilk_derece_listede_cikarsa_fark_sayilir", async () => {
    await arsivKur([kaynakPaketi(KAYNAKLAR[0]), kaynakPaketi(["emsal", "Örnek 1. Asliye Hukuk Mahkemesi"])]);
    const ab = ortam().ab;
    await kos(ortam(), say());
    await kovalariYaz(ab);
    const plan = await plani();
    expect(await denetimAdimi(ab, plan, "emsal")).toEqual({ bakilan: 6, ayni: 6, aranan: 0, farkli: [] });
    const satirlar = (await listesi(TBK352)).flat();
    expect(satirlar.some((x) => kimligi(x).startsWith("emsal:"))).toBe(false);
    const { results } = await SOGUK.prepare("SELECT corpus_id FROM kunye WHERE source = 'emsal' ORDER BY rowid").all<{ corpus_id: string }>();
    // Altı karardan yalnız TBK 352'yi ananı o listede aranır.
    const bulunan: string[] = [];
    for (const { corpus_id } of results) {
      await listeyiBoz(TBK352, () => [...satirlar, JSON.stringify(["2021-03-15", "ret", "ornek", null, corpus_id])]);
      bulunan.push(...(await denetimAdimi(ab, plan, "emsal")).farkli);
    }
    expect(bulunan.length).toBeGreaterThan(0);
    expect(new Set(bulunan).size).toBe(bulunan.length);
  });

  test("maddesiz_kararlar_ayni_cikar_aranan_sifirdir", async () => {
    // «20/20 aynı» tek başına listenin sınandığını söylemez.
    await arsivKur([{ adet: 20, metin: (i) => metni(i % 2 === 0 ? 3 : 2) }]); // genel hükümler ve usul maddesi
    const o = ortam();
    expect((await isKos(o, say())).denetim).toEqual({ bakilan: 20, ayni: 20, aranan: 0, farkli: [] });
    expect(o.sonuclar.get("denetim:yargitay")).toMatchObject({ bakilan: 20, aranan: 0 });
  });

  test("okunamayan_karar_farktir_gecici_hata_degildir", async () => {
    await arsivKur([{ adet: 4 }, { adet: 4 }]);
    const ab = ortam().ab;
    await kos(ortam(), say());
    await kovalariYaz(ab);
    const plan = await plani();
    // Geçici hatada adım yeniden denenir, kararlar farklı sayılmaz.
    const o = ortam();
    o.getOncesi = (anahtar) => {
      if (anahtar === paketAdi(1)) throw new Error("r2_gecici");
    };
    const h = await hata(denetimAdimi(o.ab, plan, "yargitay"));
    expect(h).not.toBeInstanceOf(NonRetryableError);
    // Sayıldıktan sonra değişmiş ya da kaybolmuş karar farktır.
    await R2.delete(paketAdi(1));
    await SOGUK.prepare("DELETE FROM kunye WHERE corpus_id = 'yargitay:1'").run();
    await SOGUK.prepare("UPDATE kunye SET source = 'emsal', daire = x'41' WHERE corpus_id = 'yargitay:2'").run(); // dizgi olmayan mahkeme adı `kararKaydi`yı düşürür
    const { bakilan, ayni, farkli } = await denetimAdimi(ab, plan, "yargitay");
    expect([bakilan, ayni, [...farkli].sort()]).toEqual([8, 2, [1, 2, 5, 6, 7, 8].map((n) => `yargitay:${n}`)]);
  });

  test("bozuk_ya_da_eksik_kova_denetimi_durdurur", async () => {
    await arsivKur(esit(1, 5));
    await kos(ortam(), say());
    const [ab, plan] = [ortam().ab, await plani()];
    await kovalariYaz(ab);
    const ad = (uzanti: "bin" | "json.gz") => surumYolu(S, kovaAdi(kovaNo(TBK352), uzanti));
    for (const uzanti of ["bin", "json.gz"] as const) {
      const eski = await bayti(ad(uzanti));
      await R2.put(ad(uzanti), eski.slice(0, 15));
      expect.soft(await kaliciHata(denetimAdimi(ab, plan, "yargitay")), uzanti).toBe("karar_sayimi_kova_tutmuyor");
      await R2.delete(ad(uzanti));
      expect.soft(await kaliciHata(denetimAdimi(ab, plan, "yargitay")), uzanti).toBe("karar_sayimi_kova_tutmuyor");
      await R2.put(ad(uzanti), eski);
    }
    expect((await denetimAdimi(ab, plan, "yargitay")).farkli).toEqual([]);
    // Gzip'i sağlam, içi JSON değil: ileti içerik taşımaz.
    const y = new PaketYazici();
    await y.ekle('{"maddeler":yargitay:1');
    const dizin = await bayti(ad("json.gz"));
    await R2.put(ad("json.gz"), y.bitir());
    expect(await kaliciHata(denetimAdimi(ab, plan, "yargitay"))).toBe("karar_sayimi_kova_tutmuyor");
    await R2.put(ad("json.gz"), dizin);
    await listeyiBoz(TBK352, (l) => [...l, '["2021-05-04",yargitay:1']);
    expect(await kaliciHata(denetimAdimi(ab, plan, "yargitay"))).toBe("karar_sayimi_kova_tutmuyor");
  });

  test("taban_buyukken_ekten_de_iki_yuz_ornek_denetlenir", async () => {
    const uyeler = (await arsivKur(esit(21, 13))).flat(); // 273 karar
    const ornekte = async (surum: string, ek?: true): Promise<number> => satirSayisi(uyeler, new Set((await json<DenetimOrnegi[]>("ornekler.json", surum)).filter((x) => x.ek === ek).map((x) => x.corpus_id)));
    const ilk = await isKos(ortam(), say());
    const taban = { bakilan: 200, ayni: 200, aranan: await ornekte(S) };
    expect(ilk.denetim).toEqual({ ...taban, farkli: [] }); // tabansız özette ayrım yoktur
    const ek = [await paketYaz(paketAdi(21), { adet: 70 }), await paketYaz(paketAdi(22), { adet: 140 })].flat();
    await kunyeleriYaz(ek);
    uyeler.push(...ek);
    const o = ortam();
    const { denetim } = await isKos(o, say({ taban: S }, YENI));
    const ekten = { bakilan: 200, ayni: 200, aranan: await ornekte(YENI, true) };
    const aranan = taban.aranan + ekten.aranan;
    expect(ekten.aranan).not.toBe(taban.aranan);
    expect(denetim).toEqual({ bakilan: 400, ayni: 400, aranan, farkli: [], taban, ek: ekten });
    expect(o.sonuclar.get("denetim:yargitay")).toEqual({ bakilan: 400, ayni: 400, aranan, farkli: [], ek: ekten });
    // Ekin bozuk satırı ekte görünür.
    const [ab, plan] = [ortam().ab, await plani(YENI)];
    const ornekler = new Set((await json<{ corpus_id: string; ek?: boolean }[]>("ornekler.json", YENI)).filter((x) => x.ek).map((x) => x.corpus_id));
    const kurban = (await listesi(TBK352, YENI)).flat().map(kimligi).find((x) => ornekler.has(x))!;
    await listeyiBoz(TBK352, (l) => l.filter((x) => kimligi(x) !== kurban), { surum: YENI });
    expect(await denetimAdimi(ab, plan, "yargitay")).toEqual({ bakilan: 400, ayni: 399, aranan, farkli: [kurban], ek: { ...ekten, ayni: 199 } });
  }, 60_000);
});

describe("özet", () => {
  test("eksik_kovada_ozet_yazilmaz", async () => {
    await arsivKur([{ adet: 10, bozuk: [3] }, { adet: 5 }]);
    const ab = ortam().ab;
    const d = await kos(ortam(), say());
    const kovalar = await kovalariYaz(ab);
    const plan = await plani();
    const denetim = [await denetimAdimi(ab, plan, "yargitay")];
    const dolu = kovalar.findIndex((x) => x.cift > 0);
    const bos = kovalar.findIndex((x) => x.cift === 0);
    const bozuklar: [string, DizinSonucu, KovaSonucu[], DenetimSonucu[]][] = [
      ["satırı olmayan kova eksik", d, kovalar.filter((_, i) => i !== bos), denetim],
      ["satırı olan kova eksik", d, kovalar.filter((_, i) => i !== dolu), denetim],
      ["bir kova iki kez, biri hiç", d, kovalar.map((x, i) => (i === bos ? { ...x, kova: dolu } : x)), denetim],
      ["fazla kova", d, [...kovalar, kovalar[bos]!], denetim],
      ["satır sayısı tutmuyor", { ...d, liste_cifti: d.liste_cifti + 1 }, kovalar, denetim],
      ["karar sayısı tutmuyor", { ...d, islenen: d.islenen - 1 }, kovalar, denetim],
      ["açılamayan sayılmamış", { ...d, acilamayan: 0 }, kovalar, denetim],
      ["denetlenmeyen kaynak var", d, kovalar, []],
    ];
    for (const [ad, x, k, n] of bozuklar) expect.soft(await kaliciHata(ozetAdimi(ab, plan, x, k, n)), ad).toBe("karar_sayimi_toplam_tutmuyor");
    expect(await R2.head(surumYolu(S, "ozet.json"))).toBeNull();
    expect((await ozetAdimi(ab, plan, d, kovalar, denetim)).durum).toBe("tamam");
  });

  test("iki_kodun_kovalari_tek_ozette_toplanmaz", async () => {
    // Sayım sürerken kod dağıtılırsa biten adımların saklı sonuçları eski kodundur: özet bütün kovalar için yeni sayıyı söyleyemez, onu taban alan da yanılırdı.
    await arsivKur(esit(1, 5));
    const ab = ortam().ab;
    const d = await kos(ortam(), say());
    const kovalar = await kovalariYaz(ab);
    const plan = await plani();
    const denetim = [await denetimAdimi(ab, plan, "yargitay")];
    for (const kova_surumu of [KOVA_SURUMU - 1, undefined]) {
      const karisik = kovalar.map((x) => (x.kova === 5 ? ({ ...x, kova_surumu } as KovaSonucu) : x));
      expect.soft(await kaliciHata(ozetAdimi(ab, plan, d, karisik, denetim)), String(kova_surumu)).toBe("karar_sayimi_kova_eski");
    }
    expect(await R2.head(surumYolu(S, "ozet.json"))).toBeNull();
    expect((await ozetAdimi(ab, plan, d, kovalar, denetim)).kova_surumu).toBe(KOVA_SURUMU);
  });

  test("ozet_butun_sayilari_tasir", async () => {
    await arsivKur([{ adet: 6, bozuk: [5], kunye: KARISIK }, { adet: 9 }]);
    const o = ortam("2027-01-24T21:30:00.000Z"); // İstanbul'da ertesi gün
    const ozet = await isKos(o, say());
    const { okunan_bayt, parca_bayt, ...dizin } = o.sonuclar.get("dizin") as DizinSonucu;
    const kovalar = [...o.sonuclar].filter(([ad]) => ad.startsWith("kova:")).map(([, x]) => x as KovaSonucu);
    const boy = async (uzanti: string): Promise<number> => (await R2.list({ prefix: surumYolu(S, "kova/") })).objects.filter((x) => x.key.endsWith(uzanti)).reduce((t, x) => t + x.size, 0);
    expect(ozet).toEqual({
      surum: S,
      bicim: 1,
      sayim_surumu: SAYIM_SURUMU,
      kova_surumu: KOVA_SURUMU,
      taban: null,
      bas: 1,
      son: 15,
      son_kimlik: "yargitay:15",
      kismi: false,
      durum: "tamam",
      sayim_tarihi: "2027-01-25",
      ...dizin,
      madde: kovalar.reduce((t, x) => t + x.madde, 0),
      bayt: { okunan: okunan_bayt, parca: parca_bayt, kova: await boy(".bin"), dizin: await boy(".json.gz") },
      denetim: { bakilan: 14, ayni: 14, aranan: dizin.liste_cifti, farkli: [] },
    } satisfies SurumOzeti);
    expect(ozet).toMatchObject({ kunye_satiri: 15, islenen: 14, acilamayan: 1 });
    expect(ozet.madde).toBeGreaterThan(3);
    expect(await json("ozet.json")).toEqual(ozet);
    const turu = async (ad: string): Promise<string | undefined> => (await R2.head(surumYolu(S, ad)))?.httpMetadata?.contentType;
    expect(await Promise.all(["ozet.json", kovaAdi(0, "json.gz"), kovaAdi(0, "bin")].map(turu))).toEqual(["application/json", "application/gzip", "application/octet-stream"]);
  });

  test("sayim_gunu_isin_basladigi_gundur", async () => {
    // İş durup günler sonra sürerse arada yüklenen karar sayıma girmez: «sonraki kararlar bu sayıda yoktur» ancak başlangıç günüyle doğrudur.
    await arsivKur(esit(2, 3));
    const o = ortam();
    o.adim.sonra = async (ad) => {
      if (ad === "say:0") throw new Error("durduruldu");
    };
    await expect(isKos(o, say())).rejects.toThrow("durduruldu");
    expect((await isKos(ortam("2027-01-29T09:00:00.000Z"), say())).sayim_tarihi).toBe("2027-01-25");
  });
});

describe("yayın", () => {
  test("kismi_surum_yayimlanmaz", async () => {
    await arsivKur(esit(2, 3));
    const kanarya = `${S}-kanarya-1`;
    expect(await isKos(ortam(), say({ son: 3 }, kanarya))).toMatchObject({ durum: "tamam", kismi: true });
    expect(await kaliciHata(isKos(ortam(), yayimla(kanarya)))).toBe("karar_sayimi_surum_kismi");
    expect(await isaret()).toBeNull();
  });

  test("denetim_farkli_surum_yayimlanmaz", async () => {
    await kisaOzet(S);
    await yayimlaAdimi(ortam().ab, S);
    const once = await isaret();
    await kisaOzet(YENI, { durum: "denetim_farkli" });
    expect(await kaliciHata(isKos(ortam(), yayimla(YENI)))).toBe("karar_sayimi_denetim_farkli");
    expect(await kaliciHata(isKos(ortam(), yayimla("2027-03")))).toBe("karar_sayimi_ozet_yok");
    expect(await isaret()).toEqual(once);
  });

  test("kapinin_tanimadigi_ozet_yayimlanmaz", async () => {
    await kisaOzet(S);
    await yayimlaAdimi(ortam().ab, S);
    const once = await isaret();
    // Kapı üç alana da bakar: tutmayan özet yayımlansaydı bölüm düşerdi.
    for (const ek of [{ bicim: BICIM_SURUMU + 1 }, { sayim_surumu: SAYIM_SURUMU - 1 }, { surum: S }, { bicim: undefined }] as Partial<SurumOzeti>[]) {
      await kisaOzet(YENI, ek);
      expect.soft(await kaliciHata(isKos(ortam(), yayimla(YENI))), JSON.stringify(ek)).toBe("karar_sayimi_ozet_taninmiyor");
    }
    await R2.put(surumYolu(YENI, "ozet.json"), "null");
    expect(await kaliciHata(isKos(ortam(), yayimla(YENI)))).toBe("karar_sayimi_ozet_taninmiyor");
    expect(await isaret()).toEqual(once);
    // Yayındaki sürümün özeti sonradan tanınmaz olsa da yayından kaldırılabilir.
    await kisaOzet(S, { sayim_surumu: SAYIM_SURUMU - 1 });
    expect(await kaliciHata(isKos(ortam(), yayimla(S)))).toBe("karar_sayimi_ozet_taninmiyor");
    expect(await isKos<GuncelSurum>(ortam(), yayimla(null))).toMatchObject({ surum: null, onceki: S });
  });

  test("bozuk_isaret_yayindan_kaldirmayi_engellemez", async () => {
    await kisaOzet(S);
    for (const bozuk of ["", '{"surum":"2027-01', "null", "7"]) {
      await R2.put(GUNCEL_ANAHTARI, bozuk);
      expect.soft(await kaliciHata(isKos(ortam(), yayimla(S))), bozuk).toBe("karar_sayimi_nesne_bozuk: guncel.json");
      expect.soft(await kaliciHata(isKos(ortam(), temizle(S, "surum"))), bozuk).toBe("karar_sayimi_nesne_bozuk: guncel.json"); // sürüm yayında olabilir
      expect.soft(await (await R2.get(GUNCEL_ANAHTARI))!.text()).toBe(bozuk);
      expect.soft(await isKos<GuncelSurum>(ortam(), yayimla(null)), bozuk).toEqual({ surum: null, onceki: null, yayin: "2027-01-25T15:00:00.000+03:00" });
    }
    expect(await isKos<GuncelSurum>(ortam(), yayimla(S))).toMatchObject({ surum: S, onceki: null });
    // R2'nin geçici hatası bozuk işaret değildir: önceki sürüm unutulmaz, adım yeniden denenir.
    const o = ortam();
    o.getOncesi = () => {
      throw new Error("r2_gecici");
    };
    await expect(isKos(o, yayimla(null))).rejects.toThrow("r2_gecici");
    expect(await isaret()).toMatchObject({ surum: S });
  });

  test("sayim_bitince_isaret_degismez", async () => {
    await arsivKur(esit(2, 3));
    await isKos(ortam(), say({}, "2026-12"));
    expect(await isaret()).toBeNull();
    await isKos(ortam(), yayimla("2026-12"));
    const once = await isaret();
    await isKos(ortam(), say());
    expect(await isaret()).toEqual(once);
  });

  test("yayimla_onceki_surumu_hatirlar_ve_geri_doner", async () => {
    await kisaOzet(S);
    await kisaOzet(YENI);
    const o = ortam();
    expect(await isKos<GuncelSurum>(o, yayimla(S))).toEqual({ surum: S, onceki: null, yayin: "2027-01-25T15:00:00.000+03:00" });
    expect(o.adim.adimlar).toEqual(["yayimla"]);
    expect(await isKos<GuncelSurum>(ortam("2027-02-20T09:00:00.000Z"), yayimla(YENI))).toEqual({ surum: YENI, onceki: S, yayin: "2027-02-20T12:00:00.000+03:00" });
    // Sonucu kaybolup yeniden koşan adım önceki sürümü unutmaz, yayın anını yenilemez.
    const duran = await isaret();
    expect(await isKos<GuncelSurum>(ortam("2027-02-20T09:01:00.000Z"), yayimla(YENI))).toEqual(duran);
    expect(await isaret()).toEqual(duran);
    // Geri dönüş aynı işin önceki sürümle koşmasıdır.
    expect(await isKos<GuncelSurum>(ortam("2027-02-20T10:00:00.000Z"), yayimla(S))).toMatchObject({ surum: S, onceki: YENI });
    expect(await isaret()).toMatchObject({ surum: S, onceki: YENI });
    expect(await r2Sayaci()).toBe(0); // işaret sayaca girmez
  });

  test("yayindan_kaldirilir", async () => {
    await kisaOzet(S);
    await isKos(ortam(), yayimla(S));
    expect(await isKos<GuncelSurum>(ortam("2027-01-26T09:00:00.000Z"), yayimla(null))).toEqual({ surum: null, onceki: S, yayin: "2027-01-26T12:00:00.000+03:00" });
    expect(await isaret()).toMatchObject({ surum: null });
    expect(await isKos<GuncelSurum>(ortam("2027-01-27T09:00:00.000Z"), yayimla(null))).toMatchObject({ surum: null, onceki: S }); // yinelenince önceki kaybolmaz
    expect(await isKos<GuncelSurum>(ortam("2027-01-27T09:00:00.000Z"), yayimla(S))).toMatchObject({ surum: S, onceki: null });
  });
});

describe("temizlik", () => {
  const nesne = async (anahtar: string, boy: number): Promise<void> => void (await R2.put(anahtar, new Uint8Array(boy)));
  /** Sayaca da giren `adet` parça nesnesi. */
  async function parcalariKoy(surum: string, adet: number): Promise<number> {
    let bayt = 0;
    for (let i = 0; i < adet; i += 50) await Promise.all(Array.from({ length: Math.min(50, adet - i) }, (_, j) => ((bayt += 1 + ((i + j) % 7)), nesne(surumYolu(surum, parcaAdi(1 + i + j, "bin")), 1 + ((i + j) % 7)))));
    await doldur(bayt);
    return bayt;
  }
  const DIGER = 1_000_000;

  test("ara_temizligi_kovalara_dokunmaz", async () => {
    await arsivKur(esit(7, 3));
    await isKos(ortam(), say());
    const once = await r2Hali("sayim/");
    const araYolu = (x: string): boolean => x.startsWith(surumYolu(S, "parca/")) || x === surumYolu(S, "parcalar.json");
    const ara = Object.keys(once).filter(araYolu);
    expect(ara).toHaveLength(5);
    const bayt = (await Promise.all(ara.map(async (x) => (await R2.head(x))!.size))).reduce((a, b) => a + b, 0);
    const o = ortam();
    expect(await isKos(o, temizle(S, "ara"))).toEqual({ silinen: 5, bayt });
    expect(o.adim.adimlar).toEqual(["sil:0"]);
    expect(await r2Hali("sayim/")).toEqual(Object.fromEntries(Object.entries(once).filter(([x]) => !araYolu(x))));
    expect(await r2Sayaci()).toBe(await saklanan());
    // Yayındaki sürümün de ara parçaları hemen silinebilir; ikinci kez silecek şey yoktur.
    await isKos(ortam(), yayimla(S));
    expect(await isKos(ortam(), temizle(S, "ara"))).toEqual({ silinen: 0, bayt: 0 });
  });

  test("ara_temizligi_bitmemis_sayimda_reddedilir", async () => {
    await arsivKur(esit(2, 3));
    await kos(ortam(), say());
    const once = await r2Hali("sayim/");
    expect(await kaliciHata(isKos(ortam(), temizle(S, "ara")))).toBe("karar_sayimi_ozet_yok"); // sürdürmek için gerekirler
    expect(await r2Hali("sayim/")).toEqual(once);
  });

  test("yayindaki_ve_yeni_birakilan_surum_silinmez", async () => {
    for (const x of [S, YENI]) {
      await kisaOzet(x);
      await nesne(surumYolu(x, kovaAdi(0, "bin")), 10);
    }
    const once = await r2Hali("sayim/tam/");
    await isKos(ortam("2027-02-20T09:00:00.000Z"), yayimla(S));
    await isKos(ortam("2027-02-20T12:00:00.000Z"), yayimla(YENI));
    const dene = (saat: string, surum: string): Promise<string> => kaliciHata(isKos(ortam(saat), temizle(surum, "surum")));
    expect(await dene("2027-02-25T12:00:00.000Z", YENI)).toBe("karar_sayimi_surum_yayinda");
    // Kapı eski işareti on dakika bellekte tutar: yeni bırakılan sürüm bir saat durur.
    expect(await dene("2027-02-20T12:59:59.999Z", S)).toBe("karar_sayimi_erken");
    // Yayından kaldırılan da öyle.
    await isKos(ortam("2027-02-20T12:30:00.000Z"), yayimla(null));
    expect(await dene("2027-02-20T13:29:59.999Z", YENI)).toBe("karar_sayimi_erken");
    expect(await r2Hali("sayim/tam/")).toEqual(once);
    expect(await isKos(ortam("2027-02-20T13:30:00.000Z"), temizle(YENI, "surum"))).toMatchObject({ silinen: 2 });
    expect(Object.keys(await r2Hali("sayim/tam/"))).toEqual([surumYolu(S, kovaAdi(0, "bin")), surumYolu(S, "ozet.json")]);
  });

  test("temizlik_surerken_yayimlanan_surum_korunur", async () => {
    await parcalariKoy(S, 700);
    await kisaOzet(S);
    const o = ortam("2027-02-20T09:00:00.000Z");
    o.adim.sonra = async (ad) => void (ad === "sil:0" && (await R2.put(GUNCEL_ANAHTARI, JSON.stringify({ surum: S, onceki: null, yayin: "2027-02-20T12:00:00.000+03:00" }))));
    expect(await kaliciHata(isKos(o, temizle(S, "surum")))).toBe("karar_sayimi_surum_yayinda");
  });

  test("ozet_ilk_silinir_yarim_silinen_surum_yayimlanamaz", async () => {
    await parcalariKoy(S, 10);
    await kisaOzet(S);
    await doldur((await R2.head(surumYolu(S, "ozet.json")))!.size);
    const o = ortam();
    o.silOncesi = (l) => {
      if (!l.includes(surumYolu(S, "ozet.json"))) throw new Error("r2_gecici");
    };
    await expect(isKos(o, temizle(S, "surum"))).rejects.toThrow("r2_gecici");
    expect([o.silinen, (await R2.list({ prefix: surumYolu(S) })).objects.length]).toEqual([[1], 10]);
    expect(await r2Sayaci()).toBe(await saklanan());
    expect(await kaliciHata(isKos(ortam(), yayimla(S)))).toBe("karar_sayimi_ozet_yok");
    expect(await isKos(ortam(), temizle(S, "surum"))).toMatchObject({ silinen: 10 });
  });

  test("silinen_bayt_kadar_iade_edilir_yari_kalan_temizlik_surer", async () => {
    await doldur(DIGER);
    await parcalariKoy(S, 1_203);
    const o = ortam();
    o.adim.sonra = async (ad) => {
      if (ad === "sil:0") throw new Error("durduruldu");
    };
    await expect(isKos(o, temizle(S, "surum"))).rejects.toThrow("durduruldu");
    expect(o.silinen).toEqual([500]);
    expect(await r2Sayaci()).toBe(DIGER + (await saklanan()));
    // Silme düşerse iade yoktur, nesneler durur.
    const dusen = ortam();
    dusen.silOncesi = () => {
      throw new Error("r2_gecici");
    };
    const h = await hata(isKos(dusen, temizle(S, "surum")));
    expect([h.message, h instanceof NonRetryableError]).toEqual(["r2_gecici", false]);
    expect(await r2Sayaci()).toBe(DIGER + (await saklanan()));
    const yeni = ortam();
    const kalan = await saklanan();
    expect(await isKos(yeni, temizle(S, "surum"))).toEqual({ silinen: 703, bayt: kalan }); // iki adımın toplamı
    expect(yeni.silinen).toEqual([500, 203]);
    expect(yeni.adim.adimlar).toEqual(["sil:0", "sil:1"]);
    expect([await saklanan(), await r2Sayaci()]).toEqual([0, DIGER]);
  });

  test("iade_dusurse_sayi_gunluge_yazilir_temizlik_surer", async () => {
    await parcalariKoy(S, 20);
    const once = await r2Sayaci();
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((x: unknown) => void satirlar.push(String(x)));
    const o = ortam();
    (o.ab.env as { ARSIV_SICAK: unknown }).ARSIV_SICAK = {
      prepare: (sql: string) => {
        if (sql.startsWith("UPDATE kota")) throw new Error("d1_yanit_vermedi");
        return SICAK.prepare(sql);
      },
    };
    expect(await isKos(o, temizle(S, "surum"))).toEqual({ silinen: 20, bayt: once });
    expect(satirlar.map((x) => JSON.parse(x) as object)).toEqual([expect.objectContaining({ olay: "karar_sayimi_iade_hatasi", bayt: once })]);
    expect(await r2Sayaci()).toBe(once); // yüksek kalır, belgedeki komutla düşürülür
  });

  test("baska_surumun_ve_korpusun_nesnesine_dokunulmaz", async () => {
    const korunan = [surumYolu(`${S}-kanarya-1`, "ozet.json"), surumYolu(`${S}-kanarya-1`, parcaAdi(1, "bin")), surumYolu(YENI, "plan.json"), "sayim/deneme-kanarya-1/ozet.json", `${PAKET_ONEKI}p00.gz`];
    for (const x of [...korunan, surumYolu(S, "plan.json"), surumYolu(S, "ozet.json"), surumYolu(S, "parcalar.json"), surumYolu(S, parcaAdi(1, "bin")), surumYolu(S, kovaAdi(3, "bin"))]) await nesne(x, 5);
    await isKos(ortam(), temizle(S, "ara"));
    expect((await R2.list({ prefix: surumYolu(S) })).objects.map((x) => x.key)).toEqual([kovaAdi(3, "bin"), "ozet.json", "plan.json"].map((x) => surumYolu(S, x)));
    await isKos(ortam(), temizle(S, "surum"));
    expect((await R2.list({ prefix: surumYolu(S) })).objects).toEqual([]);
    for (const x of korunan) expect.soft((await R2.head(x))?.size, x).toBe(5);
  });

  test("sil_adimi_kaldigi_yeri_soyler", async () => {
    await parcalariKoy(S, 501);
    const ab = ortam().ab;
    expect(await silAdimi(ab, S, "surum")).toMatchObject({ silinen: 500, bitti: false });
    expect(await silAdimi(ab, S, "surum")).toMatchObject({ silinen: 1, bitti: true });
    expect(await silAdimi(ab, S, "surum")).toEqual({ silinen: 0, bayt: 0, bitti: true });
  });
});

describe("işin bütünü", () => {
  test("bastan_sona_say_yayimla_ekle_yayimla_temizle", async () => {
    await arsivKur([...esit(5, 6), { adet: 6, bozuk: [5], kunye: KARISIK }]);
    const sayacTutar = async (ad: string): Promise<void> => expect.soft(await r2Sayaci(), ad).toBe(await sayactaki());
    const o = ortam();
    const ilk = await isKos(o, say());
    const kovaAdlari = Array.from({ length: 64 }, (_, i) => `kova:${String(i).padStart(2, "0")}`);
    const denetimler = ["denetim:bilinmeyen", "denetim:danistay", "denetim:emsal", "denetim:yargitay"];
    expect(o.adim.adimlar.filter((x) => !x.startsWith("denetim:"))).toEqual(["basla", "say:0", "say:1", "dizin", ...kovaAdlari, "ozet"]);
    expect(o.adim.adimlar.slice(-5, -1).sort()).toEqual(denetimler);
    expect(ilk).toMatchObject({ durum: "tamam", kunye_satiri: 36, islenen: 35, denetim: { bakilan: 35, ayni: 35 } });
    expect(o.yabanci).toEqual([]);
    await sayacTutar("ilk sayım");
    await isKos(ortam(), yayimla(S));
    await sayacTutar("ilk yayın");

    await kunyeleriYaz((await Promise.all([6, 7].map((n) => paketYaz(paketAdi(n), { adet: 7, kunye: KARISIK })))).flat());
    const ek = ortam();
    expect(await isKos(ek, say({ taban: S }, YENI))).toMatchObject({ durum: "tamam", taban: S, bas: 37, son: 50, kismi: false, kunye_satiri: 50, islenen: 49 });
    expect(inenPaketler(ek).filter((x) => x < paketAdi(6)).length).toBeLessThanOrEqual(35); // tabanın paketleri yalnız denetimde, karar karar okunur
    await sayacTutar("ek");
    // Ekleyerek sayılan, tek seferde sayılanla aynı kovaları verir.
    await isKos(ortam(), say({}, "2027-03"));
    const kovalari = async (surum: string): Promise<string[]> => Object.entries(await r2Hali(surumYolu(surum, "kova/"))).filter(([ad]) => ad.endsWith(".bin")).map(([, ozet]) => ozet);
    expect(await kovalari(YENI)).toEqual(await kovalari("2027-03"));
    await isKos(ortam("2027-01-25T14:00:00.000Z"), temizle("2027-03", "surum"));
    await sayacTutar("kanarya silindi");

    const yayin = "2027-01-26T12:00:00.000Z";
    expect(await isKos(ortam(yayin), yayimla(YENI))).toMatchObject({ surum: YENI, onceki: S });
    expect(await kaliciHata(isKos(ortam(yayin), temizle(S, "surum")))).toBe("karar_sayimi_erken");
    await isKos(ortam("2027-01-27T12:00:00.000Z"), temizle(S, "surum"));
    await isKos(ortam("2027-01-27T12:00:00.000Z"), temizle(YENI, "ara"));
    await sayacTutar("temizlik");
    expect((await R2.list({ prefix: "sayim/" })).objects.map((x) => x.key).filter((x) => !x.includes("/kova/"))).toEqual([GUNCEL_ANAHTARI, ...["genel.json.gz", "ornekler.json", "ozet.json", "plan.json"].map((x) => surumYolu(YENI, x))]);
    // Silinen sürüme dönülemez; tabanı silinen sürüm taban olmayı sürdürür.
    expect(await kaliciHata(isKos(ortam(), yayimla(S)))).toBe("karar_sayimi_ozet_yok");
    await kunyeleriYaz(await paketYaz(paketAdi(8), { adet: 4 }));
    expect(await isKos(ortam(), say({ taban: YENI }, "2027-04"))).toMatchObject({ durum: "tamam", kunye_satiri: 54, islenen: 53 });
    await sayacTutar("üçüncü sürüm");
  }, 120_000);

  test("bitmis_surum_ara_temizliginden_sonra_da_yeniden_sayilmaz", async () => {
    await arsivKur(esit(6, 3));
    await isKos(ortam(), say());
    await isKos(ortam(), temizle(S, "ara"));
    const once = await r2Hali("sayim/");
    const o = ortam();
    expect(await kaliciHata(isKos(o, say()))).toBe("karar_sayimi_surum_var");
    expect([o.adim.adimlar, inenPaketler(o)]).toEqual([["basla"], []]);
    expect(await r2Hali("sayim/")).toEqual(once);
  });

  test("birlestirmede_duran_is_parcalari_yeniden_saymaz", async () => {
    await arsivKur(esit(7, 4));
    const kesintisiz = await isKos(ortam(), say());
    const beklenen = await r2Hali("sayim/");
    await isKos(ortam(), temizle(S, "surum"));
    const o = ortam();
    o.adim.sonra = async (ad) => {
      if (ad === "kova:40") throw new Error("durduruldu");
    };
    await expect(isKos(o, say())).rejects.toThrow("durduruldu");
    const yeni = ortam();
    expect(await isKos(yeni, say())).toEqual(kesintisiz);
    const denetimden = kesintisiz.denetim.bakilan;
    expect(inenPaketler(yeni)).toHaveLength(denetimden); // yalnız denetimin tek tek okuduğu kararlar
    expect(await r2Hali("sayim/")).toEqual(beklenen);
    expect(await r2Sayaci()).toBe(await saklanan());
  });

  test.each([["dizin", 0], ["kova:20", 21], ["denetim:yargitay", 64]] as const)("%s_den_sonra_duran_is_baska_gzip_boyuyla_da_surer", async (durdugu, bitenKova) => {
    await arsivKur(esit(7, 4));
    const { bayt: _bayt, ...kesintisiz } = await isKos(ortam(), say());
    await isKos(ortam(), temizle(S, "surum"));
    const o = ortam();
    o.adim.sonra = async (ad) => {
      if (ad === durdugu) throw new Error("durduruldu");
    };
    await expect(isKos(o, say())).rejects.toThrow("durduruldu");
    const once = await r2Hali("sayim/");
    expect(Object.keys(once).filter((x) => x.includes("/kova/"))).toHaveLength(2 * bitenKova);

    baskaGzip();
    const yeni = ortam();
    const { bayt, ...ozet } = await isKos(yeni, say());
    expect(ozet).toEqual(kesintisiz);
    expect(await r2Hali("sayim/")).toMatchObject(once); // duran nesnelere dokunulmadı
    expect(inenPaketler(yeni)).toHaveLength(ozet.denetim.bakilan); // yalnız denetimin tek tek okuduğu kararlar
    const kovaBoyu = (await R2.list({ prefix: surumYolu(S, "kova/") })).objects.reduce((t, x) => t + x.size, 0);
    expect(bayt.kova + bayt.dizin).toBe(kovaBoyu);
    expect(await r2Sayaci()).toBe(await saklanan());
    // Biten kova yeniden birleştirilmez: iki parçanın bölümü yalnız kalan kovalar için iner.
    expect(yeni.inen.filter((x) => /\/parca\/.*\.bin$/.test(x))).toHaveLength(2 * (KOVA_SAYISI - bitenKova));
  });

  /** Kovayı, içeriği başka yazan eski kodun bırakacağı gibi yeniden yazar: `.bin`i ve dizini birbirini tutar, dizinde `kova_surumu` yoktur. */
  async function eskiKovaYaz(madde: string, degistir: { dagilim?: (satirlar: string[]) => string[]; liste?: (satirlar: string[]) => string[] }): Promise<void> {
    const { dizin, bin } = await kovaOku(S, madde);
    const y = new PaketYazici();
    const tasi = async (ofset: number, uzunluk: number, f: (satirlar: string[]) => string[] = (x) => x): Promise<[number, number]> => {
      const satirlar = f((await uyeCoz(bin.subarray(ofset, ofset + uzunluk))).trimEnd().split("\n"));
      const yer = await y.ekle(satirlar.map((x) => `${x}\n`).join(""));
      return [yer.ofset, yer.uzunluk];
    };
    const maddeler: KovaDizini["maddeler"] = {};
    for (const [ad, { d, l }] of Object.entries(dizin.maddeler)) {
      const yeni: KovaDizini["maddeler"][string] = { d: await tasi(...d, degistir.dagilim), l: [] };
      for (const [ilk, son, satir, ofset, uzunluk] of l) yeni.l.push([ilk, son, satir, ...(await tasi(ofset, uzunluk, degistir.liste))]);
      maddeler[ad] = yeni;
    }
    const d = new PaketYazici();
    await d.ekle(JSON.stringify({ bicim: dizin.bicim, surum: dizin.surum, kova: dizin.kova, maddeler } satisfies KovaDizini));
    await R2.put(surumYolu(S, kovaAdi(kovaNo(madde), "bin")), y.bitir());
    await R2.put(surumYolu(S, kovaAdi(kovaNo(madde), "json.gz")), d.bitir());
  }

  test("eski_kodun_kovalarina_eklenmez_bastan_sayilir", async () => {
    // Yılı kaymış dağılımın toplamı tutar, denetim de listeye bakar: ek yanlış dağılımı `tamam` diye taşırdı.
    await arsivKur(esit(3, 10));
    const ozet = await isKos(ortam(), say());
    await eskiKovaYaz(TBK352, { dagilim: (l) => l.map((x) => x.replace(/,(20\d\d),/, (_, yil: string) => `,${Number(yil) - 1},`)) });
    const { kova_surumu: _surumu, ...eskiOzet } = ozet;
    await R2.put(surumYolu(S, "ozet.json"), JSON.stringify(eskiOzet));
    await kunyeleriYaz(await paketYaz(paketAdi(3), { adet: 5 }));

    const o = ortam();
    expect(await kaliciHata(isKos(o, say({ taban: S }, YENI)))).toBe("karar_sayimi_taban_tutmuyor");
    expect([o.adim.adimlar, inenPaketler(o), await saklanan(surumYolu(YENI))]).toEqual([["basla"], [], 0]); // hiç parça sayılmadı
    // Özeti yeni sayıyı söylese de eski dizin alınmaz.
    await R2.put(surumYolu(S, "ozet.json"), JSON.stringify(ozet));
    const elle = ortam();
    expect(await kaliciHata(isKos(elle, say({ taban: S }, "2027-03")))).toBe("karar_sayimi_taban_tutmuyor");
    expect(elle.adim.adimlar.at(-1)).toBe(`kova:${kovaNo(TBK352)}`);
    // Durduğu adla baştan sayılır; dağılım kararlarınkidir.
    expect(await isKos(ortam(), say({}, YENI))).toMatchObject({ durum: "tamam", islenen: 35, taban: null });
    const { dizin, bin } = await kovaOku(YENI, TBK352);
    const [ofset, uzunluk] = dizin.maddeler[TBK352]!.d;
    const yillar = (await uyeCoz(bin.subarray(ofset, ofset + uzunluk))).trimEnd().split("\n").map((x) => (JSON.parse(x) as unknown[])[4]);
    const beklenen = (await listesi(TBK352, YENI)).flat().map((x) => Number((JSON.parse(x) as [string])[0].slice(0, 4)));
    expect(new Set(yillar)).toEqual(new Set(beklenen));
  });

  test.each([
    ["dağılımda yıllar bir kaymış", { dagilim: (l: string[]) => l.map((x) => x.replace(/,(20\d\d),/, (_, yil: string) => `,${Number(yil) - 1},`)) }],
    ["liste eskiden yeniye", { liste: (l: string[]) => [...l].reverse() }],
  ])("eski_kodun_kovasi_sessizce_alinmaz: %s", async (_ad, degistir) => {
    // Denetim yalnız liste satırlarını arar; kapının verdiği sayı dağılımdan gelir. İkisi de yanlış kovayı görmez.
    await arsivKur(esit(3, 10));
    const { bayt: _bayt, ...kesintisiz } = await isKos(ortam(), say());
    await isKos(ortam(), temizle(S, "surum"));
    const o = ortam();
    o.adim.sonra = async (ad) => {
      if (ad === "kova:63") throw new Error("durduruldu");
    };
    await expect(isKos(o, say())).rejects.toThrow("durduruldu");
    const once = (await kovaOku(S, TBK352)).bin;
    await eskiKovaYaz(TBK352, degistir);
    expect((await kovaOku(S, TBK352)).bin).not.toEqual(once);

    const yeni = ortam();
    expect(await kaliciHata(isKos(yeni, say()))).toBe("karar_sayimi_kova_eski");
    expect(yeni.adim.adimlar.at(-1)).toBe(`kova:${kovaNo(TBK352)}`);
    expect(await R2.head(surumYolu(S, "ozet.json"))).toBeNull();
    // Belgedeki yol: `kova/` silinir, parçalar yeniden sayılmadan iş biter.
    await r2Bosalt(surumYolu(S, "kova/"));
    const son = ortam();
    const { bayt: _sonBayt, ...ozet } = await isKos(son, say());
    expect(ozet).toEqual(kesintisiz);
    expect(inenPaketler(son)).toHaveLength(ozet.denetim.bakilan);
    expect((await kovaOku(S, TBK352)).bin).toEqual(once);
  });

  test("yeniden_kosan_adim_ayni_sonucu_verir", async () => {
    await arsivKur(esit(2, 5));
    const o = ortam();
    o.iki = true;
    expect(await isKos(o, say())).toMatchObject({ durum: "tamam", islenen: 10 });
    expect(await r2Sayaci()).toBe(await saklanan());
    const y = ortam();
    y.iki = true;
    expect(await isKos(y, yayimla(S))).toMatchObject({ surum: S, onceki: null });
  });

  test("kural_surumu_birlestirme_sirasinda_degisirse_durur", async () => {
    await arsivKur(esit(1, 5));
    const o = ortam();
    o.adim.sonra = async (ad) => void (ad === "kova:05" && (await R2.put(surumYolu(S, "plan.json"), JSON.stringify({ ...(await plani()), sayim_surumu: 0 }))));
    expect(await kaliciHata(isKos(o, say()))).toBe("karar_sayimi_surum_kullanilmis");
    expect(o.adim.adimlar.at(-1)).toBe("kova:06");
  });

  test("gunlukte_ve_adim_sonucunda_metin_ve_madde_yok", async () => {
    await arsivKur([{ adet: 6, bozuk: [1], kunye: KARISIK }, ...esit(2, 5)]);
    const satirlar: string[] = [];
    for (const kanal of ["log", "warn", "error"] as const) vi.spyOn(console, kanal).mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    const o = ortam();
    await isKos(o, say());
    await isKos(o, yayimla(S));
    await isKos(ortam(), yayimla(null));
    await isKos(ortam("2027-01-29T09:00:00.000Z"), temizle(S, "surum"));
    for (const s of satirlar) {
      const { zaman: _zaman, olay: _olay, surum, ...kalan } = JSON.parse(s) as Record<string, unknown>;
      expect.soft(surum).toBe(S);
      expect.soft(Object.values(kalan).filter((x) => typeof x !== "number")).toEqual([]);
    }
    for (const [ad, sonuc] of o.sonuclar) {
      const { son_kimlik: _son, ...kalan } = sonuc as Record<string, unknown>; // özetin alanıdır; fark yoksa sonuçlardaki tek kimliktir
      expect.soft(JSON.stringify(kalan), ad).not.toMatch(/yargitay:|6098|hukuk-dairesi|MAHKEMESİ/);
      expect.soft(JSON.stringify(sonuc).length, ad).toBeLessThan(4_096);
    }
    for (const ad of ["kova:00", "kova:63", "denetim:yargitay"]) expect(o.ayarlar.get(ad)).toEqual({ retries: { limit: 5, delay: "10 seconds", backoff: "constant" }, timeout: "15 minutes" });
  });
});
