// Tam sayımın sayım adımları (tam sayım planı, Görev 2): src/arsiv/ice-aktarma/karar-sayimi.ts, `dizin`e kadar. Yerel D1 ve yerel R2 üzerinde, sahte Workflow adımıyla; ağ yoktur. Metinler ve künyeler sentetiktir.
// İşin bütünü sayim-bitis.workers.test.ts'tedir.

import { NonRetryableError } from "cloudflare:workflows";
import { describe, expect, test, vi } from "vitest";

import { baslaAdimi, dizinAdimi, sayAdimi, yaz, yukuCoz, type DizinSonucu, type SayAdimiSonucu } from "../../src/arsiv/ice-aktarma/karar-sayimi";
import { sonDurum } from "../../src/arsiv/ice-aktarma/korpus";
import { KOVA_SURUMU } from "../../src/arsiv/ice-aktarma/sayim-kova";
import { kotaAyir } from "../../src/arsiv/kota";
import { PaketYazici } from "../../src/arsiv/paket";
import { kovalaraBol, parcaAdi, SAYIM_SURUMU, surumYolu, type DenetimOrnegi, type SurumOzeti } from "../../src/arsiv/sayim/surum";
import { sayimYaz, turToplamlari } from "../../src/arsiv/sayim/toplama";
import { D1_OKUMA_TAVANI_AYLIK, R2_BAYT_TAVANI } from "../../src/arsiv/tipler";
import { sha256Hex } from "../../src/ozet";
import {
  arsivKur, baskaGzip, bayti, bolumleri, doldur, esit, genelMetni, hata, inenPaketler, isKos, json, kaliciHata, KARISIK, kos, kunyeleriYaz, ortam, ozetYaz, PAKET_ONEKI, paketAdi, paketYaz, parcasi, plani, R2, r2Bosalt, r2Hali, r2Sayaci,
  S, saklanan, say, sayimKancalari, SICAK, SIMDI, SOGUK, tekSayim, topla, yuklemeDurumu, type Uye,
} from "./sayim-arsivi";

sayimKancalari();

// --- testler --------------------------------------------------------------------------------------------------------------

describe("başlama koşulu", () => {
  /** Hiçbir şey okunmadan ve yazılmadan, kalıcı olarak durur. */
  async function baslamaz(neden: string): Promise<void> {
    const [once, sayac] = [await r2Hali("sayim/"), await r2Sayaci()];
    const o = ortam();
    expect.soft(await kaliciHata(kos(o, say()))).toBe(`karar_sayimi_yukleme_suruyor: ${neden}`);
    expect.soft(o.adim.adimlar).toEqual(["basla"]);
    expect.soft(o.inen).toEqual([]);
    expect.soft(o.d1.yazilan).toBe(0);
    expect.soft(o.sorgular.filter((x) => x.includes("kunye"))).toEqual([]);
    expect.soft([await r2Hali("sayim/"), await r2Sayaci()]).toEqual([once, sayac]);
  }

  test("yukleme_surerken_baslamaz", async () => {
    await arsivKur(esit(2, 3));
    const durumlar: [object | string | null, string][] = [
      [{ durum: "calisiyor", dosya: "data/yargitay/x", grup: 3 }, "calisiyor"],
      [{ durum: "beklemede:kota", devam: "2027-02-18T00:00:00.000Z" }, "beklemede:kota"],
      [{ durum: "durdu:sicak_tavan" }, "durdu"], // yarıda kalmıştır, bitmemiştir
      [{ durum: "durdu:hata" }, "durdu"],
      // Kayıt yok, bozuk ya da tanınmayan değerde: yüklemenin bittiği bilinmiyor.
      [null, "kayit_yok"],
      ["", "kayit_bozuk"],
      ['{"durum":"tamam"', "kayit_bozuk"],
      ["null", "kayit_bozuk"],
      ['"tamam"', "kayit_bozuk"],
      ["[]", "kayit_bozuk"],
      [{}, "kayit_bozuk"],
      [{ durum: null }, "kayit_bozuk"],
      [{ durum: ["tamam"] }, "kayit_bozuk"],
      [{ durum: true }, "kayit_bozuk"],
      [{ sonuc: "tamam" }, "kayit_bozuk"],
      [{ durum: "" }, "taninmayan"],
      [{ durum: "TAMAM" }, "taninmayan"],
      [{ durum: "tamam " }, "taninmayan"],
      [{ durum: "tamam:kismi" }, "taninmayan"],
      [{ durum: "tamamlanamadi" }, "taninmayan"],
      [{ durum: "toString" }, "taninmayan"],
    ];
    for (const [deger, neden] of durumlar) {
      await yuklemeDurumu(deger);
      await baslamaz(neden);
    }
    // Yarıda duran sayım da bu sırada sürdürülmez.
    await yuklemeDurumu({ durum: "tamam" });
    await kos(ortam(), say());
    await yuklemeDurumu({ durum: "beklemede:kota" });
    await baslamaz("beklemede:kota");
  });

  test("yarim_dosya_varken_durum_tamam_olsa_da_baslamaz", async () => {
    // Durum satırı bütün yükleme örneklerinin ortağıdır: biri beklerken küçük bir başkası biterse `tamam` yazar.
    await arsivKur(esit(2, 3));
    const dosya = (yol: string, tamam: number) => SOGUK.prepare("INSERT INTO ice_aktarma (dosya, hf_depo, hf_commit, satir_grubu, tamam, guncelleme) VALUES (?1, '', '', 1, ?2, '')").bind(yol, tamam).run();
    await dosya("a", 1);
    await dosya("b", 0);
    await baslamaz("dosya_yarim");
    await SOGUK.prepare("UPDATE ice_aktarma SET tamam = 1").run();
    expect(await kos(ortam(), say())).toMatchObject({ kunye_satiri: 6 });
  });

  test("durum_okunamazsa_baslamaz", async () => {
    await arsivKur(esit(1, 3));
    const o = ortam();
    (o.ab.env as { ARSIV_SICAK: unknown }).ARSIV_SICAK = {
      prepare: () => {
        throw new Error("d1_yanit_vermedi");
      },
    };
    const h = await hata(kos(o, say()));
    expect([h.message, h instanceof NonRetryableError]).toEqual(["d1_yanit_vermedi", false]); // geçicidir: adım yeniden denenir
    expect(o.adim.adimlar).toEqual(["basla"]);
    expect(await r2Hali("sayim/")).toEqual({});
  });

  test("tamam_ve_tamam_uyarili_ise_baslar", async () => {
    await arsivKur(esit(1, 3));
    // Yüklemenin kendi son durumları.
    const durumlar = [sonDurum({ sicak: 10, sicak_atlandi: 0, sicak_hata: 0 }), sonDurum({ sicak: 10, sicak_atlandi: 0, sicak_hata: 5 })];
    expect(durumlar).toEqual(["tamam", "tamam_uyarili"]);
    for (const [i, durum] of durumlar.entries()) {
      await yuklemeDurumu({ durum, dosya: 17 });
      expect(await kos(ortam(), say({}, `2027-0${i + 1}`))).toMatchObject({ kunye_satiri: 3, islenen: 3 });
    }
  });

  test("bozuk_yuk_reddedilir", async () => {
    const bozuklar: [unknown, string][] = [
      [undefined, "yuk"],
      ["say", "yuk"],
      [[], "yuk"],
      [{ kimlik: "d1", araliklar: [{ rowid_bas: 1, karar: 5 }] }, "is"], // denemenin yükü
      [{ is: "sil", surum: S }, "is"],
      [{ is: "toString", surum: S }, "is"],
      [{ is: "say" }, "surum"],
      [say({}, "2027-1"), "surum"],
      [say({}, "../korpus"), "surum"],
      [say({}, `${S}\n`), "surum"],
      [{ is: "say", surum: null }, "surum"],
      [say({ taban: "deneme" }), "taban"],
      [say({ taban: null }), "taban"],
      [say({ taban: S }), "taban"],
      [say({ taban: "2026-12", bas: 5 }), "taban"],
      [say({ bas: 0 }), "aralik"],
      [say({ bas: 1.5 }), "aralik"],
      [say({ son: "9" }), "aralik"],
      [say({ son: null }), "aralik"],
      [say({ bas: 9, son: 8 }), "aralik"],
      [say({ sonn: 9 }), "alan"], // yazım hatası bütün arşivi saydırmasın
      [say({ kapsam: "ara" }), "alan"],
      [{ is: "yayimla" }, "surum"],
      [{ is: "yayimla", surum: "x" }, "surum"],
      [{ is: "yayimla", surum: S, son: 4 }, "alan"],
      [{ is: "temizle", surum: S }, "kapsam"],
      [{ is: "temizle", surum: S, kapsam: "hepsi" }, "kapsam"],
      [{ is: "temizle", surum: null, kapsam: "ara" }, "surum"],
    ];
    for (const [y, alan] of bozuklar) {
      const o = ortam();
      expect.soft(await kaliciHata(isKos(o, y)), JSON.stringify(y)).toBe(`karar_sayimi_yuk_gecersiz: ${alan}`);
      expect.soft(o.adim.adimlar).toEqual([]);
    }
    for (const y of [say(), say({ taban: "2026-12" }), say({ taban: "2026-12", son: 9 }), say({ bas: 3, son: 3 }), { is: "yayimla", surum: S }, { is: "yayimla", surum: null }, { is: "temizle", surum: S, kapsam: "ara" }, { is: "temizle", surum: S, kapsam: "surum" }]) expect.soft(yukuCoz(y)).toEqual(y);
  });

  test("ayni_surum_baska_yukle_reddedilir", async () => {
    await arsivKur(esit(4, 3));
    await kos(ortam(), say());
    await kos(ortam(), say({ bas: 4, son: 9 }, "2027-01-kanarya-1"));
    await ozetYaz(await kos(ortam(), say({}, "2026-12")), "2026-12");
    const [once, sayac] = [await r2Hali("sayim/"), await r2Sayaci()];
    for (const y of [say({ bas: 1 }), say({ son: 12 }), say({ son: 9 }), say({ bas: 4 }), ...[{ bas: 4 }, {}, { bas: 4, son: 12 }, { bas: 1, son: 9 }].map((ek) => say(ek, "2027-01-kanarya-1"))])
      expect.soft(await kaliciHata(kos(ortam(), y)), JSON.stringify(y)).toBe("karar_sayimi_surum_kullanilmis");
    // Kodun sürümü artmışsa aynı yük de sürmez; süren iş de yeni kodla devam etmez.
    for (const alan of ["sayim_surumu", "bicim"] as const) {
      const p = await plani();
      await R2.put(surumYolu(S, "plan.json"), JSON.stringify({ ...p, [alan]: 0 }));
      const b = ortam();
      expect.soft(await kaliciHata(kos(b, say())), alan).toBe("karar_sayimi_surum_kullanilmis");
      expect.soft(b.adim.adimlar, alan).toEqual(["basla"]);
      await R2.put(surumYolu(S, "plan.json"), JSON.stringify(p));
      const o = ortam();
      o.adim.sonra = async (ad) => void (ad === "basla" && (await R2.put(surumYolu(S, "plan.json"), JSON.stringify({ ...p, [alan]: 0 }))));
      expect.soft(await kaliciHata(kos(o, say())), alan).toBe("karar_sayimi_surum_kullanilmis");
      expect.soft(o.adim.adimlar).toEqual(["basla", "say:0"]);
      await R2.put(surumYolu(S, "plan.json"), JSON.stringify(p));
    }
    expect(await r2Hali("sayim/")).toEqual(once);
    expect(await r2Sayaci()).toBe(sayac);
  });

  test("bitmis_surum_yeniden_sayilmaz", async () => {
    await arsivKur(esit(2, 3));
    await ozetYaz(await kos(ortam(), say()));
    const [once, sayac] = [await r2Hali("sayim/"), await r2Sayaci()];
    for (const y of [say(), say({ bas: 1 }), say({ son: 3 })]) {
      const o = ortam();
      expect.soft(await kaliciHata(kos(o, y)), JSON.stringify(y)).toBe("karar_sayimi_surum_var");
      expect.soft([o.adim.adimlar, inenPaketler(o)]).toEqual([["basla"], []]);
    }
    expect([await r2Hali("sayim/"), await r2Sayaci()]).toEqual([once, sayac]);
  });

  test("basla_biten_dosya_sayisini_soyler", async () => {
    // Hiç açılmamış dosyanın kaydı yoktur, `dosya_yarim` onu görmez: sayıyı işletmen beklediğiyle karşılaştırır.
    await arsivKur(esit(1, 3));
    const o = ortam();
    await kos(o, say());
    expect(o.sonuclar.get("basla")).toEqual({ bas: 1, son: 3, biten_dosya: 0 });
    for (const yol of ["a", "b"]) await SOGUK.prepare("INSERT INTO ice_aktarma (dosya, hf_depo, hf_commit, satir_grubu, tamam, guncelleme) VALUES (?1, '', '', 1, 1, '')").bind(yol).run();
    const iki = ortam();
    await kos(iki, say({}, "2027-02"));
    expect(iki.sonuclar.get("basla")).toEqual({ bas: 1, son: 3, biten_dosya: 2 });
  });

  test("ayni_yukle_plan_ayni_kalir", async () => {
    await arsivKur(esit(2, 3));
    const ilk = await baslaAdimi(ortam().ab, { is: "say", surum: S });
    expect(ilk).toEqual({ surum: S, bicim: 1, sayim_surumu: SAYIM_SURUMU, taban: null, bas: 1, son: 6, son_kimlik: "yargitay:6", kismi: false, baslangic: "2027-01-25T15:00:00.000+03:00" });
    // Arada yeni karar yüklense de, başka gün sürdürülse de sayılacak satırlar ve başlangıç günü değişmez.
    await kunyeleriYaz(await paketYaz(paketAdi(2), { adet: 3 }));
    expect(await baslaAdimi(ortam("2027-01-27T09:00:00.000Z").ab, { is: "say", surum: S })).toEqual(ilk);
    // İki örnek aynı anda başlarsa ikisi de R2'de duran planı alır.
    const o = ortam("2027-01-27T09:00:00.000Z");
    const oteki = { ...ilk, surum: "2027-02", son: 9, son_kimlik: "yargitay:9" };
    o.putOncesi = async (anahtar) => void (await R2.put(anahtar, JSON.stringify(oteki)));
    expect(await baslaAdimi(o.ab, { is: "say", surum: "2027-02" })).toEqual(oteki);
  });

  test("kismi_aralik_isaretlenir_satiri_olmayan_aralik_baslamaz", async () => {
    await arsivKur(esit(3, 3));
    for (const [i, [ek, bas, son]] of ([[{ bas: 4 }, 4, 9], [{ son: 6 }, 1, 6], [{ bas: 2, son: 5 }, 2, 5]] as const).entries())
      expect.soft(await baslaAdimi(ortam().ab, { is: "say", surum: `${S}-kanarya-${i}`, ...ek })).toMatchObject({ bas, son, son_kimlik: `yargitay:${son}`, kismi: true });
    for (const ek of [{ son: 10 }, { bas: 10 }]) expect.soft(await kaliciHata(kos(ortam(), say(ek))), JSON.stringify(ek)).toBe("karar_sayimi_satir_yok");
    await SOGUK.prepare("DELETE FROM kunye").run();
    expect(await kaliciHata(kos(ortam(), say()))).toBe("karar_sayimi_satir_yok");
    expect(await saklanan(surumYolu(S))).toBe(0);
  });
});

describe("sayım", () => {
  test("parcalarin_toplami_tek_seferdekidir", async () => {
    // 23 paket, adım başına 5: 5 parça.
    const p = await arsivKur([...esit(21, 3), { adet: 6, bozuk: [5], kunye: KARISIK }, { adet: 6, kunye: KARISIK }]);
    const saglam = p.flat().filter((x) => x !== p[21]![5]);
    const o = ortam();
    const z = await kos(o, say());
    expect(o.adim.adimlar).toEqual(["basla", "say:0", "say:1", "say:2", "say:3", "say:4", "dizin"]);

    const s = tekSayim(saglam);
    const tek = kovalaraBol(s);
    const baslar = [1, 16, 31, 46, 61];
    const bolumler = await Promise.all(baslar.map((bas) => bolumleri(bas)));
    for (let k = 0; k < 64; k++) expect.soft(topla(bolumler.map((b) => b[k]!)), `kova ${k}`).toEqual(topla([tek[k]!]));
    expect(await genelMetni()).toBe(sayimYaz(s).genel);

    const paketBayti = await saklanan(PAKET_ONEKI);
    const { kararlar, ilk_derece } = turToplamlari(s);
    expect(z).toEqual({
      kunye_satiri: 75,
      islenen: 74,
      acilamayan: 1,
      nedenler: { paket_yok: 0, uye_bozuk: 1, ozet_uyusmuyor: 0, kayit_cikarilamadi: 0 },
      kunyesiz_uye: 0,
      paket: 23,
      kaynaklar: {
        yargitay: { adet: 69, en_eski: "2010-01-01", en_yeni: "2024-03-15" },
        danistay: { adet: 2, en_eski: "2020-03-15", en_yeni: "2021-03-15" },
        emsal: { adet: 2, en_eski: "2021-03-15", en_yeni: "2022-03-15" },
        bilinmeyen: { adet: 2, en_eski: null, en_yeni: null },
      },
      sayaclar: s.sayaclar,
      liste_cifti: [...s.liste.values()].reduce((t, l) => t + l.length, 0),
      tur_toplamlari: kararlar,
      ilk_derece_tur_toplamlari: ilk_derece,
      okunan_bayt: paketBayti,
      parca_bayt: await saklanan(surumYolu(S, "parca/")),
    } satisfies DizinSonucu);
    for (const ad of ["ilk_derece", "taninmayan_kaynak", "maddesiz", "eski_kanun_atildi"] as const) expect(s.sayaclar[ad], ad).toBeGreaterThan(0); // örnek boş değil
    // Kovayı birleştirecek adımın okuduğu sınırlar.
    expect(await json("parcalar.json")).toEqual(await Promise.all(baslar.map(async (bas) => ({ bas, bolum: (await parcasi(bas)).bolum }))));
  });

  test("adim_bes_pakette_durur_kaldigi_satiri_soyler", async () => {
    await arsivKur([{ adet: 2 }, { adet: 4 }, { adet: 1 }, { adet: 3 }, { adet: 2 }, { adet: 5 }, { adet: 2 }]);
    const o = ortam();
    const plan = await baslaAdimi(o.ab, { is: "say", surum: S });
    const ilk = await sayAdimi(o.ab, plan, 1);
    expect(ilk).toEqual({ bas: 1, son: 12, kunye_satiri: 12, islenen: 12, bayt: await saklanan(surumYolu(S, "parca/")) } satisfies SayAdimiSonucu);
    expect(inenPaketler(o)).toEqual([0, 1, 2, 3, 4].map(paketAdi));
    expect(await sayAdimi(o.ab, plan, 13)).toMatchObject({ bas: 13, son: 19, kunye_satiri: 7 });
    // Hazır parça yeniden sayılmaz, özeti aynıdır.
    o.inen.length = 0;
    expect(await sayAdimi(o.ab, plan, 1)).toEqual(ilk);
    expect(inenPaketler(o)).toEqual([]);
  });

  test("paket_bir_kez_indirilir", async () => {
    await arsivKur(esit(7, 4));
    const o = ortam();
    expect((await kos(o, say())).paket).toBe(7);
    expect(inenPaketler(o)).toEqual([0, 1, 2, 3, 4, 5, 6].map(paketAdi));
  });

  test("iki_ayri_yerdeki_paketin_kararlari_bir_kez_sayilir", async () => {
    // İlk paketin künyeleri aynı adımda iki yerdedir (0a 1 0b): bir kez iner. Yedincininki iki adıma düşer: iki kez iner, kararları yine bir kez sayılır.
    const p = await Promise.all([6, 3, 2, 2, 2, 6, 2, 2, 2, 2].map(async (adet, i) => [i, adet] as const));
    const u: Uye[][] = [];
    for (const [i, adet] of p) u.push(await paketYaz(paketAdi(i), { adet }));
    await kunyeleriYaz([...u[0]!.slice(0, 3), ...u[1]!, ...u[0]!.slice(3), ...u[2]!, ...u[3]!, ...u[4]!, ...u[5]!.slice(0, 3), ...u[6]!, ...u[7]!, ...u[8]!, ...u[9]!, ...u[5]!.slice(3)]);
    const o = ortam();
    const z = await kos(o, say());
    expect(z).toMatchObject({ kunye_satiri: 29, islenen: 29, acilamayan: 0 });
    const inen = inenPaketler(o);
    expect([inen.filter((x) => x === paketAdi(0)).length, inen.filter((x) => x === paketAdi(5)).length]).toEqual([1, 1]);
    expect(await genelMetni()).toBe(sayimYaz(tekSayim(u.flat())).genel);
    // Adım sınırına denk gelen dağılmış paket.
    await SOGUK.prepare("DELETE FROM kunye").run();
    await kunyeleriYaz([...u[0]!.slice(0, 3), ...u[1]!, ...u[2]!, ...u[3]!, ...u[4]!, ...u[5]!, ...u[0]!.slice(3), ...u[6]!]);
    const d = ortam();
    expect(await kos(d, say({}, "2027-02"))).toMatchObject({ kunye_satiri: 23, islenen: 23 });
    expect(inenPaketler(d).filter((x) => x === paketAdi(0))).toHaveLength(2);
    expect(await genelMetni("2027-02")).toBe(sayimYaz(tekSayim(u.slice(0, 7).flat())).genel);
  });

  test("kunyesiz_uye_sayilir_ilk_ve_son_pakette_aranmaz", async () => {
    // Kısmi sürümde ilk ve son paketin künyelerinin bir bölümü aralığın dışında kalır: onlar künyesiz değildir.
    await arsivKur([{ adet: 5, kunyesiz: [1] }, { adet: 9, kunyesiz: [0, 3, 4, 8] }, { adet: 4, kunyesiz: [1], bozuk: [1] }, { adet: 5, kunyesiz: [2] }]);
    const z = await kos(ortam(), say({ bas: 3, son: 14 }));
    expect(z).toMatchObject({ kunye_satiri: 12, islenen: 12, kunyesiz_uye: 4 });
    expect((await parcasi(3)).acilmayan_bosluk_bayt).toBeGreaterThan(0); // bozuk künyesiz üye
    expect((await kos(ortam(), say({}, "2027-02"))).kunyesiz_uye).toBe(4);
  });

  test("adimin_uc_paketinde_kunyesiz_uye_aranir", async () => {
    // Üç adım (5 + 5 + 2 paket), her pakette bir künyesiz karar. Yalnız sürümün ilk ve son paketi atlanır; adımların arasındaki uçlar atlanmaz.
    await arsivKur(Array.from({ length: 12 }, () => ({ adet: 3, kunyesiz: [1] })));
    expect((await kos(ortam(), say())).kunyesiz_uye).toBe(10);
    expect(await Promise.all([1, 11, 21].map(async (bas) => (await parcasi(bas)).kunyesiz_uye))).toEqual([4, 5, 1]);
  });

  test("bozuk_uye_isi_dusurmez_kimligi_yazilir", async () => {
    const p = await arsivKur([{ adet: 5, bozuk: [0] }, { adet: 5, kunye: (i) => (i === 3 ? { raw_sha256: "0".repeat(64) } : i === 4 ? { uzunluk: 1_000_000 } : {}) }, { adet: 3 }, { adet: 5 }]);
    await R2.delete(paketAdi(2));
    await SOGUK.prepare("UPDATE kunye SET source = 'emsal', daire = x'41' WHERE rowid = 15").run(); // dizgi olmayan mahkeme adı `kararKaydi`yı düşürür
    const z = await kos(ortam(), say());
    expect(z).toMatchObject({ kunye_satiri: 18, islenen: 11, acilamayan: 7, nedenler: { uye_bozuk: 2, ozet_uyusmuyor: 1, paket_yok: 3, kayit_cikarilamadi: 1 } });
    const saglam = p.flat().filter((_, i) => ![0, 8, 9, 10, 11, 12, 14].includes(i));
    expect(await genelMetni()).toBe(sayimYaz(tekSayim(saglam)).genel);
    expect((await parcasi(1)).acilamayan).toEqual([p[0]![0]!, p[1]![3]!, p[1]![4]!, ...p[2]!, p[3]![1]!].map((x) => x.k.corpus_id));
    // Kaynağın sayısı künye satırıdır: açılamayan karar da arşivdedir.
    expect(z.kaynaklar.yargitay!.adet + z.kaynaklar.emsal!.adet).toBe(18);
  });

  test("gecici_r2_hatasi_acilamayan_saymaz", async () => {
    await arsivKur(esit(2, 4));
    const o = ortam();
    o.getOncesi = (anahtar) => {
      if (anahtar === paketAdi(1)) throw new Error("r2_gecici");
    };
    const h = await hata(kos(o, say()));
    expect([h.message, h instanceof NonRetryableError]).toEqual(["r2_gecici", false]); // Workflow adımı yeniden dener
    expect(Object.keys(await r2Hali("sayim/"))).toEqual([surumYolu(S, "plan.json")]);
    expect(await kos(ortam(), say())).toMatchObject({ islenen: 8, acilamayan: 0 });
  });

  test("gelecek_tarih_en_yeni_sayilmaz", async () => {
    // Başlangıç 25 Ocak 2027'dir (İstanbul). Takvimde olmayan tarih de tarih sayılmaz.
    const tarihler = ["2019-05-02", "2027-01-25", "2027-01-26", "2099-01-01", "2024-02-31", null, "1998-07-01"];
    await arsivKur([{ adet: 7, kunye: (i) => ({ karar_tarihi: tarihler[i]! }) }, { adet: 2, kunye: () => ({ source: "danistay", karar_tarihi: "2099-01-01" }) }]);
    expect((await kos(ortam("2027-01-24T21:30:00.000Z"), say())).kaynaklar).toEqual({ yargitay: { adet: 7, en_eski: "1998-07-01", en_yeni: "2027-01-25" }, danistay: { adet: 2, en_eski: null, en_yeni: null } });
  });

  test("ornekler_kaynak_basina_en_kucuk_ozetlilerdir", async () => {
    const p = await arsivKur([...esit(11, 25), { adet: 25, kunye: (i) => (i < 5 ? { corpus_id: `danistay:${i}`, source: "danistay" } : {}) }, { adet: 10, bozuk: [0] }]);
    await kos(ortam(), say());
    const sirali = async (l: readonly Uye[], kaynak: string): Promise<DenetimOrnegi[]> =>
      (await Promise.all(l.filter((x) => x.k.source === kaynak).map(async ({ k }) => ({ sira: await sha256Hex(`${S}:${k.corpus_id}`), corpus_id: k.corpus_id })))).sort((a, b) => (a.sira < b.sira ? -1 : 1));
    const adim = [p.slice(0, 5), p.slice(5, 10), [...p.slice(10, 12), p[12]!.slice(1)]].map((x) => x.flat());
    const parcadaki = await Promise.all(adim.map(async (l) => (await sirali(l, "yargitay")).slice(0, 60)));
    expect((await parcasi(1)).ornekler).toEqual(parcadaki[0]);
    const hepsi = await json<DenetimOrnegi[]>("ornekler.json");
    expect(hepsi.filter((x) => x.corpus_id.startsWith("danistay:"))).toEqual(await sirali(adim[2]!, "danistay"));
    expect(hepsi.filter((x) => x.corpus_id.startsWith("yargitay:"))).toEqual(parcadaki.flat().sort((a, b) => (a.sira < b.sira ? -1 : 1)));
    expect(hepsi).toHaveLength(60 + 60 + 54 + 5);
  });

  test("surumde_kaynak_basina_en_cok_iki_yuz_ornek", async () => {
    const p = await arsivKur(esit(20, 13)); // dört parça, 65'er karar
    await kos(ortam(), say());
    const parcadakiler = (await Promise.all([1, 66, 131, 196].map(async (bas) => (await parcasi(bas)).ornekler))).flat().sort((a, b) => (a.sira < b.sira ? -1 : 1));
    expect([p.flat().length, parcadakiler.length]).toEqual([260, 240]);
    expect(await json<DenetimOrnegi[]>("ornekler.json")).toEqual(parcadakiler.slice(0, 200));
  });

  test("sayfalara_bolunen_kunye_eksiksiz_okunur", async () => {
    // Nesnesi olmayan paketler: metin açılmadan binlerce künye okunur. Altıncı paket 7.901. satırda başlar; son paket tam sayfa sınırında biter.
    await SOGUK.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 9900)
       INSERT INTO kunye SELECT 'yargitay:' || i, 'yargitay', '', '', '', NULL, NULL, 1, 0, 'yok/' || CASE WHEN i <= 4900 THEN 'a' WHEN i <= 5200 THEN 'b' WHEN i <= 7800 THEN 'c' WHEN i <= 7850 THEN 'd' WHEN i <= 7900 THEN 'e' ELSE 'f' END, 0, 1, '' FROM n`,
    ).run();
    const o = ortam();
    expect(await kos(o, say())).toMatchObject({ kunye_satiri: 9900, islenen: 0, nedenler: { paket_yok: 9900 }, paket: 6 });
    expect([(await parcasi(1)).son, (await parcasi(7901)).son]).toEqual([7900, 9900]);
    expect([...(await parcasi(1)).acilamayan, ...(await parcasi(7901)).acilamayan]).toEqual(Array.from({ length: 9900 }, (_, i) => `yargitay:${i + 1}`));
  });

  test("silinmis_son_satir_isi_durdurur", async () => {
    await arsivKur(esit(2, 3));
    const o = ortam();
    o.adim.sonra = async (ad) => void (ad === "basla" && (await SOGUK.prepare("DELETE FROM kunye WHERE rowid = 6").run()));
    expect(await kaliciHata(kos(o, say()))).toBe("karar_sayimi_kunye_degisti"); // yoksa son satırı ararken aynı adımı yinelerdi
  });

  test("cok_adimda_durur", async () => {
    await arsivKur(esit(12, 1));
    const o = ortam();
    expect(await kaliciHata(kos(o, say(), { adimTavani: 2 }))).toBe("karar_sayimi_cok_adim");
    expect(o.adim.adimlar).toEqual(["basla", "say:0", "say:1"]);
    expect(await kos(ortam(), say(), { adimTavani: 3 })).toMatchObject({ kunye_satiri: 12 });
  });
});

describe("sürdürme", () => {
  test("duran_is_kaldigi_parcadan_surer", async () => {
    await arsivKur([...esit(22, 3), { adet: 5, bozuk: [1] }]);
    const kesintisiz = await kos(ortam(), say());
    const beklenen = await r2Hali("sayim/");
    await r2Bosalt("sayim/");
    await SICAK.prepare("DELETE FROM kota").run();

    const o = ortam();
    o.adim.sonra = async (ad) => {
      if (ad === "say:2") throw new Error("durduruldu");
    };
    await expect(kos(o, say())).rejects.toThrow("durduruldu");
    const yeni = ortam("2027-01-27T09:00:00.000Z"); // başka gün, yeni örnek
    expect(await kos(yeni, say())).toEqual(kesintisiz);
    expect(inenPaketler(yeni)).toEqual([15, 16, 17, 18, 19, 20, 21, 22].map(paketAdi));
    expect(await r2Hali("sayim/")).toEqual(beklenen);
    expect(await r2Sayaci()).toBe(await saklanan());
  });

  test("json_yoksa_parca_yeniden_sayilir", async () => {
    await arsivKur(esit(7, 3));
    const o = ortam();
    o.putOncesi = (anahtar) => {
      if (anahtar.endsWith(parcaAdi(16, "json"))) throw new Error("r2_gecici");
    };
    await expect(kos(o, say())).rejects.toThrow("r2_gecici");
    expect(await R2.head(surumYolu(S, parcaAdi(16, "bin")))).not.toBeNull();
    expect(await r2Sayaci()).toBe(await saklanan()); // yazılamayanın yeri geri verildi
    const yeni = ortam();
    expect(await kos(yeni, say())).toMatchObject({ kunye_satiri: 21, islenen: 21 });
    expect(inenPaketler(yeni)).toEqual([5, 6].map(paketAdi));
    expect(await r2Sayaci()).toBe(await saklanan()); // `.bin` ikinci kez sayılmadı
  });

  test("yeniden_kosan_adim_ayni_sonucu_verir", async () => {
    await arsivKur([...esit(11, 3), { adet: 4, bozuk: [1], kunyesiz: [2], kunye: KARISIK }]);
    const tek = await kos(ortam(), say());
    const beklenen = await r2Hali("sayim/");
    await r2Bosalt("sayim/");
    await SICAK.prepare("DELETE FROM kota").run();
    const o = ortam();
    o.iki = true;
    expect(await kos(o, say())).toEqual(tek);
    expect(await r2Hali("sayim/")).toEqual(beklenen);
    expect(await r2Sayaci()).toBe(await saklanan());
  });

  test("genel_dagilimin_icerigi_karsilastirilir_boyu_degil", async () => {
    await arsivKur(esit(6, 4));
    const ilk = await kos(ortam(), say());
    const [ab, plan, anahtar] = [ortam().ab, await plani(), surumYolu(S, "genel.json.gz")];
    const [saglam, metin] = [await bayti(anahtar), await genelMetni()];
    const gz = async (x: string): Promise<Uint8Array> => {
      const yazici = new PaketYazici();
      await yazici.ekle(x);
      return yazici.bitir();
    };
    const dizin = (): Promise<DizinSonucu> => dizinAdimi(ab, plan, [1, 21]);
    baskaGzip();
    const baska = await gz(metin);
    expect(baska.byteLength).not.toBe(saglam.byteLength);
    expect(await dizin()).toEqual(ilk); // yeniden yazsaydı boyu tutmazdı
    expect(await bayti(anahtar)).toEqual(saglam);
    vi.unstubAllGlobals();
    await R2.put(anahtar, baska);
    expect(await dizin()).toEqual(ilk);
    expect(await bayti(anahtar)).toEqual(baska);
    expect(await r2Sayaci()).toBe((await saklanan()) - baska.byteLength + saglam.byteLength); // duran nesnenin yeri ikinci kez ayrılmadı

    const iki = metin.indexOf("\n") + 1; // satırlar yer değiştirince boy aynı kalır
    for (const [ad, bozuk] of [["başka içerik, aynı boy", await gz(metin.slice(iki) + metin.slice(0, iki))], ["fazla satır", await gz(`${metin}${metin}`)], ["gzip değil", saglam.slice(0, 15)]] as const) {
      await R2.put(anahtar, bozuk);
      expect.soft(await kaliciHata(dizin()), ad).toBe("karar_sayimi_nesne_farkli");
    }
  });

  test("kopuk_parca_zinciri_durdurur", async () => {
    await arsivKur(esit(17, 2));
    await kos(ortam(), say());
    const plan = await plani();
    const ab = ortam().ab;
    for (const ad of ["parcalar.json", "genel.json.gz", "ornekler.json"]) await R2.delete(surumYolu(S, ad));
    for (const baslar of [[], [1], [1, 11, 21], [1, 11, 31], [11, 21, 31], [1, 21, 11, 31], [1, 11, 11, 21, 31], [1, 11, 21, 31, 41]]) expect.soft(await kaliciHata(dizinAdimi(ab, plan, baslar)), JSON.stringify(baslar)).toBe("karar_sayimi_parca_eksik");
    const parca = await parcasi(11);
    await R2.put(surumYolu(S, parcaAdi(11, "json")), JSON.stringify({ ...parca, islenen: parca.islenen + 1 }));
    expect(await kaliciHata(dizinAdimi(ab, plan, [1, 11, 21, 31]))).toBe("karar_sayimi_toplam_tutmuyor");
    await R2.put(surumYolu(S, parcaAdi(11, "json")), JSON.stringify({ ...parca, bas: 1 })); // başka parçanın kaydı
    expect(await kaliciHata(dizinAdimi(ab, plan, [1, 11, 21, 31]))).toBe("karar_sayimi_parca_eksik");
    await R2.put(surumYolu(S, parcaAdi(11, "json")), JSON.stringify(parca).slice(0, 200));
    expect(await kaliciHata(dizinAdimi(ab, plan, [1, 11, 21, 31]))).toBe("karar_sayimi_nesne_bozuk: parca/000000011.json"); // ileti içerik taşımaz
    await R2.delete(surumYolu(S, parcaAdi(11, "json")));
    expect(await kaliciHata(dizinAdimi(ab, plan, [1, 11, 21, 31]))).toBe("karar_sayimi_parca_eksik");
    expect(await R2.head(surumYolu(S, "parcalar.json"))).toBeNull();
  });
});

describe("taban", () => {
  test("taban_yalniz_yeni_satirlari_okur", async () => {
    const eski = await arsivKur([...esit(6, 4), { adet: 6, bozuk: [5], kunye: KARISIK }]);
    await ozetYaz(await kos(ortam(), say()));
    const yeni: Uye[][] = [];
    for (let i = 7; i < 13; i++) yeni.push(await paketYaz(paketAdi(i), { adet: 6, kunye: i % 2 === 0 ? KARISIK : () => ({}) }));
    await kunyeleriYaz(yeni.flat());

    const o = ortam();
    const z = await kos(o, say({ taban: S }, "2027-02"));
    expect(inenPaketler(o)).toEqual([7, 8, 9, 10, 11, 12].map(paketAdi));
    expect(await plani("2027-02")).toMatchObject({ taban: S, bas: 31, son: 66, kismi: false });
    // Sayılar iki dönemin toplamıdır; okunan ve yazılan bayt yalnız bu işindir.
    const { okunan_bayt, parca_bayt, ...tek } = await kos(ortam(), say({}, "2027-03"));
    const { okunan_bayt: yeniOkunan, parca_bayt: yeniParca, ...ikili } = z;
    expect(ikili).toEqual(tek);
    expect([yeniOkunan < okunan_bayt, yeniParca < parca_bayt]).toEqual([true, true]);
    expect(await genelMetni("2027-02")).toBe(await genelMetni("2027-03"));
    expect(await genelMetni("2027-02")).toBe(sayimYaz(tekSayim([...eski, ...yeni].flat().filter((x) => x !== eski[6]![5]))).genel);
    expect(((await json("parcalar.json", "2027-02")) as { bas: number }[]).map((x) => x.bas)).toEqual([31, 61]);
    // Denetim örnekleri iki dönemden de vardır.
    const ornekler = new Set((await json<DenetimOrnegi[]>("ornekler.json", "2027-02")).map((x) => x.corpus_id));
    expect([eski, yeni].map((l) => l.flat().some((x) => ornekler.has(x.k.corpus_id)))).toEqual([true, true]);
  });

  test("tabandan_ve_ekten_ayri_ornek_secilir", async () => {
    const sirali = async (l: readonly Uye[], surum: string): Promise<DenetimOrnegi[]> =>
      (await Promise.all(l.map(async ({ k }) => ({ sira: await sha256Hex(`${surum}:${k.corpus_id}`), corpus_id: k.corpus_id })))).sort((a, b) => (a.sira < b.sira ? -1 : 1));
    await arsivKur(esit(21, 13));
    await ozetYaz(await kos(ortam(), say()));
    const tabandaki = await json<DenetimOrnegi[]>("ornekler.json");
    expect(tabandaki).toHaveLength(200);
    const ek1 = await paketYaz(paketAdi(21), { adet: 70 });
    const ek2 = await paketYaz(paketAdi(22), { adet: 140 });
    await kunyeleriYaz([...ek1, ...ek2]);
    await ozetYaz(await kos(ortam(), say({ taban: S }, "2027-02")), "2027-02");
    // Ekin iki paketi tek parçadadır: ek küçükken de 200 örnek çıkar.
    const ekten = (await sirali([...ek1, ...ek2], "2027-02")).slice(0, 200);
    const ikinci = await json<DenetimOrnegi[]>("ornekler.json", "2027-02");
    expect(ikinci).toEqual([...tabandaki, ...ekten.map((x) => ({ ...x, ek: true }))]);
    // Üçüncü sürümün tabanı ilk ikisinin toplamıdır; yalnız kendi eki işaretlidir.
    const ek3 = await paketYaz(paketAdi(23), { adet: 5 });
    await kunyeleriYaz(ek3);
    await kos(ortam(), say({ taban: "2027-02" }, "2027-03"));
    const toplam = [...tabandaki, ...ekten].sort((a, b) => (a.sira < b.sira ? -1 : 1)).slice(0, 200);
    expect(await json("ornekler.json", "2027-03")).toEqual([...toplam, ...(await sirali(ek3, "2027-03")).map((x) => ({ ...x, ek: true }))]);
  });

  test("degisen_tabana_eklenmez", async () => {
    await arsivKur(esit(2, 4));
    const z = await kos(ortam(), say());
    const tabanli = say({ taban: S }, "2027-02");
    const reddedilir = async (neden: string): Promise<void> => {
      const o = ortam();
      expect.soft(await kaliciHata(kos(o, tabanli)), neden).toBe("karar_sayimi_taban_tutmuyor");
      expect.soft(o.adim.adimlar, neden).toEqual(["basla"]);
      expect.soft(inenPaketler(o)).toEqual([]);
      expect.soft(await saklanan(surumYolu("2027-02"))).toBe(0);
    };
    await kunyeleriYaz(await paketYaz(paketAdi(2), { adet: 4 }));
    await reddedilir("özeti yok");
    for (const ek of [{ durum: "denetim_farkli" }, { sayim_surumu: SAYIM_SURUMU - 1 }, { bicim: 2 }, { son_kimlik: "yargitay:7" }, { son: 7 }, { surum: "2026-12" }, { kova_surumu: KOVA_SURUMU + 1 }, { kova_surumu: KOVA_SURUMU - 1 }, { kova_surumu: undefined }] as Partial<SurumOzeti>[]) {
      await ozetYaz(z, S, ek);
      await reddedilir(Object.entries(ek).join());
    }
    await ozetYaz(z);
    await SOGUK.prepare("UPDATE kunye SET corpus_id = 'yargitay:baska' WHERE rowid = 8").run();
    await reddedilir("satır değişmiş");
    await SOGUK.prepare("UPDATE kunye SET corpus_id = 'yargitay:8' WHERE rowid = 8").run();
    // Taban iş sürerken silinir ya da bozulursa eksik toplam yazılmaz; ileti içerik taşımaz.
    const y = new PaketYazici();
    await y.ekle('["yargitay","3-hukuk');
    for (const boz of [() => R2.delete(surumYolu(S, "genel.json.gz")), () => R2.put(surumYolu(S, "genel.json.gz"), "gzip değil"), () => R2.put(surumYolu(S, "genel.json.gz"), y.bitir())]) {
      const o = ortam();
      o.adim.sonra = async (ad) => void (ad === "say:0" && (await boz()));
      expect(await kaliciHata(kos(o, tabanli))).toBe("karar_sayimi_taban_tutmuyor");
      expect(await R2.head(surumYolu("2027-02", "genel.json.gz"))).toBeNull();
    }
  });

  test("kismi_tabanin_ustune_sayilan_da_kismidir", async () => {
    await arsivKur(esit(3, 3));
    await ozetYaz(await kos(ortam(), say({ son: 3 }, `${S}-kanarya-1`)), `${S}-kanarya-1`);
    await kos(ortam(), say({ taban: `${S}-kanarya-1` }, `${S}-kanarya-2`));
    expect(await plani(`${S}-kanarya-2`)).toMatchObject({ bas: 4, son: 9, kismi: true });
    // Yeni satırı olmayan ekleme başlamaz.
    await ozetYaz(await kos(ortam(), say()));
    expect(await kaliciHata(kos(ortam(), say({ taban: S }, "2027-02")))).toBe("karar_sayimi_satir_yok");
  });
});

describe("kota", () => {
  test("yer_yoksa_hicbir_sey_yazmadan_durur", async () => {
    await arsivKur(esit(2, 4));
    await ozetYaz(await kos(ortam(), say({ son: 4 }, `${S}-kanarya-1`)), `${S}-kanarya-1`, { bayt: { okunan: 0, parca: 0, kova: 5_000, dizin: 700 } });
    for (const [y, gereken] of [[say(), 8 * 75], [say({ taban: `${S}-kanarya-1` }, "2027-02"), 4 * 75 + 5_700]] as const) {
      await SICAK.prepare("DELETE FROM kota").run();
      const once = await r2Hali("sayim/");
      await doldur(R2_BAYT_TAVANI - gereken + 1);
      const o = ortam();
      expect(await kaliciHata(kos(o, y))).toBe("karar_sayimi_yer_yok");
      expect([o.adim.adimlar, inenPaketler(o), o.d1.yazilan]).toEqual([["basla"], [], 0]);
      expect(await r2Hali("sayim/")).toEqual(once);
    }
    await SICAK.prepare("DELETE FROM kota").run();
    await doldur(R2_BAYT_TAVANI - 8 * 75);
    expect(await baslaAdimi(ortam().ab, { is: "say", surum: "2027-03" })).toMatchObject({ son: 8 });
  });

  test("kota_ortada_dolarsa_kalici_durur_sayac_saklanana_esit", async () => {
    await arsivKur(esit(12, 3));
    const o = ortam();
    let dolgu = 0;
    o.adim.sonra = async (ad) => {
      if (ad === "say:0") await doldur((dolgu = R2_BAYT_TAVANI - (await r2Sayaci()) - 100));
    };
    expect(await kaliciHata(kos(o, say()))).toBe("karar_sayimi_r2_kotasi_dolu");
    expect(o.adim.adimlar).toEqual(["basla", "say:0", "say:1"]);
    expect(await r2Sayaci()).toBe(dolgu + (await saklanan()));
    // Yer açılınca aynı yük kaldığı yerden sürer.
    await SICAK.prepare("UPDATE kota SET kullanilan = kullanilan - ?1 WHERE kalem = 'r2_bayt'").bind(dolgu).run();
    const yeni = ortam();
    expect(await kos(yeni, say())).toMatchObject({ islenen: 36 });
    expect(inenPaketler(yeni)).toHaveLength(7);
    expect(await r2Sayaci()).toBe(await saklanan());
  });

  test("okuma_kotasi_doluysa_is_yeniden_denenmeden_durur", async () => {
    await arsivKur(esit(2, 4));
    await kotaAyir(SICAK, "d1_okunan_satir", D1_OKUMA_TAVANI_AYLIK, new Date(SIMDI));
    expect(await kaliciHata(kos(ortam(), say()))).toBe("karar_sayimi_okuma_kotasi_dolu");
  });

  test("yazici_farkli_nesnenin_ustune_yazmaz", async () => {
    const [ab, anahtar] = [ortam().ab, surumYolu(S, "x.bin")];
    const bayt = (n: number) => new Uint8Array(n).fill(7);
    expect(await yaz(ab, anahtar, bayt(10), "application/octet-stream")).toBe(10);
    expect((await R2.head(anahtar))!.httpMetadata?.contentType).toBe("application/octet-stream");
    expect(await yaz(ab, anahtar, bayt(10), "application/octet-stream")).toBe(10);
    expect(await r2Sayaci()).toBe(10);
    expect(await kaliciHata(yaz(ab, anahtar, bayt(11), "application/octet-stream"))).toBe("karar_sayimi_nesne_farkli");
    expect([await r2Sayaci(), (await bayti(anahtar)).byteLength]).toEqual([10, 10]);
  });

  test("d1de_yalniz_kota_yazilir", async () => {
    await arsivKur(esit(12, 10));
    const dokum = async (): Promise<unknown[]> => {
      const hepsi: unknown[] = [];
      for (const [db, tablolar] of [[SOGUK, ["kunye", "ice_aktarma"]], [SICAK, ["belge", "parca", "is_durumu"]]] as const) for (const t of tablolar) hepsi.push((await db.prepare(`SELECT rowid, * FROM ${t} ORDER BY rowid`).all()).results);
      return hepsi;
    };
    const once = await dokum();
    const o = ortam();
    await kos(o, say());
    expect(await dokum()).toEqual(once);
    expect(o.yabanci).toEqual([]);
    // Adım başına dört satır (okuma ve iki yazım), plan ve dizin için dört yazım; sayaç satırları bir kez açılır.
    expect(o.d1.yazilan).toBeLessThanOrEqual(4 * 3 + 4 + 2 * 2);
    const okuma = await SICAK.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>();
    expect(okuma!.kullanilan).toBe(120 + 70 + 20); // adım altıncı pakette durur, ama sayfası (2.000 satır) bu küçük tablonun sonuna uzanır
  });

  test("kunye_sorgusu_rowid_sirasini_izler_tabloyu_taramaz", async () => {
    await arsivKur(esit(3, 5));
    const o = ortam();
    await kos(o, say());
    const sorgular = [...new Set(o.sorgular)].filter((x) => /\bkunye\b/.test(x));
    expect(sorgular.length).toBeGreaterThan(0);
    for (const sql of sorgular) {
      const n = new Set(sql.match(/\?\d/g)).size;
      const plan = (await SOGUK.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(...Array.from({ length: n }, (_, i) => i + 1)).all<{ detail: string }>()).results.map((x) => x.detail);
      expect.soft(plan.filter((x) => /kunye|TEMP/.test(x)).every((x) => /^SEARCH kunye(?: USING INTEGER PRIMARY KEY \(rowid.*\))?$/.test(x)), `${sql}: ${plan.join(" | ")}`).toBe(true);
    }
    expect(sorgular.some((x) => /WHERE rowid >= \?1 AND rowid <= \?2 ORDER BY rowid LIMIT 2000$/.test(x))).toBe(true);
  });
});

describe("iz", () => {
  test("gunlukte_ve_adim_sonucunda_metin_madde_kimlik_yok", async () => {
    await arsivKur([{ adet: 6, bozuk: [1], kunye: KARISIK }, ...esit(6, 5)]);
    const satirlar: string[] = [];
    for (const kanal of ["log", "warn", "error"] as const) vi.spyOn(console, kanal).mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    const o = ortam();
    await kos(o, say());
    expect(satirlar.map((s) => (JSON.parse(s) as { olay: string }).olay)).toEqual(["karar_sayimi_adim", "karar_sayimi_adim"]);
    for (const s of satirlar) {
      const { zaman: _zaman, olay: _olay, surum, ...kalan } = JSON.parse(s) as Record<string, unknown>;
      expect(surum).toBe(S);
      expect(Object.values(kalan).filter((x) => typeof x !== "number")).toEqual([]);
    }
    const metinler = (x: unknown): string[] => (typeof x === "string" ? [x] : typeof x === "object" && x !== null ? Object.values(x).flatMap(metinler) : []);
    for (const [ad, sonuc] of o.sonuclar) {
      expect.soft(metinler(sonuc).filter((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x)), ad).toEqual([]); // yalnız kaynağın en eski ve en yeni günü
      expect.soft(JSON.stringify(sonuc), ad).not.toMatch(/yargitay:|6098|hukuk-dairesi/);
      expect.soft(JSON.stringify(sonuc).length, ad).toBeLessThan(4_096);
    }
    for (const ad of ["say:0", "say:1"]) expect(o.ayarlar.get(ad)).toEqual({ retries: { limit: 5, delay: "10 seconds", backoff: "constant" }, timeout: "15 minutes" });
    expect(o.ayarlar.get("dizin")).toEqual({ retries: { limit: 3, delay: "30 seconds", backoff: "exponential" }, timeout: "15 minutes" });
  });
});
