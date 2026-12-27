// Bekçinin kendi reddi (C5): `jeton_yok` ve `kuyruk_dolu` kaynağın 429'undan ve açık devreden ayrılır; zarfa ne yapılacağını söyleyen tek cümle yazılır.

import { describe, expect, test } from "vitest";

import { BEKLEME_AZAMI_MS, bekciReddi, bekciReddiNotu, yanitsizMi } from "../src/bekci-reddi";
import { KAYNAK_ARIZASI } from "../src/kaynak/sabitler";
import { manifestler } from "../src/manifestler";
import type { CagriSonucu } from "../src/tipler";

const ret = (ayrinti: string): CagriSonucu => ({ tamam: false, sebep: "hiz_siniri", ayrinti });

describe("bekciReddi", () => {
  test.each(["jeton_yok", "kuyruk_dolu"])("%s bekçinin reddidir", (ayrinti) => {
    expect(bekciReddi(ret(ayrinti))).toBe(ayrinti);
  });

  test.each<[string, CagriSonucu]>([
    ["kaynağın kendi 429'u", ret("HTTP 429")],
    ["açık devre (ayrıntı yok)", { tamam: false, sebep: "hiz_siniri" }],
    ["engel sonrası boş yanıt", ret("engel_sonrasi_bos")],
    ["başka sebep, aynı ayrıntı", { tamam: false, sebep: "ayristirma", ayrinti: "jeton_yok" }],
    ["başarılı çağrı", { tamam: true, veri: {} }],
  ])("%s bekçinin reddi değildir: kodu da cümlesi de yok", (_ad, sonuc) => {
    expect(bekciReddi(sonuc)).toBeNull();
    expect(bekciReddiNotu("bedesten", sonuc)).toBeNull();
  });
});

describe("kaynağın kendi arızası", () => {
  test("bekcinin_reddi_degildir_ama_ajana_anlatilir", () => {
    const ariza = { tamam: false, sebep: "http_503", ayrinti: KAYNAK_ARIZASI } as const;
    expect([bekciReddi(ariza), yanitsizMi(ariza)]).toEqual([null, true]);
    expect(bekciReddiNotu("bedesten", ariza)).toBe("bedesten: kaynağın kendi sunucusu hata veriyor, sizin sorgunuzla ilgisi yok; kaydın olmadığını göstermez, biraz sonra yeniden deneyin");
  });
  test("yanitsizlik_yalniz_zaman_asimi_ve_arizadir", () => {
    const sonuclar = [{ tamam: false, sebep: "zaman_asimi" }, { tamam: false, sebep: "http_503" }, { tamam: false, sebep: "ayristirma" }, { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" }, { tamam: true }] as const;
    expect(sonuclar.map((s) => yanitsizMi(s))).toEqual([true, false, false, false, false]);
  });
});

describe("bekciReddiNotu", () => {
  const { bedesten } = manifestler.kaynaklar;

  test("jeton_yok: ortak sınır; süre bekçinin bekletme sınırıdır (önde en az o kadarlık iş var), dolum süresi değil", () => {
    expect(bedesten.hiz.jeton.islemler).toEqual(["ara", "getir"]); // cümle «arama ve karar okuma» der: liste değişirse cümle de değişmeli
    expect(BEKLEME_AZAMI_MS).toBe(45_000);
    expect(bekciReddiNotu("bedesten", ret("jeton_yok"))).toBe("bedesten: arama ve karar okuma sınırı bütün kullanıcılar için ortaktır, şu an doludur; yaklaşık 45 sn sonra yeniden deneyin");
  });

  test("kuyruk_dolu mevzuat isteğinde de gelir: arama sınırından değil, istek sırasından söz eder", () => {
    expect(bekciReddiNotu("bedesten", ret("kuyruk_dolu"))).toBe("bedesten: istek sırası bütün kullanıcılar için ortaktır, şu an doludur; yaklaşık 45 sn sonra yeniden deneyin");
  });

  test.each(["aym", "manifestte_olmayan"])("jeton kovası olmayan kaynakta (%s) sayı uydurulmaz", (kaynak) => {
    expect(bekciReddiNotu(kaynak, ret("kuyruk_dolu"))).toBe(`${kaynak}: istek sırası bütün kullanıcılar için ortaktır, şu an doludur; kısa süre sonra yeniden deneyin`);
  });
});

describe("istek_payi: toplu çağrının kendi payı (`toplu/pay.ts`)", () => {
  const { bedesten } = manifestler.kaynaklar;

  test("kaynağın engeli değildir: kodu vardır", () => {
    expect(bekciReddi(ret("istek_payi"))).toBe("istek_payi");
  });

  test.each(["bedesten", "aym", "manifestte_olmayan"])("%s: kendi cümlesi; ortak sınırdan ve beklemekten söz etmez", (kaynak) => {
    expect(bekciReddiNotu(kaynak, ret("istek_payi"))).toBe(`${kaynak}: bu toplu çağrının istek payı doldu; iş kalanlar alanında, hemen yeniden gönderilebilir`);
  });

  test("bekçi bu kodu üretmez: kendi iki reddinin sözü değişmedi", () => {
    expect(bedesten.hiz.jeton.dolum_sn).toBeGreaterThan(0);
    for (const kod of ["jeton_yok", "kuyruk_dolu"]) expect(bekciReddiNotu("bedesten", ret(kod)), kod).toMatch(/bütün kullanıcılar için ortaktır, şu an doludur; yaklaşık 45 sn sonra yeniden deneyin$/);
  });
});
