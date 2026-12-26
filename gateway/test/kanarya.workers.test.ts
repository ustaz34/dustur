// Kanarya, gerçek kova bekçisi üzerinden (Task 17) — Workers çalışma zamanında (Miniflare), tamamen yerel.
//
// Ortak düzen `test/yardimci/bekci-ortami.ts`'te (sahte bekçi saati, sahte kaynak çağırıcısı). Eşzamanlı bekçi çağrılarının SIRASI
// belirsizdir: testler sıra varsaymaz; aynı kovadaki çağrıların ARALIĞI ise bekçinin garantisidir ve `zaman` damgalarıyla doğrulanır.
// Düz Node'daki sahte-bekçi testleri `kanarya.test.ts`'tedir.

import { createExecutionContext, createScheduledController, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kaynakSaglikZarfi } from "../src/araclar/kaynak-saglik";
import { cagriAnahtari } from "../src/cagri-anahtari";
import { KANARYA_YENIDEN_DENEME_BEKLEME_MS, kanaryaCalistir } from "../src/kanarya";
import calisan from "../src/index";
import { manifestler as paketliManifestler } from "../src/manifestler";
import { ARAMA, bekciAl, butunBekcileriHazirla, hata, ortamiBitir, ortamiKur, SabitSaat, tamamlat, type KaynakOrtami } from "./yardimci/bekci-ortami";
import testManifestleri from "./manifestler/aktif.json";

/** Kanarya çalıştırıcısının KENDİ saati: R3 M-5 yeniden denemesinin 60 sn beklemesi anında biter (bekçi kovalarının sanal saatleri ayrıdır). */
class AnindaSaat extends SabitSaat {
  override bekle(): Promise<void> {
    return Promise.resolve();
  }
}

let ortam: KaynakOrtami;
let sabit: SabitSaat;

beforeEach(async () => {
  ortam = await ortamiKur();
  ortam.yanitlayici = (i) => ARAMA(5, i.kaynak); // her kaynağın beklenen_en_az'ını (resmi_gazete: 2) aşar
  sabit = new AnindaSaat();
});
afterEach(() => ortamiBitir(ortam));

const manifestler = testManifestleri as never;
const calistir = () => kanaryaCalistir(env, { manifestler, saat: sabit });
const kanaryaIstekleri = () => ortam.istekler.filter((i) => i.islem === "kanarya");

describe("kanarya kova kuyruğundan geçer", () => {
  test("test_kanarya_kova_kuyrugundan_gecer", async () => {
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, calistir());

    // Beş aktif kaynağın beşi de kaynak çağırıcısına BOŞ gövdeli `kanarya` olarak gitti (sıra belirsiz: sıralı karşılaştırma).
    expect(
      kanaryaIstekleri()
        .map((i) => i.kaynak)
        .sort(),
    ).toEqual(["aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"]);
    expect(ortam.istekler).toHaveLength(5);
    for (const i of ortam.istekler) expect(i.govde).toEqual({});

    // Aynı kovadaki (cumhurbaskanligi: 1 istek / 3 sn, eşzamanlılık 1) iki kanarya sıraya girdi: çakışmadı ve aralarında ≥ 3 sn var.
    const ayniKova = ortam.istekler.filter((i) => i.kaynak === "mevzuat_gov" || i.kaynak === "resmi_gazete").map((i) => i.zaman).sort((a, b) => a - b);
    expect(ayniKova).toHaveLength(2);
    expect(ayniKova[1]! - ayniKova[0]!).toBeGreaterThanOrEqual(3000);
    expect(ortam.enFazlaEszamanli.get("cumhurbaskanligi")).toBe(1);

    // Sonuç bekçide de saklandı (kaynak_saglik ve federasyon oradan okur) ve döndürülenle aynı.
    for (const [kaynak, kova] of [["aym", "aym"], ["bedesten", "bedesten"], ["mevzuat_gov", "cumhurbaskanligi"], ["resmi_gazete", "cumhurbaskanligi"], ["yargitay", "yargitay"]] as const) {
      const durum = await (await bekciAl(ortam, kova)).durum();
      const saklanan = durum.son_kanarya[kaynak]!;
      expect(saklanan).toMatchObject({ kaynak, durum: "saglikli", toplam: 5 });
      expect({ ...sonuc[kaynak]!, zaman: "" }).toEqual({ ...saklanan, zaman: "" });
    }
  });

  test("kanarya açık devreye takılır: engellenen kovaya ikinci istek gitmez (aynı kovadaki iki kaynaktan biri 429 alır)", async () => {
    ortam.yanitlayici = (istek) => (istek.kaynak === "mevzuat_gov" || istek.kaynak === "resmi_gazete" ? hata("hiz_siniri", "429") : ARAMA(3, istek.kaynak));
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, calistir());

    // İlk giden istek devreyi açtı; kuyruktaki ikincisi kaynağa gönderilmeden aynı sebeple çözüldü.
    expect(ortam.istekler.filter((i) => i.kaynak === "mevzuat_gov" || i.kaynak === "resmi_gazete")).toHaveLength(1);
    expect(sonuc.mevzuat_gov).toMatchObject({ durum: "erisilemedi", toplam: null, sebep: "hiz_siniri" });
    expect(sonuc.resmi_gazete).toMatchObject({ durum: "erisilemedi", toplam: null, sebep: "hiz_siniri" });
    expect((await (await bekciAl(ortam, "cumhurbaskanligi")).durum()).devre).toBe("acik");
    // Diğer kovalar etkilenmez.
    for (const k of ["aym", "bedesten", "yargitay"]) expect(sonuc[k]).toMatchObject({ durum: "saglikli", toplam: 3 });
  });

  test("çağırıcı tr_isci_cevrimdisi dönerken hiçbir şey fırlatılmaz: bütün kaynaklar erisilemedi/tr_isci_cevrimdisi; devre açılmaz", async () => {
    ortam.yanitlayici = () => hata("tr_isci_cevrimdisi", "ag");
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, calistir());
    expect(Object.values(sonuc).map((s) => [s.durum, s.sebep])).toEqual(Array(5).fill(["erisilemedi", "tr_isci_cevrimdisi"]));
    expect((await (await bekciAl(ortam, "bedesten")).durum()).devre).toBe("kapali");
  });

  test("R3 M-5: geçici hata (zaman_asimi) bir kez yeniden denenir; saklanan son_kanarya düzelir, devre açılmaz", async () => {
    let aymSayac = 0;
    ortam.yanitlayici = (istek) => (istek.kaynak === "aym" && ++aymSayac === 1 ? hata("zaman_asimi", "islem_suresi") : ARAMA(5, istek.kaynak));
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, calistir());
    expect(sonuc.aym).toMatchObject({ durum: "saglikli", toplam: 5 });
    expect(ortam.istekler.filter((i) => i.kaynak === "aym")).toHaveLength(2);
    const durum = await (await bekciAl(ortam, "aym")).durum();
    expect(durum.son_kanarya.aym).toMatchObject({ durum: "saglikli" }); // ilk erisilemedi kaydının üzerine yazıldı: kaynak_saglik 24 saat boyunca yanlış göstermez
    expect(durum.devre).toBe("kapali");
  });

  test("N-3: gerçek bekçi kaynağın Retry-After'ını kanaryaya taşır: 503 + Retry-After 3600 yeniden denenmez (devre AÇMAYAN sebepte de)", async () => {
    ortam.yanitlayici = (istek) => (istek.kaynak === "aym" ? hata("http_503", null, 3600) : ARAMA(5, istek.kaynak));
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, calistir());
    expect(sonuc.aym).toMatchObject({ durum: "erisilemedi", sebep: "http_503" });
    expect(ortam.istekler.filter((i) => i.kaynak === "aym")).toHaveLength(1); // ikinci istek YOK
    expect((await (await bekciAl(ortam, "aym")).durum()).devre).toBe("kapali"); // 503 devre açmaz: yalnız yeniden deneme atlandı
  });

  test("N-3: Retry-After bildirmeyen 503 (ya da ≤ 60 sn) yine bir kez yeniden denenir", async () => {
    let aymSayac = 0;
    ortam.yanitlayici = (istek) => (istek.kaynak === "aym" && ++aymSayac === 1 ? hata("http_503", null, 45) : ARAMA(5, istek.kaynak));
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, calistir());
    expect(sonuc.aym).toMatchObject({ durum: "saglikli" });
    expect(ortam.istekler.filter((i) => i.kaynak === "aym")).toHaveLength(2);
  });

  test("N-3: Retry-After yalnız KANARYA sonucuna eklenir; normal çağrıların sonuç biçimi değişmez", async () => {
    ortam.yanitlayici = () => hata("http_503", null, 3600);
    await butunBekcileriHazirla(ortam);
    const stub = await bekciAl(ortam, "aym");
    const [normal] = await tamamlat(ortam, stub.cagir({ kaynak: "aym", islem: "ara", govde: { metin: "a" }, anahtar: await cagriAnahtari("aym", "ara", { metin: "a" }) }));
    expect(normal).toEqual({ tamam: false, sebep: "http_503" });
    expect(normal).not.toHaveProperty("retryAfterSn");
  });

  test("R3 M-5: devre açan hata (http_403) yeniden denenmez", async () => {
    ortam.yanitlayici = (istek) => (istek.kaynak === "aym" ? hata("http_403", "") : ARAMA(5, istek.kaynak));
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, calistir());
    expect(sonuc.aym).toMatchObject({ durum: "erisilemedi", sebep: "http_403" });
    expect(ortam.istekler.filter((i) => i.kaynak === "aym")).toHaveLength(1);
  });

  test("aktif olmayan kaynak için kaynak çağırıcısına istek gitmez", async () => {
    const kopya = structuredClone(testManifestleri) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kopya.kaynaklar.bedesten!.durum = "olculecek";
    await butunBekcileriHazirla(ortam);
    const [sonuc] = await tamamlat(ortam, kanaryaCalistir(env, { manifestler: kopya as never, saat: sabit }));
    expect(Object.keys(sonuc).sort()).toEqual(["aym", "mevzuat_gov", "resmi_gazete", "yargitay"]);
    expect(ortam.istekler.map((i) => i.kaynak)).not.toContain("bedesten");
  });
});

// C5: Bedesten kanaryası `ara` ve `getir` ile aynı jeton kovasından harcar. Kullanıcı yükü kovayı boşalttıysa bekçi kanaryayı kaynağa hiç göndermeden `jeton_yok` ile geri çevirir.
describe("jeton kovası boşken Bedesten kanaryası", () => {
  /** Yalnız Bedesten aktif: öbür kovaların zamanlayıcıları karışmasın. */
  const yalnizBedesten = (): never => {
    const kopya = structuredClone(testManifestleri) as unknown as { kaynaklar: Record<string, { durum: string }> };
    for (const [kaynak, m] of Object.entries(kopya.kaynaklar)) if (kaynak !== "bedesten") m.durum = "olculecek";
    return kopya as never;
  };
  type Stub = Awaited<ReturnType<typeof bekciAl>>;
  const ara = (stub: Stub, no: number) => stub.cagir({ kaynak: "bedesten", islem: "ara", govde: { phrase: `s${no}` }, anahtar: `ara-${no}` });

  /** `harcanan` jeton art arda harcanır (kova boşalır), sonra iki `ara` sıraya girer: üçüncü jeton 45 sn'den uzaktadır, kapı yeni jetonlu iş almaz. */
  async function kovayiBosalt(stub: Stub, harcanan: number): Promise<Promise<unknown>[]> {
    for (let i = 0; i < harcanan; i++) await tamamlat(ortam, ara(stub, i));
    const sirada = [ara(stub, 100), ara(stub, 101)];
    await stub.durum(); // sıralı RPC: ikisi de bekçiye ulaştı
    return sirada;
  }

  test("reddedilen kanarya 60 sn sonra yeniden denenir ve geçer; sıradaki işler ondan önce gider", async () => {
    const stub = await bekciAl(ortam, "bedesten");
    const kova = ortam.saatler.get("bedesten")!;
    const t0 = kova.now;
    const sirada = await kovayiBosalt(stub, 5);
    /** 60 sn'lik bekleme kovanın sanal saatinde geçer. */
    class KovaSaati extends SabitSaat {
      override async bekle(ms: number): Promise<void> {
        const hedef = kova.now + ms;
        await tamamlat(ortam, ...sirada);
        kova.now = hedef;
      }
    }
    const sonuc = await kanaryaCalistir(env, { manifestler: yalnizBedesten(), saat: new KovaSaati() });
    expect(sonuc.bedesten).toMatchObject({ durum: "saglikli", toplam: 5 });
    const { dolum_sn } = testManifestleri.kaynaklar.bedesten.hiz.jeton;
    expect(ortam.istekler.slice(5).map((i) => [i.islem, (i.zaman - t0) / 1000])).toEqual([
      ["ara", dolum_sn],
      ["ara", 2 * dolum_sn],
      ["kanarya", 14 + KANARYA_YENIDEN_DENEME_BEKLEME_MS / 1000],
    ]);
    expect((await stub.durum()).son_kanarya.bedesten).toMatchObject({ durum: "saglikli" });
  });

  test("iki deneme de reddedilirse kaynağa sorulmamıştır: saklanan son kanarya ve kaynak_saglik değişmez, yalnız günlük söyler", async () => {
    const stub = await bekciAl(ortam, "bedesten");
    await tamamlat(ortam, kanaryaCalistir(env, { manifestler: yalnizBedesten(), saat: sabit })); // önceki tur: sağlıklı, bir jeton harcadı
    const onceki = (await stub.durum()).son_kanarya;
    const sirada = await kovayiBosalt(stub, 4);
    const once = ortam.istekler.length;
    const satirlar: Record<string, unknown>[] = [];
    vi.spyOn(console, "log").mockImplementation((s: unknown) => void satirlar.push(JSON.parse(String(s)) as Record<string, unknown>));

    const sonuc = await kanaryaCalistir(env, { manifestler: yalnizBedesten(), saat: sabit }); // `AnindaSaat`: beklerken kovanın saati ilerlemez, yer açılmaz

    expect(sonuc.bedesten).toMatchObject({ durum: "erisilemedi", toplam: null, sebep: "hiz_siniri" });
    expect(satirlar).toMatchObject([{ kaynak: "bedesten", olay: "kanarya_erisilemedi", sebep: "hiz_siniri", neden: "jeton_yok", yeniden_deneme: true }]);
    expect(ortam.istekler).toHaveLength(once);
    expect((await stub.durum()).son_kanarya).toEqual(onceki);
    const saglik = await kaynakSaglikZarfi({ env, manifestler: yalnizBedesten(), saat: new SabitSaat(), arsiv: null }, { kaynak: "hepsi" });
    expect(saglik.sonuclar.find((s) => s.tip === "saglik" && s.kaynak === "bedesten")).toMatchObject({ saglik: "saglikli", son_kanarya: { durum: "saglikli" } });
    await tamamlat(ortam, ...sirada);
  });
});

describe("scheduled işleyicisi Worker'ın varsayılan dışa aktarımındadır", () => {
  test("fetch yanında scheduled var; kanarya ctx.waitUntil altında çalıştırılır", async () => {
    expect(typeof calisan.fetch).toBe("function");
    expect(typeof calisan.scheduled).toBe("function");

    // Paketli (gerçek) manifestler kullanılır: bekçileri sahte saatle hazırlamak, hangi kaynaklar `aktif` olursa olsun testin aynı biçimde bitmesini sağlar
    // (hiçbiri aktif değilse kaynak çağrısı yapılmaz; bunun doğrulanması `kanarya.test.ts`/`zamanlanmis.test.ts`'in işidir, burada iddia edilmez).
    await butunBekcileriHazirla(ortam, paketliManifestler);
    const ctx = createExecutionContext();
    const waitUntil = vi.spyOn(ctx, "waitUntil");
    await calisan.scheduled(createScheduledController({ scheduledTime: Date.UTC(2026, 11, 19, 6, 17, 0), cron: "17 6 * * *" }), env, ctx);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await tamamlat(ortam, waitOnExecutionContext(ctx));
  });
});
