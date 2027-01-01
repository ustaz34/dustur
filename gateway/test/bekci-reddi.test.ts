// Bekçinin kendi reddi (C5): `jeton_yok` ve `kuyruk_dolu` kaynağın 429'undan ve açık devreden ayrılır; zarfa ne yapılacağını söyleyen tek cümle yazılır.

import { describe, expect, test } from "vitest";

import { BEKLEME_AZAMI_MS, bekciReddi, bekciReddiNotu, kararReddiNotu, yanitsizlikNotu, yanitsizMi } from "../src/bekci-reddi";
import { zarflariBirlestir } from "../src/zarf";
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

// Canlı, 28 Aralık 2026: koşut alt ajanlar canlı karar ararken sınıra takıldı. Arşiv konu aramasında canlının yerini tutmaz: sözü yalnız daha önce açılmış kararlarda arar.
describe("kararReddiNotu: reddedilen canlı karar araması ne demektir", () => {
  const RET = ["ayrinti.bedesten: jeton_yok"];
  const KONU = { numarayla: false, sonucVar: false, canlidan: false, arsivden: false, arsivOner: false };
  // Tur 31: aynı anda konu arayan ajanlar ortak sınırı birbirine dolduruyor. Numarayla arama yalnız iki numara birlikte ve arşivde kesin bulununca canlıya sormaz (`federasyon.ts: arsivTekBasinaYeter`).
  const SIRAYA = ". Koşut ajanlar konu arıyorsa aramaları sıraya koyun; esas ve karar numarası birlikte yazılan arama, karar arşivde kesin bulunursa bu sınırı harcamaz";

  test("konu aramasında bilinmediğini ve ne yapılacağını söyler, arşive yollamaz", () => {
    const not = "canlı karar araması yapılamadı: bu konuda karar olup olmadığı BİLİNMİYOR; yaklaşık 45 sn sonra aynı çağrıyı yineleyin" + SIRAYA;
    expect(kararReddiNotu(RET, KONU)).toBe(not);
    expect(kararReddiNotu(["ayrinti.bedesten: kuyruk_dolu"], KONU)).toBe(not);
    expect(kararReddiNotu(RET, { ...KONU, arsivOner: true })).toBe(not);
  });

  test("arşiv sonuç verdiyse canlı aramanın yerine geçmediğini söyler", () => {
    expect(kararReddiNotu(RET, { ...KONU, sonucVar: true, arsivden: true })).toBe(
      "canlı karar araması yapılamadı: bu konuda başka karar olup olmadığı BİLİNMİYOR; yaklaşık 45 sn sonra aynı çağrıyı yineleyin; arşivden gelenler yalnız daha önce açılmış kararlardır, canlı aramanın yerine geçmez" + SIRAYA,
    );
  });

  // Konunun ikinci isteği reddedildi ya da öbür kaynak yanıt verdi: canlı karar dönmüşken «yapılamadı» denmez.
  test("canlı aramadan karar geldiyse aramanın yarım kaldığını söyler", () => {
    const not = "canlı karar araması yarım kaldı: bu konuda başka karar olup olmadığı BİLİNMİYOR; yaklaşık 45 sn sonra aynı çağrıyı yineleyin";
    expect(kararReddiNotu(RET, { ...KONU, sonucVar: true, canlidan: true })).toBe(not + SIRAYA);
    expect(kararReddiNotu(RET, { ...KONU, sonucVar: true, canlidan: true, arsivden: true })).toBe(`${not}; arşivden gelenler yalnız daha önce açılmış kararlardır, canlı aramanın yerine geçmez${SIRAYA}`);
    expect(kararReddiNotu([], { ...KONU, sonucVar: true, canlidan: true })).toBeNull();
  });

  test("numara aramasında, arşive bakılmadıysa beklemeden arşivi önerir; açılmış kararlardan söz etmez", () => {
    const numara = { ...KONU, numarayla: true };
    const yalin = "canlı karar araması yapılamadı: bu numarayla karar olup olmadığı BİLİNMİYOR; yaklaşık 45 sn sonra aynı çağrıyı yineleyin";
    expect(kararReddiNotu(RET, numara)).toBe(yalin);
    expect(kararReddiNotu(RET, { ...numara, arsivOner: true })).toBe(`${yalin} ya da beklemeden nereden: "arsiv" ile sorun: arşivin son gününden eski karar orada bulunabilir`);
    expect(kararReddiNotu(RET, { ...numara, sonucVar: true, arsivden: true })).not.toContain("açılmış");
    expect(kararReddiNotu(RET, { ...numara, arsivOner: true })).not.toContain("sıraya");
  });

  test("başka kaynağın reddinde, kaynağın kendi sınırında ve toplu çağrının payında yazılmaz", () => {
    for (const notlar of [[], ["ayrinti.aym: jeton_yok"], ["ayrinti.aym: kuyruk_dolu"], ["ayrinti.bedesten: istek_payi"], ["ayrinti.bedesten: http_429"], ["ayrinti.bedesten: jeton_yok değil"]]) expect(kararReddiNotu(notlar, KONU), notlar.join()).toBeNull();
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

describe("kapının kendi geçici hatası", () => {
  const NOT = "kapının geçici iç hatası, kaynakla ilgili değil; biraz sonra yeniden deneyin";
  const rpc = { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "bekci_rpc" } as const;
  const ic = { tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" } as const;

  test("kaynak adı taşımayan tek cümle; sebep ve yanıtsızlık değerlendirmesi değişmez", () => {
    for (const sonuc of [rpc, ic]) {
      expect(bekciReddiNotu("bedesten", sonuc)).toBe(NOT);
      expect(yanitsizlikNotu("yargitay", sonuc)).toBe(NOT);
      expect([bekciReddi(sonuc), yanitsizMi(sonuc)]).toEqual([null, false]);
    }
    expect(bekciReddiNotu("bedesten", { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "kopru_mesgul" })).toBeNull();
  });

  test("iki kaynak düşse de zarfa bir kez yazılır", () => {
    const z = zarflariBirlestir(
      [
        { kaynak: "bedesten", ...rpc },
        { kaynak: "yargitay", ...ic },
      ],
      {},
      new Set(),
    );
    expect(z.sorgu_yorumu.notlar.filter((n) => n === NOT)).toEqual([NOT]);
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "tr_isci_cevrimdisi"]);
  });
});
