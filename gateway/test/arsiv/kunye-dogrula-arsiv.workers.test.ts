// Arşivin `kunye_dogrula`ya bağlanması (Görev 12b; şerit E: E4): alıntısız atıfta arşivdeki birebir künye canlıya gitmeden yeter; canlı kaynak kanıt vermediğinde (ya da "yok" dediğinde) de
// arşivdeki künyeye bakılır. Workers çalışma zamanında, tamamen yerel.
//
// Burada SAHTE yalnız dışa açılan dikişler: bekçi (`ctx.bekci`; canlı kaynak çağrıları), gömme/Vectorize (`sahteBaglam`) ve zaman. D1 (sıcak, soğuk), KV (künye önbelleği) gerçek yerel (miniflare).
// Soğuk künye satırlarının R2 paketi YOKTUR: arşiv künye denetimi karar metni okumaz, okusaydı bu testlerde `arsiv_kolu_hata/…` çıkardı. Ağ yoktur (global `fetch` casusu bir güvencedir).
//
// Sözleşme (spec §6): arşivde bulunan künye `dogrulama_kaynagi: "arsiv"` ile `var` sayılır; arşivde BULUNMAMAK yokluk kanıtı DEĞİLDİR; `bulunamadi` yalnız canlı kaynağın kesin boş yanıtıyla verilir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kunyeDogrulaAraci } from "../../src/araclar/kunye-dogrula";
import { arsivdenKararKunyesi, arsivdenKararNoylaKunye, KUNYE_ARSIV_BUTCESI_MS, KUNYE_KOLU_UYARILARI } from "../../src/arsiv/kunye-kolu";
import { donemBasi } from "../../src/arsiv/kota";
import { daireNormal, korpusKunyesi } from "../../src/arsiv/soguk";
import { D1_OKUMA_TAHMINI_SOGUK_KUCUK, D1_OKUMA_TAVANI_AYLIK, type SogukKunye } from "../../src/arsiv/tipler";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { FederasyonBaglami } from "../../src/federasyon";
import { kunyeDogrula } from "../../src/kunye-dogrula";
import { KAYNAK_ARIZASI } from "../../src/kaynak/sabitler";
import type { CagriSonucu, DogrulamaSonucu, Sebep, Sonuc } from "../../src/tipler";
import { slug } from "../../src/tr-uri";
import { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { DB, ZAMAN, baglamEnv, hataliDb, karar, kanun, sahteBaglam, temizle, yazBelge } from "./sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;
const TCKN = "10000000146"; // sentetik, sağlama toplamı geçerli: maskelenmezse sızıntı olurdu

// --- düzen -----------------------------------------------------------------------------------------------------------------

type BekciKaydi = { kova: string; istek: CagriIstegi };
class SahteBekci {
  cagrilar: BekciKaydi[] = [];
  /** `kaynak/islem` → yanıt. Tanımsızsa boş (sağlıklı) arama sonucu. */
  yanitlar = new Map<string, (istek: CagriIstegi) => CagriSonucu>();
  yanit(kaynak: string, islem: string, y: CagriSonucu | ((istek: CagriIstegi) => CagriSonucu)): this {
    this.yanitlar.set(`${kaynak}/${islem}`, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kova, istek });
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`);
      return y === undefined ? arama([]) : y(istek);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
  });
  kaynaga(kaynak: string, islem?: string): CagriIstegi[] {
    return this.cagrilar.map((c) => c.istek).filter((i) => i.kaynak === kaynak && (islem === undefined || i.islem === islem));
  }
}
const arama = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => ({ tamam: false, sebep, ...(ayrinti === undefined ? {} : { ayrinti }) });

/** Canlı kaynaklar düşük: kunyeCoz'un iki parçası (Bedesten + Yargıtay REST) da erişilemedi. */
const canliDusuk = (sebep: Sebep = "baglanti_kesildi"): SahteBekci => new SahteBekci().yanit("bedesten", "ara", hata(sebep)).yanit("yargitay", "ara", hata(sebep));

let beklenmeyen: string[];
const bekleyenler: Promise<unknown>[] = [];
const ab = sahteBaglam();

/** Künye önbelleği (KV) testler arasında kalıcıdır: canlı künye bulan bir test sonrakilerin "canlı düşük" varsayımını bozar. */
async function kvTemizle(): Promise<void> {
  for (let imlec: string | undefined; ; ) {
    const sayfa = await env.KUNYE_KV.list(imlec === undefined ? {} : { cursor: imlec });
    await Promise.all(sayfa.keys.map((k) => env.KUNYE_KV.delete(k.name)));
    if (sayfa.list_complete) return;
    imlec = sayfa.cursor;
  }
}

beforeEach(async () => {
  beklenmeyen = [];
  await temizle();
  await kvTemizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url;
    beklenmeyen.push(new URL(adres).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});

afterEach(async () => {
  await Promise.all(bekleyenler.splice(0));
  vi.restoreAllMocks();
  expect(beklenmeyen).toEqual([]);
});

/** Üretimdeki gibi: gerçek `env`, sahte bekçi, sahte saat dikişi (50 sn zamanlayıcı kurulmaz), `arkaPlan` sözleri toplanır. */
function baglam(bekci: SahteBekci, ek: Partial<FederasyonBaglami> = {}): FederasyonBaglami {
  return {
    env,
    manifestler: aktifJson,
    bekci: bekci.ucu,
    saat: { simdi: () => Date.now(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    arsiv: ab,
    ...ek,
  };
}

const sonuc = (z: Zarf, i = 0): DogrulamaSonucu => {
  const s = z.sonuclar[i];
  if (s === undefined || s.tip !== "dogrulama") throw new Error("dogrulama sonucu bekleniyordu");
  return s;
};
const gecerli = (z: Zarf): Zarf => Zarf.parse(z);
const notlar = (z: Zarf): string[] => z.sorgu_yorumu?.notlar ?? [];
const arsivDurumu = (z: Zarf) => z.kaynaklar_durumu.find((k) => k.kaynak === "arsiv");

const YARGITAY = { tur: "karar" as const, mahkeme: "Yargıtay" as const, daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880" };
const DANISTAY = { tur: "karar" as const, mahkeme: "Danıştay" as const, daire: "6. Daire", esas_no: "2024/1500", karar_no: "2025/300" };

let sayac = 0;
/** Soğuk künye dizinine bir satır ekler (R2 paketi YOK: künye denetimi metin okumaz). */
async function sogukSatiri(ozel: Partial<SogukKunye> = {}): Promise<SogukKunye> {
  const k: SogukKunye = {
    corpus_id: `yargitay:${9000 + ++sayac}`,
    source: "yargitay",
    daire: "9. Hukuk Dairesi",
    esas_no: "2024/512",
    karar_no: "2025/880",
    karar_tarihi: "2025-06-03",
    metin_uzunlugu: 100,
    maskeli_sayisi: 0,
    paket: "yok-paket",
    ofset: 0,
    uzunluk: 10,
    raw_sha256: "a".repeat(64),
    ...ozel,
  };
  await SOGUK.prepare(
    `INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
  )
    .bind(k.corpus_id, k.source, k.daire, daireNormal(k.daire), k.esas_no, k.karar_no, k.karar_tarihi, k.metin_uzunlugu, k.maskeli_sayisi, k.paket, k.ofset, k.uzunluk, k.raw_sha256)
    .run();
  return k;
}

/** Sıcak arşivdeki karar belgesi (anahtar: `tr://yargitay/9-hukuk-dairesi/2024-512/2025-880`). */
const sicakKarar = (ozel: Record<string, unknown> = {}) => karar({ kimlik: "yargitay:S1", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://ornek.test/karar/s1", ...ozel });

// --- brief testleri --------------------------------------------------------------------------------------------------------

describe("kunye_dogrula arşiv künye denetimi (Görev 12b)", () => {
  test("kunye_dogrula_arsivde_yok_kanit_degil: canlı erişilemez ve arşivde yoksa var 'bilinmiyor' olur, bulunamadi olmaz", async () => {
    const bekci = canliDusuk();
    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [YARGITAY] }));

    const s = sonuc(z);
    expect([s.var, s.kunye_eslesir, s.alinti_eslesir, s.hata_kodu]).toEqual(["bilinmiyor", "bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"]);
    expect(s.hata_kodu).not.toBe("bulunamadi");
    expect(s.dogrulama_kaynagi).toBeUndefined(); // arşivden olumlu bulgu yok
    expect(arsivDurumu(z)).toEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: null }); // arşive bakıldı, bir şey öğrenilmedi
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(notlar(z).join("\n")).toContain("arşivde de künye bulunamadı: arşiv yokluk kanıtı değildir");

    // Arşivde AYNI esas başka bir karar numarasıyla (sıcak) ve başka bir dairede AYNI numaralarla (soğuk) kayıtlı: bunlar atfın kaydı değildir, yine de yokluk kanıtı olmaz.
    await yazBelge(ab, sicakKarar({ kimlik: "yargitay:S2", karar_no: "2025/881" }), "Başka karar.");
    await sogukSatiri({ daire: "3. Hukuk Dairesi" });
    const z2 = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [YARGITAY] }));
    expect([sonuc(z2).var, sonuc(z2).hata_kodu, sonuc(z2).dogrulama_kaynagi]).toEqual(["bilinmiyor", "kaynak_erisilemedi", undefined]);
  });

  // 27 Aralık 2026 canlı denemesi: Bedesten 200 koduyla kendi servis arızasını verdi. Arşivdeki karar vardır; arşivde olmayana «yok» denmez, nedeni söylenir.
  test("kaynak_arizasinda_arsivdeki_var_olmayan_bilinmiyor", async () => {
    await sogukSatiri();
    const YOK = { ...YARGITAY, esas_no: "2024/513", karar_no: "2025/881" };
    const bekci = new SahteBekci();
    for (const islem of ["ara", "getir", "mevzuat_ara", "mevzuat_metni"]) bekci.yanit("bedesten", islem, hata("http_503", KAYNAK_ARIZASI)).yanit("yargitay", islem, hata("baglanti_kesildi"));
    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [YARGITAY, YOK, { ...YARGITAY, alinti: "sentetik alıntı sözü" }, { tur: "kanun", no: "6098", madde: "49" }, { tur: "kanun", no: "4857", madde: "20" }] }));
    expect([0, 1, 2, 3].map((i) => [sonuc(z, i).var, sonuc(z, i).dogrulama_kaynagi ?? null])).toEqual([[true, "arsiv"], ["bilinmiyor", null], [true, "arsiv"], ["bilinmiyor", null]]);
    expect([1, 3].map((i) => sonuc(z, i).hata_kodu)).toEqual(["kaynak_erisilemedi", "kaynak_erisilemedi"]);
    expect(z.kaynaklar_durumu.find((k) => k.kaynak === "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "http_503" });
    expect(notlar(z).filter((n) => n.includes("kaynağın kendi sunucusu hata veriyor, sizin sorgunuzla ilgisi yok"))).toHaveLength(1);
  });

  test("kunye_dogrula_soguk_bulur: soğuk künye dizininde bulunan künye dogrulama_kaynagi 'arsiv' ile var sayılır (Uclu'da 'evet' yok: true)", async () => {
    await sogukSatiri();
    const bekci = canliDusuk();

    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [YARGITAY] }));

    const s = sonuc(z);
    expect(s).toMatchObject({ var: true, kunye_eslesir: true, alinti_eslesir: "bilinmiyor", hata_kodu: null, dogrulama_kaynagi: "arsiv", yururlukte: "bilinmiyor" });
    expect(typeof s.resmi_link).toBe("string");
    expect(s.resmi_link).not.toBe("");
    expect(arsivDurumu(z)).toEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: null });
    expect(z.kaynak.split(",")).toContain("arsiv");
    expect(z.durum).toBe("sonuc_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat"); // canlı kaynakla doğrulanmadı
    expect(notlar(z).join("\n")).toMatch(/künye arşivde kayıtlı \(arsiv_soguk\); canlı kaynağa sorulmadı/); // E4: birebir künye canlıya gitmeden yeter
    expect(bekci.cagrilar).toEqual([]);
    expect(z.uyari).not.toContain("bayat_veri"); // karar künyesi "bayat" değildir
    expect(JSON.stringify(z)).not.toContain(TCKN);
  });

  test("sıcak arşivde bulunan künye de arsiv sayılır; alınma zamanı notta, alıntı ASLA arşiv metniyle doğrulanmaz", async () => {
    // Arşivdeki metin (maskeli) alıntıyı İÇERİYOR; canlı kaynak düşük. Yine de alinti_eslesir true olmaz (arşiv metni bu yolda okunmaz) ve false da olmaz.
    await yazBelge(ab, sicakKarar(), `Kira bedelinin tespiti davasında temyiz isteminin reddine karar verildi. Davalı ${TCKN}.`);
    const bekci = canliDusuk();

    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [{ ...YARGITAY, alinti: "temyiz isteminin reddine" }] }));

    const s = sonuc(z);
    expect(s).toMatchObject({ var: true, kunye_eslesir: true, dogrulama_kaynagi: "arsiv", alinti_eslesir: "bilinmiyor", hata_kodu: "metin_erisilemedi" });
    expect(notlar(z).join("\n")).toContain(`künye arşivde kayıtlı (arsiv_sicak, alınma zamanı ${ZAMAN})`);
    expect(notlar(z).join("\n")).toContain("alıntı denetlenemedi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    // canlı yol arşivsiz: kararGetir arşivden metin sunmadı, canlı getir da denenemedi (künye çözülemedi)
    expect(JSON.stringify(z)).not.toContain(TCKN);
    expect(JSON.stringify(z)).not.toContain("[TCKN]");

    // Alıntı arşiv metninde YOK: yine false değil (arşiv metni kesin olumsuz bulgu kaynağı olamaz).
    const z2 = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [{ ...YARGITAY, alinti: "bu cümle metinde hiç yok" }] }));
    expect([sonuc(z2).alinti_eslesir, sonuc(z2).hata_kodu]).toEqual(["bilinmiyor", "metin_erisilemedi"]);
    expect(z2.uyari).not.toContain("olumsuz_bulgu_var");

    // Art arda üç sözcüğü olmayan alıntı metin alınsa da denetlenmezdi: hata kodu yok, not kaç sözcük gerektiğini söyler.
    for (const [alinti, istenen] of [
      ["temyiz isteminin", "en az üç sözcük yazın"],
      ["temyiz … isteminin … reddine", "en az bir parçada art arda üç sözcük yazın"],
    ] as const) {
      const z3 = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [{ ...YARGITAY, alinti }] }));
      expect(sonuc(z3), alinti).toMatchObject({ var: true, dogrulama_kaynagi: "arsiv", alinti_eslesir: "bilinmiyor", hata_kodu: null });
      expect(notlar(z3).join("\n"), alinti).toContain(`alıntı denetlenmedi: ${istenen}`);
      expect(notlar(z3).join("\n"), alinti).not.toContain("alıntı denetlenemedi");
    }
  });

  test("canlı 'yok' (sağlıklı boş) ama arşivde künye var: arşivin olumlu bulgusu kazanır, çelişki notta yazılır, bulunamadi verilmez", async () => {
    await sogukSatiri({ source: "danistay", daire: "6. Daire", esas_no: "2024/1500", karar_no: "2025/300" });
    const bekci = new SahteBekci(); // bedesten sağlıklı boş döner → canlı "yok"

    // Tarih arşivdekinden farklı: birebir eşleşme değil, canlıya gidilir (E4)
    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [{ ...DANISTAY, tarih: "2025-06-04" }] }));

    expect(bekci.kaynaga("bedesten", "ara")).toHaveLength(1);
    const s = sonuc(z);
    expect(s).toMatchObject({ var: true, kunye_eslesir: "bilinmiyor", dogrulama_kaynagi: "arsiv", hata_kodu: null });
    expect(notlar(z).join("\n")).toContain("canlı kaynak kayıt bulamadı (canlı dizin eksik olabilir)");
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("canlı 'yok' ve arşivde de yok: bulunamadi yalnız canlının kesin boş yanıtından gelir; dogrulama_kaynagi yok; Danıştay'da var:false olmaz (E3)", async () => {
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [YARGITAY, DANISTAY] }));

    expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu, sonuc(z, i).dogrulama_kaynagi])).toEqual([
      [false, "bulunamadi", undefined],
      ["bilinmiyor", "bulunamadi", undefined],
    ]);
    expect(arsivDurumu(z)?.durum).toBe("tamam");
    expect(z.uyari).toContain("olumsuz_bulgu_var");
  });

  test("N-2, I-8: okuma kotası dolu: zarf arsiv_kolu_atlandi/okuma_kotasi ve 'bakılamadı' notu taşır; 'arşivde de künye bulunamadı' DENMEZ; canlının «yok»u kesinleşmez", async () => {
    await sogukSatiri(); // kayıt soğukta VAR ama kota yüzünden aranamaz: "bulunamadı" yanlış olurdu
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", ab.saat()), D1_OKUMA_TAVANI_AYLIK).run();
    const dusuk = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [YARGITAY] }));
    expect([sonuc(dusuk).var, sonuc(dusuk).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    const bos = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [{ ...YARGITAY, karar_no: "2025/881" }] }));
    expect([sonuc(bos).var, sonuc(bos).hata_kodu]).toEqual(["bilinmiyor", "bulunamadi"]);
    expect(bos.uyari).not.toContain("olumsuz_bulgu_var");
    for (const z of [dusuk, bos]) {
      expect(z.uyari).toContain("arsiv_kolu_atlandi/okuma_kotasi");
      expect(z.uyari.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(false);
      expect(notlar(z).join("\n")).toContain("arşive bakılamadı (aylık okuma kotası dolu), karar orada olabilir");
      expect(notlar(z).join("\n")).not.toContain("arşivde de künye bulunamadı");
      expect(arsivDurumu(z)?.durum).toBe("tamam"); // atlama kaynak hatası değildir (karar_ara ile aynı kural)
    }
  });

  test("I-8: canlı 'yok' ve arşiv D1 hatası: karar arşivde olabilir, «yok» kesinleşmez (bilinmiyor + bulunamadi); hata uyarı + kaynaklar_durumu olur", async () => {
    const { db } = hataliDb(DB, /FROM belge WHERE kimlik/i);
    const bozuk = sahteBaglam({ env: baglamEnv(db) });

    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv: bozuk }), { atiflar: [YARGITAY] }));

    expect([sonuc(z).var, sonuc(z).hata_kodu, sonuc(z).dogrulama_kaynagi]).toEqual(["bilinmiyor", "bulunamadi", undefined]);
    expect(notlar(z)).toContain('atif_1: kaynağa bakıldı, bu daire ve esas/karar numarasıyla kayıt yok; arşive bakılamadı, karar orada olabilir (yeniden sorun), bu yüzden "yok" denmedi; yayımlanmamış karar olabilir; kaynağını göstermeden kullanmayın');
    expect(z.uyari).toEqual(["arsiv_kolu_hata/beklenmeyen"]);
    expect(arsivDurumu(z)).toEqual({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi", toplam: null });
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(JSON.stringify(z)).not.toContain("sahte_d1_hatasi"); // hata iletisi yanıta sızmaz
  });

  test("M-21: iki eksik birlikteyse not ikisini de söyler: kaynağın tam içermediği yıl ve bakılamayan arşiv", async () => {
    const bozuk = sahteBaglam({ env: baglamEnv(hataliDb(DB, /FROM belge WHERE kimlik/i).db) });
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv: bozuk }), { atiflar: [{ ...YARGITAY, esas_no: "2011/512", karar_no: "2012/880" }] }));
    expect([sonuc(z).var, sonuc(z).hata_kodu]).toEqual(["bilinmiyor", "bulunamadi"]);
    expect(notlar(z)).toContain(
      'atif_1: kaynağa bakıldı, bu daire ve esas/karar numarasıyla kayıt yok; kaynak 2013 öncesi Yargıtay kararlarını tam içermiyor; arşive bakılamadı, karar orada olabilir (yeniden sorun), bu yüzden "yok" denmedi; yayımlanmamış karar olabilir; kaynağını göstermeden kullanmayın',
    );
  });

  test("I-8: arşivde duran kaydın künyesi sıcakta okunamıyor ya da soğukta kurulamıyorsa «yok» denmez; not kaydı söyler, yeniden sormayı önermez; kalan atıflar yine önce arşivde aranır", async () => {
    const OBUR = { esas_no: "2024/513", karar_no: "2025/881" }; // esas da farklı: aynı esasın canlı araması paylaşılır, ikinci istek görünmezdi
    for (const katman of ["sıcak", "soğuk"] as const) {
      await temizle();
      await SOGUK.prepare("DELETE FROM kunye").run();
      if (katman === "sıcak") {
        await yazBelge(ab, sicakKarar(), "Sıcak karar.");
        await DB.prepare("UPDATE belge SET kunye_json = '{bozuk' WHERE kimlik = 'tr://yargitay/9-hukuk-dairesi/2024-512/2025-880'").run();
      } else {
        await sogukSatiri();
        await SOGUK.prepare("UPDATE kunye SET corpus_id = NULL").run(); // satır atıfla eşleşir, kimliksiz künye kurulamaz
      }
      await sogukSatiri(OBUR);
      const bekci = new SahteBekci(); // canlı sağlıklı ve boş

      const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [YARGITAY, { ...YARGITAY, ...OBUR }] }));

      expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu, sonuc(z, i).dogrulama_kaynagi]), katman).toEqual([
        ["bilinmiyor", "bulunamadi", undefined],
        [true, null, "arsiv"],
      ]);
      expect(notlar(z), katman).toContain('atif_1: kaynağa bakıldı, bu daire ve esas/karar numarasıyla kayıt yok; arşivde bu numarayla kayıt var ama künyesi okunamadı, bu yüzden "yok" denmedi; yayımlanmamış karar olabilir; kaynağını göstermeden kullanmayın');
      expect(z.uyari, katman).toEqual(["arsiv_kolu_hata/kunye"]);
      expect(bekci.kaynaga("bedesten", "ara"), katman).toHaveLength(1); // ikinci atıf canlıya gitmedi
    }
  });

  test("M-23: arşivdeki kaydın künyesi okunamıyorken canlı, aynı esasın başka kararını bulursa «uyuşmuyor» kesinleşmez; kararın kendisini bulursa sonuç arşivsizle aynıdır, uyarı yazılmaz", async () => {
    await yazBelge(ab, sicakKarar(), "Sıcak karar.");
    await yazBelge(ab, sicakKarar({ kimlik: "yargitay:S2", karar_no: "2025/883" }), "Aynı esasın öbür kararı.");
    await DB.prepare("UPDATE belge SET kunye_json = '{bozuk'").run();

    const baska = gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [{ ...YARGITAY, karar_no: "2025/883" }] })); // canlı bu esasta yalnız 2025/880'i taşır
    expect([sonuc(baska).var, sonuc(baska).kunye_eslesir, sonuc(baska).hata_kodu, sonuc(baska).resmi_link]).toEqual(["bilinmiyor", "bilinmiyor", null, null]);
    expect(notlar(baska)).toContain(
      'atif_1: canlı kaynakta aynı esas no ve daireyle yalnız başka karar var (atıf karar_no 2025/883; kayıtlı karar_no: 2025/880 (2025-06-03)); arşivde bu numarayla kayıt var ama künyesi okunamadı, bu yüzden "uyuşmuyor" denmedi',
    );
    expect(baska.uyari).toEqual(["arsiv_kolu_hata/kunye"]);

    const kendisi = gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [YARGITAY] }));
    expect([sonuc(kendisi).var, sonuc(kendisi).hata_kodu, sonuc(kendisi).dogrulama_kaynagi]).toEqual([true, null, undefined]);
    expect([kendisi.uyari, arsivDurumu(kendisi)]).toEqual([[], undefined]);
  });

  test("«bilinen daire» diyen ad ile adresi ve arşiv anahtarını kuran ad aynıdır: boş arşivde bilinen sayılan her yazım («9. Hukuk Dairesi Başkanlığı») arşivdeki kararı sıcakta da soğukta da bulur", async () => {
    const ADLAR = [
      ["Yargıtay", "9. Hukuk Dairesi", "9. HD", "Dokuzuncu Hukuk Dairesi"],
      ["Yargıtay", "15. Ceza Dairesi", "15 CD", "On Beşinci Ceza Dairesi"],
      ["Yargıtay", "Hukuk Genel Kurulu", "HGK"],
      ["Yargıtay", "Ceza Genel Kurulu", "Y.C.G.K."],
      ["Danıştay", "6. Daire", "6. Dairesi", "Altıncı Daire"],
      ["Danıştay", "İdare Dava Daireleri Kurulu", "İDDK"],
    ] as const;
    const SUSLER = [(ad: string) => ad, (ad: string, m: string) => `${m} ${ad}`, (ad: string) => `(Kapatılan) ${ad}`, (ad: string) => slug(ad)];
    const kararlar = ADLAR.map(([mahkeme, daire], i) => ({ mahkeme, daire, source: mahkeme === "Yargıtay" ? "yargitay" : "danistay", karar_no: `2025/${880 + i}` }) as const);
    const atiflar = ADLAR.flatMap(([mahkeme, ...adlar], i) =>
      adlar.flatMap((x) => SUSLER.flatMap((s) => [s(x, mahkeme), `${s(x, mahkeme)} Başkanlığı`, `${s(x, mahkeme)} BAŞKANLIĞI `])).map((daire) => ({ ...YARGITAY, mahkeme, daire, karar_no: kararlar[i]!.karar_no })),
    );
    const sor = async (): Promise<DogrulamaSonucu[]> => {
      const hepsi: DogrulamaSonucu[] = [];
      for (let i = 0; i < atiflar.length; i += 20) {
        const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: atiflar.slice(i, i + 20) })); // canlı sağlıklı ve boş
        hepsi.push(...atiflar.slice(i, i + 20).map((_, j) => sonuc(z, j)));
      }
      return hepsi;
    };
    const bos = await sor();
    const bilinen = bos.flatMap((s, i) => (s.hata_kodu === "bulunamadi" ? [i] : [])); // tanınmayan ad `eslesme_belirsiz` alır, hata kodu taşımaz (I-7)
    expect(bilinen.length).toBeGreaterThan(90);
    expect(bilinen.map((i) => atiflar[i]!.daire)).toEqual(expect.arrayContaining(["9. Hukuk Dairesi Başkanlığı", "Yargıtay 15. Ceza Dairesi Başkanlığı", "HGK Başkanlığı", "9-hukuk-dairesi", "Danıştay 6. Dairesi", "Danıştay 6. Daire Başkanlığı", "İDDK"]));
    const bulunmayan = (hepsi: DogrulamaSonucu[]) => bilinen.filter((i) => hepsi[i]!.var !== true || hepsi[i]!.dogrulama_kaynagi !== "arsiv").map((i) => atiflar[i]!.daire);

    for (const { source, daire, karar_no } of kararlar) await sogukSatiri({ source, daire, karar_no });
    expect(bulunmayan(await sor()), "soğuk").toEqual([]);
    await SOGUK.prepare("DELETE FROM kunye").run();
    for (const [i, { source, mahkeme, daire, karar_no }] of kararlar.entries()) {
      await yazBelge(ab, sicakKarar({ kaynak: source, kimlik: `${source}:Y${i}`, tur: mahkeme === "Yargıtay" ? "YARGITAY" : "DANISTAYKARAR", mahkeme, daire, karar_no }), `Karar ${i}.`);
    }
    expect(bulunmayan(await sor()), "sıcak").toEqual([]);
  });

  describe("K2 (tur 4): Danıştay kararı arşivde hangi etiketle durursa dursun bulunur", () => {
    const [KISA, UZUN] = ["15. Daire", "Danıştay 15. Daire Başkanlığı"];
    const sogugaYaz = (daire: string, ozel: Partial<SogukKunye> = {}) => sogukSatiri({ source: "danistay", daire, esas_no: DANISTAY.esas_no, karar_no: DANISTAY.karar_no, ...ozel });
    const sicagaYaz = (daire: string, ozel: Record<string, unknown> = {}) =>
      yazBelge(ab, sicakKarar({ kaynak: "danistay", kimlik: `danistay:D${++sayac}`, tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire, esas_no: DANISTAY.esas_no, karar_no: DANISTAY.karar_no, ...ozel }), `Karar ${sayac}.`);
    const bosalt = async () => {
      await temizle();
      await SOGUK.prepare("DELETE FROM kunye").run();
    };
    const sor = async (daire: string, arsiv = ab) => {
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv }), { atiflar: [{ ...DANISTAY, daire }] })); // canlı sağlıklı ve boş
      return [sonuc(z).var, sonuc(z).kunye_eslesir, sonuc(z).hata_kodu, sonuc(z).dogrulama_kaynagi];
    };
    const BULUNDU = [true, true, null, "arsiv"];

    test("atıftaki yazım ile kaydın etiketi farklı olsa da sıcakta ve soğukta; daireler ve kurullar", async () => {
      for (const [etiketler, yazimlar] of [
        [[KISA, UZUN], [KISA, UZUN, "Danıştay 15. D.", "On Beşinci Daire"]],
        [["İdare Dava Daireleri Kurulu", "DANIŞTAY İDARİ DAVA DAİRELERİ KURULU"], ["İDDK", "İdari Dava Daireleri Kurulu", "DANIŞTAY İDARİ DAVA DAİRELERİ KURULU"]],
        [["Vergi Dava Daireleri Kurulu", "DANIŞTAY VERGİ DAVA DAİRELERİ KURULU"], ["VDDK", "Danıştay Vergi Dava Daireleri Kurulu"]],
      ] as const) {
        for (const etiket of etiketler) {
          for (const [katman, yaz] of [["soğuk", sogugaYaz], ["sıcak", sicagaYaz]] as const) {
            await bosalt();
            await yaz(etiket);
            for (const yazim of yazimlar) expect(await sor(yazim), `${katman}: ${etiket} / ${yazim}`).toEqual(BULUNDU);
          }
        }
      }
    });

    test("aynı karar iki etiketle de duruyorsa tek karardır; tarihleri farklıysa hangisi olduğu belirsizdir (sıcak ve soğuk)", async () => {
      for (const [katman, yaz] of [["soğuk", sogugaYaz], ["sıcak", sicagaYaz]] as const) {
        await bosalt();
        for (const etiket of [KISA, UZUN]) await yaz(etiket);
        expect(await sor(KISA), katman).toEqual(BULUNDU);
        await bosalt();
        await yaz(KISA);
        await yaz(UZUN, { karar_tarihi: "2025-07-09" });
        expect(await sor(KISA), katman).toEqual(["bilinmiyor", "bilinmiyor", null, undefined]);
      }
    });

    test("iki etiketle de duran kararda atfın kendi adresindeki kayıt esastır (bağlantı onundur)", async () => {
      // Kurulda öbür adres veritabanı sırasında önde gelir: «danistay-idari-…» < «idare-…».
      await sicagaYaz("DANIŞTAY İDARİ DAVA DAİRELERİ KURULU", { resmi_link: "https://ornek.test/karar/obur" });
      await sicagaYaz("İdare Dava Daireleri Kurulu", { resmi_link: "https://ornek.test/karar/kendi" });
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [{ ...DANISTAY, daire: "İDDK" }] }));
      expect([sonuc(z).var, sonuc(z).resmi_link]).toEqual([true, "https://ornek.test/karar/kendi"]);
    });

    test("M-5 (düzeltme 1): kurumu ile dairesi çelişen atıf arşivde sahte arıza üretmez", async () => {
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [{ ...YARGITAY, daire: "6. Dairesi" }] }));
      expect(sonuc(z).var).toBe("bilinmiyor");
      expect(z.uyari.filter((u) => u.startsWith("arsiv_"))).toEqual([]);
      expect(arsivDurumu(z)).toMatchObject({ durum: "tamam" });
    });

    test("sıcaktaki kaydın birinin künyesi bozuksa öbür etiketli kayıt kullanılır", async () => {
      await sicagaYaz(KISA);
      await sicagaYaz(UZUN);
      await DB.prepare("UPDATE belge SET kunye_json = '{bozuk' WHERE kimlik LIKE 'tr://danistay/15-daire/%'").run();
      expect(await sor(KISA)).toEqual(BULUNDU);
    });

    test("ek sorgu atılmaz: iki etiket tek sıcak ve tek soğuk sorguda aranır; Yargıtay'da sorgular tek anahtarlı kalır", async () => {
      for (const [atif, kosullar] of [
        [DANISTAY, [/WHERE kimlik IN \(\?1, \?2\)/, /WHERE daire_normal IN \(\?1, \?2\)/]],
        [YARGITAY, [/WHERE kimlik = \?1/, /WHERE daire_normal = \?1/]],
      ] as const) {
        const { arsiv, sorgular } = sayanArsiv();
        await kunyeDogrula(baglam(new SahteBekci(), { arsiv }), { atiflar: [atif] });
        const okunan = sorgular.filter((m) => /FROM (?:belge|kunye) /.test(m) && !/kunye_daire_karar/.test(m)); // karar numarasının sahibi ayrı sorudur (E1, tur 5)
        expect(okunan, atif.mahkeme).toEqual(kosullar.map((k) => expect.stringMatching(k)));
      }
    });
  });

  test("canlı erişilemez ve arşiv D1 hatası: sonuç arşivsizle aynı (bilinmiyor + kaynak_erisilemedi), hata uyarısı eklenir", async () => {
    const { db } = hataliDb(DB, /FROM belge WHERE kimlik/i);
    const z = gecerli(await kunyeDogrula(baglam(canliDusuk(), { arsiv: sahteBaglam({ env: baglamEnv(db) }) }), { atiflar: [YARGITAY] }));

    expect([sonuc(z).var, sonuc(z).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    expect(z.uyari).toContain("arsiv_kolu_hata/beklenmeyen");
    expect(arsivDurumu(z)?.durum).toBe("erisilemedi");
  });

  test("arşiv kapalı (arsiv: null): davranış değişmez; arşivde künye olsa bile sorulmaz", async () => {
    await sogukSatiri();
    await yazBelge(ab, sicakKarar(), "Sıcak karar.");

    const z = gecerli(await kunyeDogrula(baglam(canliDusuk(), { arsiv: null }), { atiflar: [YARGITAY] }));

    expect([sonuc(z).var, sonuc(z).hata_kodu, sonuc(z).dogrulama_kaynagi]).toEqual(["bilinmiyor", "kaynak_erisilemedi", undefined]);
    expect(arsivDurumu(z)).toBeUndefined();
    expect(z.kaynak.split(",")).not.toContain("arsiv");
  });

  test("arşivde yok, canlı künyeyi buldu: sonuç arşivsizle aynı (kaynaklar_durumu'nda arsiv yok, dogrulama_kaynagi yok, ipucu auto_proceed)", async () => {
    const bekci = canliBulur();

    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [YARGITAY] }));

    expect(sonuc(z)).toMatchObject({ var: true, kunye_eslesir: true, hata_kodu: null });
    expect(sonuc(z).dogrulama_kaynagi).toBeUndefined();
    expect(arsivDurumu(z)).toBeUndefined();
    expect(z.agent_action_hint).toBe("auto_proceed");
  });

  test("arşivdeki künyenin tarihi atıftakinden farklı: kunye_eslesir false DEĞİL 'bilinmiyor' olur (arşiv künyesiyle kesin olumsuz bulgu yok)", async () => {
    await sogukSatiri({ karar_tarihi: "2025-06-03" });

    const z = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [{ ...YARGITAY, tarih: "2025-06-04" }] }));

    const s = sonuc(z);
    expect([s.var, s.kunye_eslesir, s.hata_kodu, s.dogrulama_kaynagi]).toEqual([true, "bilinmiyor", null, "arsiv"]);
    expect(notlar(z).join("\n")).toContain("arşivdeki künye atıfla tam uyuşmuyor");
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");

    // tarih tutuyorsa true
    const z2 = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [{ ...YARGITAY, tarih: "2025-06-03" }] }));
    expect([sonuc(z2).var, sonuc(z2).kunye_eslesir]).toEqual([true, true]);
  });

  test("soğukta aynı künyeyle birbirinden farklı iki kayıt: belirsiz, olumlu kanıt sayılmaz ve yokluk da denmez", async () => {
    await sogukSatiri({ karar_tarihi: "2025-06-03" });
    await sogukSatiri({ karar_tarihi: "2025-07-09" });

    const z = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [YARGITAY] }));

    expect([sonuc(z).var, sonuc(z).hata_kodu, sonuc(z).dogrulama_kaynagi]).toEqual(["bilinmiyor", "kaynak_erisilemedi", undefined]);
    expect(notlar(z).join("\n")).toContain("birbirinden farklı birden fazla künye var");

    // aynı tarihli tekrarlar tek kayıttır
    await SOGUK.prepare("DELETE FROM kunye").run();
    await sogukSatiri();
    await sogukSatiri();
    const z2 = gecerli(await kunyeDogrula(baglam(canliDusuk()), { atiflar: [YARGITAY] }));
    expect([sonuc(z2).var, sonuc(z2).dogrulama_kaynagi]).toEqual([true, "arsiv"]);
  });

  test("M-3 canlı 'yok' ama arşivde birbirinden farklı ≥2 künye (varlık belirtisi, hangisi belirsiz): var:false/bulunamadi DEĞİL 'bilinmiyor' + eslesme_belirsiz", async () => {
    await sogukSatiri({ source: "danistay", daire: "6. Daire", esas_no: "2024/1500", karar_no: "2025/300", karar_tarihi: "2025-06-03" });
    await sogukSatiri({ source: "danistay", daire: "6. Daire", esas_no: "2024/1500", karar_no: "2025/300", karar_tarihi: "2025-07-09" });

    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [DANISTAY] })); // bedesten sağlıklı boş → canlı "yok"

    const s = sonuc(z);
    expect([s.var, s.hata_kodu, s.dogrulama_kaynagi]).toEqual(["bilinmiyor", null, undefined]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(notlar(z).join("\n")).toContain("birbirinden farklı birden fazla künye var");
  });

  test("kanun atfı arşive sorulmaz (bilinçli kapsam): canlı düşükken sıcak arşivde kanun olsa bile sonuç arşivsizle aynı", async () => {
    await yazBelge(ab, kanun("6098"), "MADDE 1 – Kira sözleşmesi.\nMADDE 2 – Kiracı.");
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", hata("baglanti_kesildi"));

    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [{ tur: "kanun", no: "6098", madde: "1" }] }));

    expect([sonuc(z).var, sonuc(z).hata_kodu, sonuc(z).dogrulama_kaynagi]).toEqual(["bilinmiyor", "kaynak_erisilemedi", undefined]);
    expect(arsivDurumu(z)).toBeUndefined();
  });

  test("aynı karar iki atıfta (farklı alıntı): arşiv tek sorguyla sorulur, ikisi de arsiv işaretlenir", async () => {
    await sogukSatiri();
    const sorgular: string[] = [];
    const izlenen = new Proxy(SOGUK, {
      get(hedef, ad) {
        const v = Reflect.get(hedef, ad, hedef);
        if (ad === "prepare") return (m: string) => (sorgular.push(m), hedef.prepare(m));
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const izle = Object.create(env, { ARSIV_SOGUK: { value: izlenen, enumerable: true } }) as typeof env;

    const z = gecerli(await kunyeDogrula(baglam(canliDusuk(), { arsiv: sahteBaglam({ env: izle }) }), { atiflar: [{ ...YARGITAY, alinti: "aranan birinci alıntı" }, { ...YARGITAY, alinti: "aranan ikinci alıntı" }] }));

    expect(z.sonuclar).toHaveLength(2);
    expect(z.sonuclar.map((s) => (s as DogrulamaSonucu).dogrulama_kaynagi)).toEqual(["arsiv", "arsiv"]);
    expect(sorgular.filter((m) => /FROM kunye/i.test(m))).toHaveLength(1);
  });

  test("araç yüzü: kunyeDogrulaAraci arşiv bulgusunu zarfta döner ve zarf şemasına uyar", async () => {
    await sogukSatiri();
    const r = await kunyeDogrulaAraci({ atiflar: [YARGITAY] }, baglam(canliDusuk()));

    expect(r.isError).not.toBe(true);
    const yapi = r.structuredContent as { sonuclar: DogrulamaSonucu[] } | undefined;
    const sonuclar = yapi?.sonuclar ?? (JSON.parse((r.content[0] as { text: string }).text) as { sonuclar: DogrulamaSonucu[] }).sonuclar;
    expect(sonuclar[0]).toMatchObject({ var: true, dogrulama_kaynagi: "arsiv" });
  });
});

// --- önce arşiv, sonra canlı (şerit E: E4, E5) ---------------------------------------------------------------------------------

/** Canlı kaynak YARGITAY kararını (isteğe göre başka tarihle) bulur; metni de vardır. */
function canliBulur(karar_tarihi = "2025-06-03"): SahteBekci {
  const kunye = karar({ kimlik: "yargitay:CANLI1", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi, resmi_link: "https://ornek.test/karar/canli1", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" });
  return new SahteBekci().yanit("yargitay", "ara", arama([kunye]));
}

/** Arşivin künye sorgularını (sıcak anahtar ve soğuk dizin) sayan bağlam; `bozuk`: sıcak D1 her sorguda hata verir. */
function sayanArsiv(bozuk = false) {
  const sorgular: string[] = [];
  const izle = (db: D1Database): D1Database =>
    new Proxy(db, {
      get(hedef, ad) {
        const v = Reflect.get(hedef, ad, hedef);
        if (ad === "prepare") return (m: string) => (sorgular.push(m), hedef.prepare(m));
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
  const sicak = bozuk ? hataliDb(DB, /FROM belge WHERE kimlik/i).db : DB;
  const izliEnv = Object.create(env, { ARSIV_SICAK: { value: izle(sicak), enumerable: true }, ARSIV_SOGUK: { value: izle(SOGUK), enumerable: true } }) as typeof env;
  return { arsiv: sahteBaglam({ env: izliEnv }), sorgular, sicakSorgu: () => sorgular.filter((m) => /FROM belge WHERE kimlik/i.test(m)).length, sogukSorgu: () => sorgular.filter((m) => /FROM kunye/i.test(m)).length };
}

/** Arşiv sorularının istenen bekleme süreleri (ms), sırayla. Yanıtsız kalacak soruların (`askida`, 1'den sayılır) zamanlayıcısı kısaltılır: test saniyelerce beklemesin. */
function arsivBeklemeleri(askida: (soru: number) => boolean): number[] {
  const istenen: number[] = [];
  const kur = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((is: () => void, ms = 0) => kur(is, istenen.push(ms) > 0 && askida(istenen.length) ? 100 : ms)) as typeof setTimeout);
  return istenen;
}

const D1_HATASI = (): Promise<never> => Promise.reject(new Error("D1 DB is overloaded"));
/** Saniyeye yuvarlanmış beklemeler: birlikte süre alan sorularda kalan süre birkaç ms kısadır. */
const saniye = (beklemeler: readonly number[]): number[] => beklemeler.map((ms) => Math.ceil(ms / 1_000));
/** Uzun süre sorulmamış arşiv: soğuk künye dizini `askida` sorulara yanıt vermez (D1 uyanıyor; `dus`: ya da hata verir), öbürlerine verir. */
function uyuyanArsiv(askida: (soru: number) => boolean = (soru) => soru === 1, dus: () => Promise<never> = () => new Promise<never>(() => undefined)) {
  let soru = 0;
  const yanitsiz = { all: dus };
  const db = new Proxy(SOGUK, {
    get(hedef, ad) {
      if (ad === "prepare") return (m: string) => (/FROM kunye/i.test(m) && askida(++soru) ? { bind: () => yanitsiz } : hedef.prepare(m));
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  const uyuyan = Object.create(env, { ARSIV_SOGUK: { value: db, enumerable: true } }) as typeof env;
  return { arsiv: sahteBaglam({ env: uyuyan }), soru: () => soru, beklemeler: arsivBeklemeleri(askida) };
}

describe("E4: alıntısız atıfta önce arşiv, sonra canlı", () => {
  test("arşivde birebir eşleşen tek künye varsa canlıya gidilmez; not canlıya sorulmadığını söyler, ipucu temkinli", async () => {
    await sogukSatiri();
    for (const atif of [YARGITAY, { ...YARGITAY, tarih: "2025-06-03" }]) {
      const bekci = canliBulur();
      const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [atif] }));
      expect(sonuc(z)).toMatchObject({ var: true, kunye_eslesir: true, hata_kodu: null, dogrulama_kaynagi: "arsiv" });
      expect(bekci.cagrilar).toEqual([]);
      expect(z.kaynaklar_durumu).toEqual([{ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: null }]);
      expect(notlar(z).join("\n")).toContain("canlı kaynağa sorulmadı");
      expect(notlar(z).join("\n")).not.toContain("kanıt vermedi");
      expect(z.agent_action_hint).toBe("proceed_with_caveat");
    }
  });

  test("genel kurul esası: «2017/(7)22-2122» ile «2017/2122» atıfta, canlıda ve arşivde aynı numaradır", async () => {
    const HGK = { ...YARGITAY, daire: "Hukuk Genel Kurulu", karar_no: "2020/13" };
    const canli = karar({ kimlik: "yargitay:U-HGK", daire: HGK.daire, esas_no: "2017/(7)22-2122", karar_no: HGK.karar_no, karar_tarihi: "2020-01-14", tr_uri: null });
    for (const esas_no of ["2017/2122", "2017/(7)22-2122"]) {
      // Yalnız canlıda: künyesi daireli yazılı.
      await kvTemizle();
      await SOGUK.prepare("DELETE FROM kunye").run();
      const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canli]));
      const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [{ ...HGK, esas_no, tarih: "2020-01-14" }] }));
      expect(sonuc(z), esas_no).toMatchObject({ var: true, kunye_eslesir: true, hata_kodu: null });
      // Aynı esasın başka kararı: esas bulunmuştur, «yok» denmez.
      await kvTemizle();
      const baska = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [{ ...HGK, esas_no, karar_no: "2020/999" }] }));
      expect(sonuc(baska), esas_no).toMatchObject({ var: true, kunye_eslesir: false, hata_kodu: "kunye_uyusmaz" });
      // Arşivde: siteye gidilmez.
      await kvTemizle();
      await sogukSatiri({ daire: HGK.daire, esas_no: "2017/2122", karar_no: HGK.karar_no, karar_tarihi: "2020-01-14" });
      const arsivBekcisi = new SahteBekci();
      expect(sonuc(gecerli(await kunyeDogrula(baglam(arsivBekcisi), { atiflar: [{ ...HGK, esas_no, tarih: "2020-01-14" }] }))), esas_no).toMatchObject({ var: true, kunye_eslesir: true, dogrulama_kaynagi: "arsiv" });
      expect(arsivBekcisi.cagrilar).toEqual([]);
    }
  });

  test("tarih farklıysa canlıya gidilir ve canlı kazanır; arşiv atıf başına bir kez sorgulanır", async () => {
    await sogukSatiri({ karar_tarihi: "2025-06-03" });
    const bekci = canliBulur("2025-06-04");
    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [{ ...YARGITAY, tarih: "2025-06-04" }] }));
    expect(sonuc(z)).toMatchObject({ var: true, kunye_eslesir: true });
    expect(sonuc(z).dogrulama_kaynagi).toBeUndefined();
    expect(arsivDurumu(z)).toBeUndefined();
    expect(bekci.kaynaga("yargitay", "ara")).toHaveLength(1);

    // canlı düşükse bugünkü birleştirme: arşiv künyesi var sayılır ama tarih uyuşmadı; ikinci bir arşiv sorgusu yapılmaz
    const { arsiv, sicakSorgu, sogukSorgu } = sayanArsiv();
    const dusuk = gecerli(await kunyeDogrula(baglam(canliDusuk(), { arsiv }), { atiflar: [{ ...YARGITAY, tarih: "2025-06-05" }] }));
    expect(sonuc(dusuk)).toMatchObject({ var: true, kunye_eslesir: "bilinmiyor", dogrulama_kaynagi: "arsiv" });
    expect(notlar(dusuk).join("\n")).toContain("canlı kaynak kanıt vermedi (baglanti_kesildi)");
    expect([sicakSorgu(), sogukSorgu()]).toEqual([1, 1]);
  });

  test("arşivdeki kaydın tarihi okunamıyorsa atfın tarihi doğrulanmış sayılmaz: canlıya gidilir, yanlış tarih orada yakalanır", async () => {
    await sogukSatiri({ karar_tarihi: null });
    const bekci = canliBulur("2025-06-03");
    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [{ ...YARGITAY, tarih: "2025-06-04" }] }));
    expect(sonuc(z)).toMatchObject({ var: true, kunye_eslesir: false, hata_kodu: "kunye_uyusmaz" });
    expect([sonuc(z).dogrulama_kaynagi, arsivDurumu(z), bekci.kaynaga("yargitay", "ara").length]).toEqual([undefined, undefined, 1]);
  });

  test("canlıda aynı esasla yalnız başka karar varken arşivde atfın birebir künyesi varsa kesin olumsuz hüküm verilmez: alıntılı ve alıntısız atıf aynı hükmü alır", async () => {
    const ATIF = { ...YARGITAY, karar_no: "2025/881" }; // canlıda yalnız 2025/880 var
    await sogukSatiri({ karar_no: "2025/881" });
    const z = gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [{ ...ATIF, alinti: "kira bedelinin tespiti" }] }));
    expect(sonuc(z)).toMatchObject({ var: true, kunye_eslesir: true, alinti_eslesir: "bilinmiyor", hata_kodu: "metin_erisilemedi", dogrulama_kaynagi: "arsiv" });
    expect(notlar(z).join("\n")).toContain("canlı kaynakta aynı esas no ve daireyle yalnız başka karar var (2025/880 (2025-06-03)): sonuç arşivdeki künyeye dayanır");
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(sonuc(gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [ATIF] })))).toMatchObject({ var: true, kunye_eslesir: true, hata_kodu: null, dogrulama_kaynagi: "arsiv" });
    // Arşivdeki tarih farklıysa da hüküm "yok"taki gibidir: karar vardır, künye bilinmiyor.
    await kvTemizle();
    const tarihli = gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [{ ...ATIF, tarih: "2025-06-04" }] }));
    expect(sonuc(tarihli)).toMatchObject({ var: true, kunye_eslesir: "bilinmiyor", hata_kodu: null, dogrulama_kaynagi: "arsiv" });
    // Arşivde bu numarayla iki farklı künye: hangisi olduğu belirsiz.
    await kvTemizle();
    await sogukSatiri({ karar_no: "2025/881", karar_tarihi: "2025-07-09" });
    const belirsiz = gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [ATIF] }));
    expect([sonuc(belirsiz).var, sonuc(belirsiz).kunye_eslesir, sonuc(belirsiz).hata_kodu]).toEqual(["bilinmiyor", "bilinmiyor", null]);
    expect(belirsiz.uyari).toEqual(["eslesme_belirsiz"]);
    // Arşivde de yoksa canlının bulgusu durur.
    await kvTemizle();
    const uyusmaz = gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [{ ...YARGITAY, karar_no: "2025/882", alinti: "kira bedelinin tespiti" }] }));
    expect(sonuc(uyusmaz)).toMatchObject({ var: true, kunye_eslesir: false, hata_kodu: "kunye_uyusmaz" });
    expect(uyusmaz.uyari).toContain("olumsuz_bulgu_var");
    expect(arsivDurumu(uyusmaz)?.durum).toBe("tamam");
  });

  test("K1 (tur 4): canlıda yalnız karar numarası okunamayan kayıt varsa alıntılı atıfta da arşive bakılır: birebir künye kazanır; arşivin numarasız kaydı kanıt sayılmaz; arşive bakılamadıysa not söyler", async () => {
    const ATIF = { ...DANISTAY, alinti: "kira bedelinin tespiti" };
    const ARA = { esas_no: DANISTAY.esas_no, daire: DANISTAY.daire, karar_no: "-" };
    const sor = async (karar_tarihi: string, arsiv = ab) => {
      const kayit = karar({ ...ARA, kaynak: "bedesten", kimlik: "bedesten:ARA", tur: "DANISTAYKARAR", mahkeme: "Danıştay", karar_tarihi, resmi_link: "https://ornek.test/karar/ara", tr_uri: null });
      const bekci = new SahteBekci().yanit("bedesten", "ara", (i) => arama((i.govde as { karar_yil?: number }).karar_yil === undefined ? [kayit] : []));
      const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv }), { atiflar: [ATIF] }));
      return { hukum: [sonuc(z).var, sonuc(z).kunye_eslesir, sonuc(z).hata_kodu, sonuc(z).dogrulama_kaynagi], not: notlar(z).join("\n") };
    };
    const [ADAY, BASKA_YIL] = ["2025-02-10", "2024-09-25"];
    await sogukSatiri({ ...ARA, source: "danistay", karar_tarihi: ADAY });
    expect((await sor(ADAY)).hukum).toEqual(["bilinmiyor", "bilinmiyor", "metin_erisilemedi", undefined]);
    expect((await sor(BASKA_YIL)).hukum).toEqual(["bilinmiyor", "bilinmiyor", "bulunamadi", undefined]);
    for (const tarih of [ADAY, BASKA_YIL]) expect((await sor(tarih, sayanArsiv(true).arsiv)).not, tarih).toContain("arşive bakılamadı, karar orada olabilir");

    await sogukSatiri({ ...ARA, source: "danistay", karar_no: DANISTAY.karar_no });
    for (const tarih of [ADAY, BASKA_YIL]) {
      const { hukum, not } = await sor(tarih);
      expect(hukum, tarih).toEqual([true, true, "metin_erisilemedi", "arsiv"]);
      expect(not).toContain(`canlı kaynakta aynı esas no ve daireyle atıftaki numara yok (numarası okunamayan kayıt (${tarih})): sonuç arşivdeki künyeye dayanır`);
    }
  });

  test("arşivde iki farklı künye varsa canlıya gidilir ve canlı bulgu yeter", async () => {
    await sogukSatiri({ karar_tarihi: "2025-06-03" });
    await sogukSatiri({ karar_tarihi: "2025-07-09" });
    const z = gecerli(await kunyeDogrula(baglam(canliBulur()), { atiflar: [YARGITAY] }));
    expect(sonuc(z)).toMatchObject({ var: true, kunye_eslesir: true, hata_kodu: null });
    expect(sonuc(z).dogrulama_kaynagi).toBeUndefined();
    expect(z.uyari).toEqual([]);
  });

  test("canlıda aynı künyeyle tarihi farklı iki kayıt varken arşivdeki tek kayıt hangisinin kastedildiğini göstermez: alıntılı atıf belirsiz kalır, arşive sorulmaz", async () => {
    await sogukSatiri();
    const { arsiv, sicakSorgu, sogukSorgu } = sayanArsiv();
    const iki = ["2025-06-03", "2025-07-09"].map((karar_tarihi, i) =>
      karar({ kimlik: `yargitay:CANLI${i + 1}`, daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi, resmi_link: `https://ornek.test/karar/canli${i + 1}`, tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" }),
    );
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci().yanit("yargitay", "ara", arama(iki)), { arsiv }), { atiflar: [{ ...YARGITAY, alinti: "kira bedelinin tespiti" }] }));
    expect([sonuc(z).var, sonuc(z).kunye_eslesir, sonuc(z).hata_kodu, sonuc(z).dogrulama_kaynagi]).toEqual(["bilinmiyor", "bilinmiyor", null, undefined]);
    expect(z.uyari).toEqual(["eslesme_belirsiz"]);
    expect([sicakSorgu(), sogukSorgu()]).toEqual([0, 0]);
  });

  test("I-8: arşiv hatası canlının bulduğu sonucu değiştirmez (uyarı da yok) ve ilk hatadan sonra arşive önden sorulmaz; olumsuz bulguda yine denenir, bakılamadıysa «uyuşmuyor» kesinleşmez", async () => {
    const { arsiv, sicakSorgu } = sayanArsiv(true);
    const digeri = karar({ kimlik: "yargitay:CANLI2", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/881", karar_tarihi: "2025-06-03", resmi_link: "https://ornek.test/karar/canli2", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-881" });
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([karar({ kimlik: "yargitay:CANLI1", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://ornek.test/karar/canli1", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" }), digeri]));
    const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv }), { atiflar: [YARGITAY, { ...YARGITAY, karar_no: "2025/881" }] }));
    expect([0, 1].map((i) => sonuc(z, i).hata_kodu)).toEqual([null, null]);
    expect(sicakSorgu()).toBe(1);
    expect(z.uyari).toEqual([]);
    expect(arsivDurumu(z)).toBeUndefined();

    const o = sayanArsiv(true);
    const olumsuz = gecerli(await kunyeDogrula(baglam(canliBulur(), { arsiv: o.arsiv }), { atiflar: [{ ...YARGITAY, karar_no: "2025/883" }, { ...YARGITAY, karar_no: "2025/884" }] }));
    expect([0, 1].map((i) => [sonuc(olumsuz, i).var, sonuc(olumsuz, i).kunye_eslesir, sonuc(olumsuz, i).hata_kodu, sonuc(olumsuz, i).resmi_link])).toEqual(Array(2).fill(["bilinmiyor", "bilinmiyor", null, null]));
    expect(notlar(olumsuz)).toContain(
      'atif_1: canlı kaynakta aynı esas no ve daireyle yalnız başka karar var (atıf karar_no 2025/883; kayıtlı karar_no: 2025/880 (2025-06-03)); arşive bakılamadı, karar orada olabilir (yeniden sorun), bu yüzden "uyuşmuyor" denmedi',
    );
    expect(o.sicakSorgu()).toBe(3); // önden hata veren karar canlıdan sonra bir kez daha (Ö-5), öbürü bir kez
    expect(olumsuz.uyari).toEqual(["arsiv_kolu_hata/beklenmeyen"]);
    expect(arsivDurumu(olumsuz)?.durum).toBe("erisilemedi");
  });

  test("I-8, K5 (tur 4): hiç yanıt vermeyen arşiv bir çağrıda en çok iki kez bekletir (önden 3 sn, canlıdan sonra 8 sn), kalan atıflarda sorulmaz; hiçbirine «yok» denmez, her notta nedeni yazar", async () => {
    let sorgu = 0;
    const beklemeler = arsivBeklemeleri(() => true);
    const askidaDb = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") return () => ({ bind: () => ({ first: () => (sorgu++, new Promise(() => undefined)), all: () => (sorgu++, new Promise(() => undefined)) }) });
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const askida = Object.create(env, { ARSIV_SICAK: { value: askidaDb, enumerable: true } }) as typeof env;
    const atiflar = [YARGITAY, { ...YARGITAY, esas_no: "2024/513" }, { ...YARGITAY, esas_no: "2024/514" }, { ...YARGITAY, esas_no: "2024/515", alinti: "kira bedelinin tespiti" }];
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv: sahteBaglam({ env: askida }) }), { atiflar })); // canlı sağlıklı boş
    expect(atiflar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu])).toEqual(Array(4).fill(["bilinmiyor", "bulunamadi"]));
    for (const i of atiflar.keys()) expect(notlar(z).find((n) => n.includes(": kaynağa bakıldı") && n.split(": ")[0]!.split(", ").includes(`atif_${i + 1}`))).toContain("arşive bakılamadı, karar orada olabilir");
    expect(sorgu).toBe(2);
    expect(beklemeler).toEqual([3_000, 8_000]);
    expect(z.uyari).toEqual(["arsiv_kolu_hata/zaman_asimi"]);
    expect(arsivDurumu(z)).toMatchObject({ durum: "erisilemedi", sebep: "zaman_asimi" });
  });

  describe("K5 (tur 4): önden sorulan arşiv zaman aşımına uğradıysa ve canlı kanıt vermediyse aynı karar arşive bir kez daha, uzun süreyle sorulur", () => {
    const BASKA_NO = { ...YARGITAY, karar_no: "2025/999" }; // canlıda aynı esasta yalnız 2025/880 var
    const hukum = (z: Zarf, i = 0) => [sonuc(z, i).var, sonuc(z, i).kunye_eslesir, sonuc(z, i).hata_kodu, sonuc(z, i).dogrulama_kaynagi];

    test.each([
      ["canlı «uyuşmuyor», arşivde yok", canliBulur, BASKA_NO, null, [true, false, "kunye_uyusmaz", undefined], [3, 8, 3]], // üçüncüsü karar numarasının sahibi (tur 6)
      ["canlı «yok», arşivde yok", () => new SahteBekci(), YARGITAY, null, [false, "bilinmiyor", "bulunamadi", undefined], [3, 8, 3]], // üçüncüsü karar numarasının sahibi (E1, tur 5)
      ["canlı «uyuşmuyor», karar arşivde", canliBulur, BASKA_NO, { karar_no: "2025/999" }, [true, true, null, "arsiv"], [3, 8]],
      ["canlı «yok», arşivdeki kayıt başka tarihli", () => new SahteBekci(), { ...YARGITAY, tarih: "2025-07-09" }, {}, [true, "bilinmiyor", null, "arsiv"], [3, 8]],
      ["canlı erişilemedi, karar arşivde", canliDusuk, YARGITAY, {}, [true, true, null, "arsiv"], [3, 8]],
    ] as const)("ikinci soru yanıtlanırsa hüküm kesinleşir ve arşiv uyarısı yazılmaz: %s", async (_ad, canli, atif, kayit, beklenen, saniyeler) => {
      if (kayit !== null) await sogukSatiri(kayit);
      const { arsiv, soru, beklemeler } = uyuyanArsiv();
      const z = gecerli(await kunyeDogrula(baglam(canli(), { arsiv }), { atiflar: [atif] }));
      expect(hukum(z)).toEqual(beklenen);
      expect(z.uyari.filter((u) => u.startsWith("arsiv_"))).toEqual([]);
      expect(arsivDurumu(z)).toMatchObject({ durum: "tamam" });
      expect(notlar(z).join("\n")).not.toContain("arşive bakılamadı");
      expect([soru(), saniye(beklemeler)]).toEqual([saniyeler.length, saniyeler]);
    });

    test("canlı kararı bulursa arşive ikinci kez sorulmaz, uyarı da yazılmaz", async () => {
      const { arsiv, soru, beklemeler } = uyuyanArsiv();
      const z = gecerli(await kunyeDogrula(baglam(canliBulur(), { arsiv }), { atiflar: [YARGITAY] }));
      expect([hukum(z), z.uyari, arsivDurumu(z)]).toEqual([[true, true, null, undefined], [], undefined]);
      expect([soru(), beklemeler]).toEqual([1, [3_000]]);
    });

    test("Ö-5 (düzeltme 1): önden soru D1 hatası verirse de aynı kural geçerlidir; ikincisi de hata verirse hüküm kesinleşmez, öbür kararlar yine sorulur", async () => {
      const ilki = uyuyanArsiv(undefined, D1_HATASI);
      const z = gecerli(await kunyeDogrula(baglam(canliBulur(), { arsiv: ilki.arsiv }), { atiflar: [BASKA_NO] }));
      expect([hukum(z), z.uyari.filter((u) => u.startsWith("arsiv_")), arsivDurumu(z)?.durum]).toEqual([[true, false, "kunye_uyusmaz", undefined], [], "tamam"]);
      expect([ilki.soru(), saniye(ilki.beklemeler)]).toEqual([3, [3, 8, 3]]); // üçüncüsü karar numarasının sahibi (tur 6)

      vi.mocked(globalThis.setTimeout).mockRestore();
      await sogukSatiri({ esas_no: "2024/513" });
      const ikisi = uyuyanArsiv((soru) => soru <= 2, D1_HATASI);
      const z2 = gecerli(await kunyeDogrula(baglam(canliBulur(), { arsiv: ikisi.arsiv }), { atiflar: [BASKA_NO, { ...YARGITAY, esas_no: "2024/513" }, { ...BASKA_NO, tarih: "2025-07-09" }] }));
      expect([hukum(z2), hukum(z2, 1), hukum(z2, 2)]).toEqual([["bilinmiyor", "bilinmiyor", null, undefined], [true, true, null, "arsiv"], ["bilinmiyor", "bilinmiyor", null, undefined]]);
      expect(z2.uyari).toContain("arsiv_kolu_hata/beklenmeyen");
      expect([ikisi.soru(), ikisi.beklemeler]).toEqual([3, [3_000, 8_000, 3_000]]); // üçüncü atıf aynı karardır: saklanan hatayı alır
    });

    test("kaydın künyesi okunamıyorsa bu yanıttır: yeniden sorulmaz", async () => {
      await sogukSatiri();
      await SOGUK.prepare("UPDATE kunye SET corpus_id = NULL").run();
      const { arsiv, soru } = uyuyanArsiv(() => false);
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv }), { atiflar: [YARGITAY] }));
      expect([hukum(z)[0], z.uyari, soru()]).toEqual(["bilinmiyor", ["arsiv_kolu_hata/kunye"], 1]);
    });

    test("arşiv uyandıktan sonra kalan atıflarda yine kullanılır ve yalnız olağan süre beklenir; sonradan yine yanıtsız kalırsa o çağrıda kapanır", async () => {
      await sogukSatiri({ esas_no: "2024/514" });
      // Karar numaraları ayrı: aynı olsaydı esası bir basamak uzak olan atıflar «yakın» sayılırdı (E1, tur 5).
      const atiflar = [881, 882, 880, 883, 884].map((sira, i) => ({ ...YARGITAY, esas_no: `2024/${512 + i}`, karar_no: `2025/${sira}` }));
      const uyanan = uyuyanArsiv();
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv: uyanan.arsiv }), { atiflar }));
      expect(atiflar.map((_, i) => hukum(z, i)[0])).toEqual([false, false, true, false, false]);
      expect(sonuc(z, 2).dogrulama_kaynagi).toBe("arsiv");
      expect(z.uyari.filter((u) => u.startsWith("arsiv_"))).toEqual([]);
      expect([uyanan.soru(), saniye(uyanan.beklemeler)]).toEqual([10, [3, 8, 3, 3, 3, 3, ...Array(4).fill(3)]]); // son dördü bulunamayan atıfların karar numarası (E1, tur 5)

      vi.mocked(globalThis.setTimeout).mockRestore();
      const kapanan = uyuyanArsiv((soru) => soru === 1 || soru === 4);
      const z2 = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv: kapanan.arsiv }), { atiflar }));
      expect(atiflar.map((_, i) => hukum(z2, i)[0])).toEqual([false, false, "bilinmiyor", "bilinmiyor", "bilinmiyor"]);
      expect(z2.uyari).toContain("arsiv_kolu_hata/zaman_asimi");
      expect([kapanan.soru(), kapanan.beklemeler]).toEqual([4, [3_000, 8_000, 3_000, 3_000]]);
    });

    test("arşive ilk kez canlıdan sonra sorulan (alıntılı) atıfta da uzun beklenir", async () => {
      await sogukSatiri();
      const { arsiv, soru, beklemeler } = uyuyanArsiv(() => false);
      const z = gecerli(await kunyeDogrula(baglam(canliDusuk(), { arsiv }), { atiflar: [{ ...YARGITAY, alinti: "kira bedelinin tespiti" }] }));
      expect([sonuc(z).var, sonuc(z).dogrulama_kaynagi]).toEqual([true, "arsiv"]);
      expect([soru(), beklemeler]).toEqual([1, [8_000]]);
    });

    test("çağrının süresi bitmek üzereyken ikinci soru kalan süreden kısa bekler: canlının bulgusu kaybolmaz; bakacak süre kalmadıysa sorulmaz", async () => {
      for (const [kalan, beklenenSoru] of [
        [2_000, 2],
        [100, 1],
      ] as const) {
        let simdi = Date.now();
        const saat = { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) };
        const bitis = simdi + 50_000;
        const bekci = canliBulur().yanit("bedesten", "ara", () => ((simdi = bitis - kalan), arama([])));
        const { arsiv, soru, beklemeler } = uyuyanArsiv(() => true);
        const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv, saat }), { atiflar: [BASKA_NO] }));
        expect(hukum(z), String(kalan)).toEqual(["bilinmiyor", "bilinmiyor", null, undefined]);
        expect(notlar(z).join("\n")).toContain('kayıtlı karar_no: 2025/880 (2025-06-03)); arşive bakılamadı, karar orada olabilir (yeniden sorun), bu yüzden "uyuşmuyor" denmedi');
        expect(z.uyari).toEqual(["arsiv_kolu_hata/zaman_asimi"]);
        expect(soru(), String(kalan)).toBe(beklenenSoru);
        for (const b of beklemeler.slice(1)) expect([b > 0, b < kalan]).toEqual([true, true]);
        vi.mocked(globalThis.setTimeout).mockRestore();
      }
    });
  });

  test("I-8: canlı yanıt verirken çağrının süresi dolduysa arşive sorulmaz ve «yok» denmez; arşive önceden bakıldıysa hüküm durur; arşiv kurulu değilse hüküm canlınındır", async () => {
    for (const [ek, atif, beklenen, sorgu] of [
      [{}, { ...YARGITAY, alinti: "kira bedelinin tespiti" }, ["bilinmiyor", "bulunamadi"], 0], // alıntılı atıfta arşive ancak canlıdan sonra bakılır
      [{}, YARGITAY, [false, "bulunamadi"], 1],
      [{ arsiv: null }, { ...YARGITAY, alinti: "kira bedelinin tespiti" }, [false, "bulunamadi"], 0],
    ] as const) {
      let simdi = Date.now();
      const bekci = new SahteBekci().yanit("bedesten", "ara", (istek) => ("karar_sira" in (istek.govde as object) ? 0 : (simdi += 50_001), arama([]))); // süre son (yalnız esaslı) aramada dolar
      const { arsiv, sicakSorgu } = sayanArsiv();
      const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv, saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) }, ...ek }), { atiflar: [atif] }));
      expect([sonuc(z).var, sonuc(z).hata_kodu]).toEqual(beklenen);
      expect(sicakSorgu()).toBe(sorgu);
    }
  });

  test("M-21: canlı hata verirken çağrının süresi dolduysa arşive bakılmaz; sorulmamış arşiv zarfta arızalı görünmez", async () => {
    let simdi = Date.now();
    const bekci = canliDusuk().yanit("bedesten", "ara", () => ((simdi += 50_001), hata("baglanti_kesildi")));
    const { arsiv, sicakSorgu } = sayanArsiv();
    const atif = { ...YARGITAY, alinti: "kira bedelinin tespiti" }; // alıntılı atıfta arşive ancak canlıdan sonra bakılır
    const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv, saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) } }), { atiflar: [atif] }));
    expect([sonuc(z).var, sonuc(z).hata_kodu]).toEqual(["bilinmiyor", "butce_asildi"]);
    expect(sicakSorgu()).toBe(0);
    expect(arsivDurumu(z)).toBeUndefined();
    expect(z.uyari.filter((u) => u.startsWith("arsiv_"))).toEqual([]);
  });

  test("M-16: yavaş ama yanıt veren arşiv çağrının süresini bitirmez: canlıdan önceki sorgular toplam 10 sn'yi doldurunca kalan atıflar doğrudan canlıya gider; canlıda olmayana yine arşivde bakılır", async () => {
    let simdi = Date.now();
    const saat = { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) };
    let sorgu = 0;
    const yavasDb = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") return (m: string) => (/FROM belge WHERE kimlik/i.test(m) ? ((simdi += 2_700), sorgu++) : 0, hedef.prepare(m));
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const yavas = Object.create(env, { ARSIV_SICAK: { value: yavasDb, enumerable: true } }) as typeof env;
    const atiflar = Array.from({ length: 20 }, (_, i) => ({ ...YARGITAY, esas_no: `2024/${600 + i}`, karar_no: `2025/${700 + i}` }));
    const bekci = new SahteBekci().yanit("bedesten", "ara", (istek) => {
      const sira = (istek.govde as { esas_sira: number }).esas_sira;
      return sira === 619 ? arama([]) : arama([karar({ kaynak: "bedesten", kimlik: `bedesten:${sira}`, daire: "9. Hukuk Dairesi", esas_no: `2024/${sira}`, karar_no: `2025/${sira + 100}`, resmi_link: `https://ornek.test/${sira}`, tr_uri: `tr://yargitay/9-hukuk-dairesi/2024-${sira}/2025-${sira + 100}` })]);
    });
    await sogukSatiri({ esas_no: "2024/619", karar_no: "2025/719" });
    const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv: sahteBaglam({ env: yavas }), saat }), { atiflar }));
    expect(atiflar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu, sonuc(z, i).dogrulama_kaynagi])).toEqual([...Array(19).fill([true, null, undefined]), [true, null, "arsiv"]]);
    expect(sorgu).toBe(5); // önden dört (10,8 sn) + canlıda bulunmayan son atıf
  });

  test("arşivin zaman aşımından önce verdiği yanıt geçerli kalır: aynı kararın sonraki atfı o yanıtı kullanır", async () => {
    await sogukSatiri();
    const askidaDb = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare")
          return (m: string) => ({ bind: (...d: unknown[]) => (JSON.stringify(d).includes("2024-513") ? { first: () => new Promise(() => undefined), all: () => new Promise(() => undefined) } : hedef.prepare(m).bind(...d)) });
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const askida = Object.create(env, { ARSIV_SICAK: { value: askidaDb, enumerable: true } }) as typeof env;
    const atiflar = [{ ...YARGITAY, alinti: "kira bedelinin tespiti" }, { ...YARGITAY, esas_no: "2024/513", alinti: "kira bedelinin tespiti" }, { ...YARGITAY, alinti: "davanın kısmen kabulüne karar" }];
    const z = gecerli(await kunyeDogrula(baglam(canliDusuk(), { arsiv: sahteBaglam({ env: askida }) }), { atiflar }));
    expect(atiflar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).dogrulama_kaynagi])).toEqual([[true, "arsiv"], ["bilinmiyor", undefined], [true, "arsiv"]]);
    expect(z.uyari).toContain("arsiv_kolu_hata/zaman_asimi");
  }, 20_000);

  test("alıntılı atıf arşivle çözülmez: canlıya gidilir (arşiv metni alıntı doğrulamasında kullanılmaz)", async () => {
    await sogukSatiri();
    const { arsiv, sicakSorgu, sogukSorgu } = sayanArsiv();
    const bekci = canliBulur().yanit("yargitay", "getir", { tamam: true, veri: { kunye: null, mime: "text/html", metin: "Kira bedelinin tespiti gerekir.", ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] } });
    const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv }), { atiflar: [{ ...YARGITAY, alinti: "kira bedelinin tespiti" }, YARGITAY] }));
    expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).alinti_eslesir, sonuc(z, i).dogrulama_kaynagi])).toEqual([
      [true, true, undefined],
      [true, "bilinmiyor", undefined], // aynı karar alıntılı da soruldu: canlı bulgu paylaşılır
    ]);
    expect([sicakSorgu(), sogukSorgu()]).toEqual([0, 0]);
  });

  test("künye önbelleği arşivden, arşiv canlıdan önce gelir: hız sınırı dolu kaynakta arşivdeki atıf yine hüküm alır, yalnız canlıya kalan yeniden sorulur", async () => {
    await sogukSatiri({ esas_no: "2024/600", karar_no: "2025/601" });
    const bekci = new SahteBekci().yanit("bedesten", "ara", hata("hiz_siniri")).yanit("yargitay", "ara", hata("hiz_siniri"));
    const z = gecerli(await kunyeDogrula(baglam(bekci), { atiflar: [YARGITAY, { ...YARGITAY, esas_no: "2024/600", karar_no: "2025/601" }] }));
    expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu, sonuc(z, i).dogrulama_kaynagi])).toEqual([
      ["bilinmiyor", "kaynak_erisilemedi", undefined],
      [true, null, "arsiv"],
    ]);
    expect(notlar(z).filter((n) => n.includes("yeniden sorun"))).toEqual([expect.stringContaining("yanıt alınamayan atıflar: atif_1 (")]);

    // aynı karar bir kez canlıda bulundu ve önbelleğe yazıldıysa sonraki çağrı ne arşive ne canlıya gider
    await kunyeDogrula(baglam(canliBulur()), { atiflar: [YARGITAY] });
    await Promise.all(bekleyenler.splice(0));
    const { arsiv, sicakSorgu, sogukSorgu } = sayanArsiv();
    const bos = new SahteBekci();
    const onbellekten = gecerli(await kunyeDogrula(baglam(bos, { arsiv }), { atiflar: [YARGITAY] }));
    expect(sonuc(onbellekten)).toMatchObject({ var: true, kunye_eslesir: true });
    expect(sonuc(onbellekten).dogrulama_kaynagi).toBeUndefined();
    expect([bos.cagrilar.length, sicakSorgu(), sogukSorgu()]).toEqual([0, 0, 0]);
  });
});

// --- karar numarasının arşivdeki sahibi (tur 5, şerit E: E1) -------------------------------------------------------------------

describe("E1 (tur 5): tam künyesi bulunmayan atıfta karar numarasının arşivdeki sahibine bakılır", () => {
  // Arşivde 9. HD'nin E. 2024/512, K. 2025/880 kararı var (`sogukSatiri` varsayılanı). Atıfların karar numarası doğru, esası yanlıştır.
  const YAKIN = { ...YARGITAY, esas_no: "2024/521" };
  const UZAK = { ...YARGITAY, esas_no: "2023/7741" };
  const hukum = (z: Zarf, i = 0) => [sonuc(z, i).var, sonuc(z, i).kunye_eslesir, sonuc(z, i).hata_kodu, sonuc(z, i).dogrulama_kaynagi, sonuc(z, i).resmi_link];
  const YOK = [false, "bilinmiyor", "bulunamadi", undefined, null];
  const YAKIN_NOTU = "yakın bir esasla kayıtlı";
  const UZAK_NOTU = "arşivde aynı dairenin başka bir esasına ait";
  const EK_SORU = /INDEXED BY kunye_daire_karar/;
  const ekSoru = (sorgular: readonly string[]): number => sorgular.filter((m) => EK_SORU.test(m)).length;
  const doldur = (kullanilan: number) => DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", ab.saat()), kullanilan).run();

  test("yakın esas: «bilinmiyor» + kunye_uyusmaz, bağlantı arşivdeki kaydındır; not iki esası yan yana yazar ve o kararın atıftaki karar olduğunun kanıtlanmadığını söyler", async () => {
    const kayit = await sogukSatiri();
    for (const [ad, canli] of [["canlı yok", () => new SahteBekci()], ["canlı erişilemedi", canliDusuk]] as const) {
      const z = gecerli(await kunyeDogrula(baglam(canli()), { atiflar: [YAKIN] }));
      expect(hukum(z), ad).toEqual(["bilinmiyor", false, "kunye_uyusmaz", "arsiv", korpusKunyesi(kayit).resmi_link]);
      expect(sonuc(z).alinti_eslesir, ad).toBe("bilinmiyor");
      expect([...z.uyari].sort(), ad).toEqual(["eslesme_belirsiz", "olumsuz_bulgu_var"]);
      expect(z.agent_action_hint, ad).toBe("proceed_with_caveat");
      const not = notlar(z).find((n) => n.includes(YAKIN_NOTU));
      expect(not, ad).toContain("atif_1: ");
      expect(not, ad).toContain("(atıf E. 2024/521; kayıt E. 2024/512, tarih 2025-06-03)");
      expect(not, ad).toContain("atıftaki karar olduğu kanıtlanmadı");
      expect(not, ad).toContain(`kimlik: "korpus:${kayit.corpus_id}"`);
      expect(notlar(z).join("\n"), ad).not.toContain(UZAK_NOTU);
    }
  });

  test("uzak esas: hüküm değişmez, bağlantı verilmez; not dairenin, esasın ya da karar numarasının yanlış yazılmış olabileceğini söyler, öbür kararı göstermez", async () => {
    await sogukSatiri();
    await sogukSatiri({ source: "danistay", daire: DANISTAY.daire, karar_no: DANISTAY.karar_no });
    await sogukSatiri({ daire: "12. Hukuk Dairesi", esas_no: "2019/44" });
    for (const [ad, canli, atif, beklenen, obur] of [
      ["canlı yok", () => new SahteBekci(), UZAK, YOK, /2024\/512|2024-512/],
      ["canlı erişilemedi", canliDusuk, UZAK, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi", undefined, null], /2024\/512|2024-512/],
      ["Danıştay", () => new SahteBekci(), { ...DANISTAY, esas_no: "2021/77" }, ["bilinmiyor", "bilinmiyor", "bulunamadi", undefined, null], /2024\/512|2024-512/],
      ["9. HD'nin gerçek kararı, dairesi yanlış yazılmış: iki numara da doğrudur", () => new SahteBekci(), { ...YARGITAY, daire: "12. Hukuk Dairesi" }, YOK, /2019\/44|2019-44/],
    ] as const) {
      const z = gecerli(await kunyeDogrula(baglam(canli()), { atiflar: [atif] }));
      expect(hukum(z), ad).toEqual(beklenen);
      const not = notlar(z).find((n) => n.includes(UZAK_NOTU));
      expect(not, ad).toMatch(/^atif_1: bu karar numarası arşivde/);
      expect(not, ad).toContain("atfın dairesi, esası ya da karar numarası yanlış yazılmış olabilir (arşiv kaydı kesin kanıt değildir)");
      expect(not, ad).not.toMatch(/iki numara|boşluksuz/); // hangi alanın yanlış olduğu bilinmez; numaraların doluluğu Danıştay'da ölçülmedi
      expect(JSON.stringify(z), ad).not.toMatch(obur);
      expect(JSON.stringify(z), ad).not.toContain("korpus:");
      expect(z.uyari, ad).not.toContain("eslesme_belirsiz");
    }
  });

  test("atfın tarihi kayıttakinden farklıysa yakın esas da uzak sayılır (iki uyuşmazlık tek yazım hatası değildir); tarih tutuyorsa ya da kayıtta yoksa yakındır", async () => {
    const YAKIN_HUKMU = ["bilinmiyor", false, "kunye_uyusmaz", "arsiv"];
    for (const [ad, kayittaki, atiftaki, beklenen] of [
      ["tarih farklı", "2025-06-03", "2025-01-15", YOK.slice(0, 4)],
      ["tarih aynı", "2025-06-03", "2025-06-03", YAKIN_HUKMU],
      ["kaydın tarihi yok", null, "2025-01-15", YAKIN_HUKMU],
      ["atfın tarihi yok", "2025-06-03", undefined, YAKIN_HUKMU],
    ] as const) {
      await temizle();
      await SOGUK.prepare("DELETE FROM kunye").run();
      await sogukSatiri({ karar_tarihi: kayittaki });
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [atiftaki === undefined ? YAKIN : { ...YAKIN, tarih: atiftaki }] }));
      expect(hukum(z).slice(0, 4), ad).toEqual(beklenen);
      expect([YAKIN_NOTU, UZAK_NOTU].map((soz) => notlar(z).some((n) => n.includes(soz))), ad).toEqual(ad === "tarih farklı" ? [false, true] : [true, false]);
      expect([sonuc(z).resmi_link !== null, z.uyari.includes("eslesme_belirsiz")], ad).toEqual(Array(2).fill(ad !== "tarih farklı"));
    }
  });

  test("tarih atıf başına ve esastan ayrı bakılır: tarihi farklı yakın atıf da tarihi tutan uzak atıf da öbür kararı göstermez; not tarihi yalnız yakın kaydı eleyen oysa sayar", async () => {
    await sogukSatiri();
    const atiflar = [{ ...YAKIN, tarih: "2025-06-03" }, { ...YAKIN, tarih: "2025-01-15" }, { ...UZAK, tarih: "2025-06-03" }, { ...UZAK, tarih: "2025-01-15" }];
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar }));
    expect(hukum(z).slice(0, 4)).toEqual(["bilinmiyor", false, "kunye_uyusmaz", "arsiv"]);
    expect([1, 2, 3].map((i) => hukum(z, i))).toEqual([YOK, YOK, YOK]);
    const uzak = (atif: string, alanlar: string): string => `${atif}: bu karar numarası ${UZAK_NOTU}: atfın ${alanlar} yanlış yazılmış olabilir (arşiv kaydı kesin kanıt değildir). O karar gösterilmedi: uydurma numara da gerçek bir karara denk gelebilir`;
    expect(notlar(z).filter((n) => n.includes(UZAK_NOTU))).toEqual([uzak("atif_2", "dairesi, esası, karar numarası ya da tarihi"), uzak("atif_3, atif_4", "dairesi, esası ya da karar numarası")]);
  });

  describe("uydurma atfın «yok» hükmü (var: false) hiçbir yolda zayıflamaz", () => {
    const ayir = (sorgu: string) => EK_SORU.test(sorgu);
    /** Yalnız ek sorusu bozuk arşiv: tam künye sorusuna gerçek D1 yanıt verir. */
    const ekSorusu = (dus: () => Promise<never>) => {
      const db = new Proxy(SOGUK, {
        get(hedef, ad) {
          if (ad === "prepare") return (m: string) => (ayir(m) ? { bind: () => ({ all: dus }) } : hedef.prepare(m));
          const v = Reflect.get(hedef, ad, hedef);
          return typeof v === "function" ? v.bind(hedef) : v;
        },
      });
      return sahteBaglam({ env: Object.create(env, { ARSIV_SOGUK: { value: db, enumerable: true } }) as typeof env });
    };

    const DURUMLAR: [string, () => Promise<FederasyonBaglami["arsiv"] | void>][] = [
      ["karar numarası başka bir esasın", async () => void (await sogukSatiri())],
      ["karar numarası hiçbir kayıtta yok", async () => undefined],
      ["karar numarası iki ayrı esasta (biri yakın)", async () => void (await sogukSatiri(), await sogukSatiri({ esas_no: "2023/7742" }))],
      ["kaydın esası okunamıyor", async () => void (await sogukSatiri({ esas_no: "-" }))],
      ["yakın kaydın künyesi kurulamıyor", async () => void (await sogukSatiri({ esas_no: "2023/7742" }), await SOGUK.prepare("UPDATE kunye SET corpus_id = NULL").run())],
      ["ek soru D1 hatası veriyor", async () => (await sogukSatiri({ esas_no: "2023/7742" }), ekSorusu(D1_HATASI))],
      ["ek soru yanıtsız kalıyor", async () => (await sogukSatiri({ esas_no: "2023/7742" }), arsivBeklemeleri((soru) => soru > 2), ekSorusu(() => new Promise<never>(() => undefined)))],
    ];

    test.each(DURUMLAR)("%s", async (_ad, kur) => {
      const arsiv = (await kur()) ?? ab;
      const atiflar = [UZAK, { ...UZAK, esas_no: "2022/31", karar_no: "2024/5" }]; // ikinci uydurma atıf ilkinin ek sorusundan etkilenmez
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv }), { atiflar }));
      expect([hukum(z), hukum(z, 1)]).toEqual([YOK, YOK]);
      expect(z.uyari).toEqual(["olumsuz_bulgu_var"]);
      expect(arsivDurumu(z)?.durum).toBe("tamam");
      expect(notlar(z).join("\n")).not.toContain(YAKIN_NOTU);
    });

    test.each(DURUMLAR)("canlı aynı esasta başka karar gösterdiyse de hüküm alanları değişmez, not düşmez (tur 6): %s", async (_ad, kur) => {
      const arsiv = (await kur()) ?? ab;
      const atiflar = [UZAK, { ...UZAK, esas_no: "2022/31", karar_no: "2024/5" }];
      const kayitli = (esas_no: string, resmi_link: string) => karar({ kimlik: `yargitay:${resmi_link}`, daire: "9. Hukuk Dairesi", esas_no, karar_no: "2024/777", karar_tarihi: "2024-05-06", resmi_link, tr_uri: null });
      const linkler = ["https://ornek.test/karar/a", "https://ornek.test/karar/b"];
      const canli = new SahteBekci().yanit("yargitay", "ara", arama(atiflar.map((a, i) => kayitli(a.esas_no, linkler[i]!))));
      const z = gecerli(await kunyeDogrula(baglam(canli, { arsiv }), { atiflar }));
      expect([hukum(z), hukum(z, 1)]).toEqual(linkler.map((link) => [true, false, "kunye_uyusmaz", undefined, link]));
      expect([z.uyari, arsivDurumu(z)?.durum]).toEqual([["olumsuz_bulgu_var"], "tamam"]);
      expect(notlar(z).join("\n")).not.toMatch(new RegExp(`${YAKIN_NOTU}|${UZAK_NOTU}`));
    });

    test("okuma kotası tam künye sorusundan sonra dolarsa", async () => {
      await sogukSatiri({ esas_no: "2023/7742" });
      await sogukSatiri({ esas_no: UZAK.esas_no, karar_no: "2025/1" }); // tam künye sorusu bir satır okur: ikinci ayırma tavana sığmaz
      await doldur(D1_OKUMA_TAVANI_AYLIK - D1_OKUMA_TAHMINI_SOGUK_KUCUK);
      const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [UZAK] }));
      expect([hukum(z), z.uyari]).toEqual([YOK, ["olumsuz_bulgu_var"]]);
    });

    test("çağrının süresi ek soruya yetmezse", async () => {
      await sogukSatiri({ esas_no: "2023/7742" });
      let simdi = Date.now();
      const bitis = simdi + 50_000;
      const bekci = new SahteBekci().yanit("bedesten", "ara", () => ((simdi = bitis - 100), arama([])));
      const { arsiv, sorgular } = sayanArsiv();
      const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv, saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) } }), { atiflar: [UZAK] }));
      expect([hukum(z), ekSoru(sorgular)]).toEqual([YOK, 0]);
    });
  });

  test("yalnız tam künye canlıda ve arşivde bulunamayınca sorulur (canlının aynı esasta gösterdiği başka karar bulmak değildir), atıf başına bir kez ve (daire, karar no) diziniyle", async () => {
    const BASKA = { ...YARGITAY, karar_no: "2025/999" }; // canlıda aynı esasta yalnız 2025/880 var
    const ara = karar({ kaynak: "bedesten", kimlik: "bedesten:ARA", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: DANISTAY.daire, esas_no: DANISTAY.esas_no, karar_no: "-", karar_tarihi: "2025-02-10", resmi_link: "https://ornek.test/karar/ara", tr_uri: null });
    const numarasiz = () => new SahteBekci().yanit("bedesten", "ara", arama([ara]));
    for (const [ad, beklenen, canli, atif, kur] of [
      ["canlı yok, arşiv yok", 1, () => new SahteBekci(), YAKIN, () => sogukSatiri()],
      ["canlı erişilemedi, arşiv yok", 1, canliDusuk, YAKIN, () => sogukSatiri()],
      ["canlı buldu", 0, canliBulur, YARGITAY, () => sogukSatiri({ esas_no: "2024/521" })],
      ["canlı aynı esasta başka karar gösterdi", 1, canliBulur, BASKA, () => sogukSatiri({ esas_no: "2024/521", karar_no: "2025/999" })],
      ["canlı aynı esasta numarası okunamayan kayıt gösterdi", 1, numarasiz, DANISTAY, () => sogukSatiri({ source: "danistay", daire: DANISTAY.daire, esas_no: "2024/1501", karar_no: DANISTAY.karar_no })],
      ["arşiv buldu", 0, canliDusuk, YARGITAY, () => sogukSatiri()],
      ["arşiv belirsiz", 0, () => new SahteBekci(), YARGITAY, async () => (await sogukSatiri(), sogukSatiri({ karar_tarihi: "2025-07-09" }))],
      ["arşivdeki künye okunamadı", 0, () => new SahteBekci(), YARGITAY, async () => (await sogukSatiri(), SOGUK.prepare("UPDATE kunye SET corpus_id = NULL").run())],
      ["okuma kotası dolu", 0, () => new SahteBekci(), YAKIN, () => doldur(D1_OKUMA_TAVANI_AYLIK)],
    ] as const) {
      await temizle();
      await kvTemizle();
      await SOGUK.prepare("DELETE FROM kunye").run();
      await kur();
      const { arsiv, sorgular } = sayanArsiv();
      const z = gecerli(await kunyeDogrula(baglam(canli(), { arsiv }), { atiflar: [atif] }));
      expect(ekSoru(sorgular), ad).toBe(beklenen);
      expect(notlar(z).join("\n").includes(YAKIN_NOTU), ad).toBe(beklenen === 1);
      await Promise.all(bekleyenler.splice(0));
    }
  });

  test("Danıştay'da iki etiket birlikte aranır: aynı esaslı iki kayıt tek karardır; esasları farklıysa hiçbir şey söylenmez", async () => {
    const UZUN = "Danıştay 6. Daire Başkanlığı";
    const yaz = (daire: string, esas_no: string) => sogukSatiri({ source: "danistay", daire, esas_no, karar_no: DANISTAY.karar_no });
    const { arsiv, sorgular } = sayanArsiv();
    const sor = async () => gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv }), { atiflar: [{ ...DANISTAY, esas_no: "2024/1050" }] }));
    await yaz(UZUN, DANISTAY.esas_no);
    expect(hukum(await sor()).slice(0, 4)).toEqual(["bilinmiyor", false, "kunye_uyusmaz", "arsiv"]);
    expect(sorgular.filter((m) => EK_SORU.test(m))).toEqual([expect.stringMatching(/daire_normal IN \(\?1, \?2\)/)]);
    await yaz("6. Daire", DANISTAY.esas_no);
    expect(hukum(await sor()).slice(0, 4)).toEqual(["bilinmiyor", false, "kunye_uyusmaz", "arsiv"]);
    await yaz("6. Daire", "2023/9");
    const z = await sor();
    expect(hukum(z)).toEqual(["bilinmiyor", "bilinmiyor", "bulunamadi", undefined, null]);
    expect(notlar(z).join("\n")).not.toMatch(new RegExp(`${YAKIN_NOTU}|${UZAK_NOTU}`));
  });

  test("aynı karar numarasını anan atıflar tek soruyu paylaşır; her biri kendi esasıyla hüküm alır; alıntı arşivle denetlenmez", async () => {
    await sogukSatiri();
    const { arsiv, sorgular } = sayanArsiv();
    const atiflar = [YAKIN, UZAK, { ...YAKIN, alinti: "kira bedelinin tespiti" }, { ...YAKIN, alinti: "kira bedeli" }];
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv }), { atiflar }));
    expect(atiflar.map((_, i) => hukum(z, i).slice(0, 4))).toEqual([["bilinmiyor", false, "kunye_uyusmaz", "arsiv"], YOK.slice(0, 4), ...Array(2).fill(["bilinmiyor", false, "kunye_uyusmaz", "arsiv"])]);
    expect(atiflar.map((_, i) => sonuc(z, i).alinti_eslesir)).toEqual(Array(4).fill("bilinmiyor"));
    expect(notlar(z).filter((n) => n.includes("alıntı denet"))).toEqual([expect.stringMatching(/^atif_3: alıntı denetlenemedi: arşiv/), expect.stringMatching(/^atif_4: alıntı denetlenmedi: en az üç sözcük/)]);
    expect(ekSoru(sorgular)).toBe(1);
  });

  test("aynı karar numarasını iki dairede anan atıflar ayrı sorulur: bir dairenin yakın kaydı öbür dairenin uydurma atfına gösterilmez", async () => {
    await sogukSatiri();
    const { arsiv, sorgular } = sayanArsiv();
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv }), { atiflar: [YAKIN, { ...YAKIN, daire: "12. Hukuk Dairesi" }] }));
    expect(hukum(z).slice(0, 4)).toEqual(["bilinmiyor", false, "kunye_uyusmaz", "arsiv"]);
    expect(hukum(z, 1)).toEqual(YOK);
    expect(notlar(z).filter((n) => /atif_2\b/.test(n) && new RegExp(`${YAKIN_NOTU}|${UZAK_NOTU}`).test(n))).toEqual([]);
    expect(ekSoru(sorgular)).toBe(2);
  });

  test("arşivdeki kaydın esası atıftakinin başka yazımıysa («2024/0512») numaralar uyuşmaz görünmez: hiçbir şey söylenmez", async () => {
    await sogukSatiri({ esas_no: "2024/0512" });
    const z = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [YARGITAY] }));
    expect(hukum(z)).toEqual(YOK);
    expect(notlar(z).join("\n")).not.toMatch(new RegExp(`${YAKIN_NOTU}|${UZAK_NOTU}`));
  });

  test("ek sorular bütün hükümlerden sonra gelir ve birlikte en çok 3 sn sürer: yavaş arşiv öbür atıfların süresini harcamaz, yetişmeyen atfın hükmü durur", async () => {
    let simdi = Date.now();
    const sira: string[] = [];
    const db = new Proxy(SOGUK, {
      get(hedef, ad) {
        if (ad === "prepare") return (m: string) => ((EK_SORU.test(m) ? ((simdi += 2_000), sira.push("ek")) : 0), hedef.prepare(m));
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const arsiv = sahteBaglam({ env: Object.create(env, { ARSIV_SOGUK: { value: db, enumerable: true } }) as typeof env });
    const nolar = ["2025/880", "2025/881", "2025/882"];
    for (const karar_no of nolar) await sogukSatiri({ karar_no });
    const beklemeler = arsivBeklemeleri(() => false);
    const bekci = new SahteBekci().yanit("bedesten", "ara", () => (sira.push("canlı"), arama([])));
    const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv, saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) } }), { atiflar: nolar.map((karar_no, i) => ({ ...YARGITAY, esas_no: `2024/51${3 + i}`, karar_no })) }));
    expect(nolar.map((_, i) => hukum(z, i)[2])).toEqual(["kunye_uyusmaz", "kunye_uyusmaz", "bulunamadi"]);
    expect(sonuc(z, 2).var).toBe(false);
    expect(sira).toEqual(["canlı", "canlı", "canlı", "ek", "ek"]);
    expect(beklemeler).toEqual([3_000, 3_000, 3_000, 3_000, 1_000]);
  });

  test.each([
    ["süre hepsine yeter", 0, [3, 5, 6, 1, 2, 4]],
    ["süre yalnız üç soruya yeter", Math.ceil(KUNYE_ARSIV_BUTCESI_MS / 3), [3, 5, 6]],
  ])("ek soruların süresi önce hükmü bu soruya bağlı atıflara gider (canlı «yok» ya da erişilemedi), sonra yalnız not alacaklara; her öbekte atıf sırası: %s", async (_ad, soruMs, sirayla) => {
    const yargitay = (esas_no: string, karar_no: string) => ({ ...YARGITAY, esas_no, karar_no });
    // Her atfın karar numarası arşivde yakın bir esasın. 1 ve 4: canlıda o esasta başka karar var; 2: numarası okunamayan kayıt; 3 ve 6: canlıda yok; 5: canlı erişilemedi.
    const atiflar = [yargitay("2024/700", "2025/100"), DANISTAY, YAKIN, yargitay("2024/701", "2025/101"), yargitay("2024/531", "2025/882"), yargitay("2024/541", "2025/883")];
    for (const [i, esas_no] of ["2024/7001", "2024/1501", "2024/512", "2024/7011", "2024/513", "2024/514"].entries())
      await sogukSatiri({ esas_no, karar_no: atiflar[i]!.karar_no, ...(i === 1 ? { source: "danistay", daire: DANISTAY.daire } : {}) });
    const kaynak = (kayitlar: (sira: number) => Sonuc[]) => (istek: CagriIstegi) => {
      const sira = (istek.govde as { esas_sira: number }).esas_sira;
      return sira === 531 ? hata("baglanti_kesildi") : arama(kayitlar(sira));
    };
    const bekci = new SahteBekci()
      .yanit("yargitay", "ara", kaynak((sira) => (sira === 700 || sira === 701 ? [karar({ kimlik: `yargitay:U${sira}`, daire: "9. Hukuk Dairesi", esas_no: `2024/${sira}`, karar_no: "2025/7000", karar_tarihi: "2025-04-08", tr_uri: null })] : [])))
      .yanit("bedesten", "ara", kaynak((sira) => (sira === 1500 ? [karar({ kaynak: "bedesten", kimlik: "bedesten:ARA", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: DANISTAY.daire, esas_no: DANISTAY.esas_no, karar_no: "-", karar_tarihi: "2025-02-10", tr_uri: null })] : [])));
    const ARSIVIN = ["bilinmiyor", false, "kunye_uyusmaz", "arsiv"];
    const UYUSMAZ = [true, false, "kunye_uyusmaz", undefined];
    let simdi = Date.now();
    const sorulan: number[] = [];
    const db = new Proxy(SOGUK, {
      get(hedef, alan) {
        if (alan === "prepare")
          return (m: string) => {
            const ifade = hedef.prepare(m);
            if (!EK_SORU.test(m)) return ifade;
            simdi += soruMs;
            return { bind: (...bag: unknown[]) => (sorulan.push(1 + atiflar.findIndex((a) => bag.includes(a.karar_no))), ifade.bind(...bag)) };
          };
        const v = Reflect.get(hedef, alan, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const arsiv = sahteBaglam({ env: Object.create(env, { ARSIV_SOGUK: { value: db, enumerable: true } }) as typeof env });
    const z = gecerli(await kunyeDogrula(baglam(bekci, { arsiv, saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) } }), { atiflar }));
    // Süre yetmezse eksilen nottur, hüküm değil: iki durumda da hükümler aynı.
    expect(atiflar.map((_, i) => hukum(z, i).slice(0, 4))).toEqual([UYUSMAZ, ["bilinmiyor", "bilinmiyor", null, undefined], ARSIVIN, UYUSMAZ, ARSIVIN, ARSIVIN]);
    expect(sorulan).toEqual(sirayla);
    expect(notlar(z).flatMap((n) => (n.includes(YAKIN_NOTU) ? [Number(/^atif_(\d+)/.exec(n)?.[1])] : []))).toEqual([...sirayla].sort());
  });

  test("son sorusu yanıtsız kalan arşiv ek soruda uyanana kadar beklenir (8 sn); çağrının kalan süresini aşmaz", async () => {
    await sogukSatiri();
    const { arsiv, beklemeler } = uyuyanArsiv((soru) => soru === 2); // ikinci atfın önden sorusu askıda; onu canlı bulur
    const z = gecerli(await kunyeDogrula(baglam(canliBulur(), { arsiv }), { atiflar: [{ ...YAKIN, esas_no: "2024/5122" }, YARGITAY] }));
    expect([hukum(z)[2], hukum(z, 1)[0]]).toEqual(["kunye_uyusmaz", true]);
    expect(saniye(beklemeler)).toEqual([3, 3, 8]);

    vi.mocked(globalThis.setTimeout).mockRestore();
    let simdi = Date.now();
    const bitis = simdi + 50_000;
    const sureler = arsivBeklemeleri(() => false);
    const bekci = new SahteBekci().yanit("bedesten", "ara", () => ((simdi = bitis - 2_000), arama([])));
    const son = gecerli(await kunyeDogrula(baglam(bekci, { saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) } }), { atiflar: [YAKIN] }));
    expect([hukum(son)[2], sureler]).toEqual(["kunye_uyusmaz", [3_000, 1_500]]);
  });

  // Tur 6: yanlış yazılan esas çoğunlukla başka bir gerçek karara düşer. Canlıda E. 2024/521 gerçek bir karardır (K. 2025/700); atfın karar numarası (2025/880) arşivde E. 2024/512'nindir.
  describe("canlı aynı esasta başka karar gösterdiyse de sorulur (tur 6)", () => {
    const CANLIDAKI = { kimlik: "yargitay:U521", daire: "9. Hukuk Dairesi", esas_no: "2024/521", karar_no: "2025/700", karar_tarihi: "2025-04-08", resmi_link: "https://ornek.test/karar/u521", tr_uri: null };
    /** Canlı yalnız E. 2024/521'de kayıt gösterir, öbür esaslara kesin boş yanıt verir. */
    const uyusmaz = (karar_no = CANLIDAKI.karar_no) =>
      new SahteBekci().yanit("yargitay", "ara", (istek) => arama((istek.govde as { esas_sira?: number }).esas_sira === 521 ? [karar({ ...CANLIDAKI, karar_no })] : []));
    const araKarar = (karar_tarihi: string) =>
      new SahteBekci().yanit("bedesten", "ara", arama([karar({ kaynak: "bedesten", kimlik: "bedesten:ARA", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: DANISTAY.daire, esas_no: DANISTAY.esas_no, karar_no: "-", karar_tarihi, resmi_link: "https://ornek.test/karar/ara", tr_uri: null })]));
    const UYUSMAZ = [true, false, "kunye_uyusmaz", undefined, CANLIDAKI.resmi_link];
    const KANITLANMADI = "Hiçbirinin aranan karar olduğu kanıtlanmadı: ikisini de karar_getir ile okuyup karşılaştırın";
    const canlidaki = (karar_no: string) => `E. 2024/521, K. ${karar_no}, tarih 2025-04-08, kimlik "yargitay:${karar_no}"`;
    const sor = async (bekci: SahteBekci, atiflar: Record<string, unknown>[], arsiv = ab): Promise<Zarf> => gecerli(await kunyeDogrula(baglam(bekci, { arsiv }), { atiflar }));
    /** Aynı çağrı, arşivde kayıt yokken ve `kur`dan sonra: eklenen notlar ve uyarılar. Hüküm alanları her durumda birebir aynı kalmalıdır. */
    const farki = async (canli: () => SahteBekci, atiflar: Record<string, unknown>[], kur: () => Promise<unknown>) => {
      const once = await sor(canli(), atiflar);
      await kur();
      const z = await sor(canli(), atiflar);
      expect(z.sonuclar).toEqual(once.sonuclar);
      expect(z.agent_action_hint).toBe(once.agent_action_hint);
      return { z, not: notlar(z).filter((n) => !notlar(once).includes(n)), uyari: z.uyari.filter((u) => !once.uyari.includes(u)), kayip: notlar(once).filter((n) => !notlar(z).includes(n)) };
    };

    test.each([["alıntısız", {}], ["alıntılı", { alinti: "kira bedelinin tespiti" }], ["tarihi arşivdekiyle aynı", { tarih: "2025-06-03" }]])(
      "esası yakın kayıt: hüküm alanları değişmez; not iki kararı da künyesi ve kimliğiyle yazar, bağlantının hangisine ait olduğunu söyler (%s)",
      async (_ad, ek) => {
        const { z, not, uyari, kayip } = await farki(() => uyusmaz(), [{ ...YAKIN, ...ek }], () => sogukSatiri({ corpus_id: "yargitay:77" }));
        expect(hukum(z)).toEqual(UYUSMAZ);
        expect([uyari, kayip]).toEqual([["eslesme_belirsiz"], []]);
        expect(not).toEqual([
          'atif_1: karar numarası arşivde aynı dairede yakın bir esasla kayıtlı: esas numarası yanlış yazılmış olabilir (arşivdeki karar: E. 2024/512, K. 2025/880, tarih 2025-06-03, kimlik "korpus:yargitay:77") ya da karar numarası yanlış yazılmış olabilir (canlıdaki karar: E. 2024/521, K. 2025/700, tarih 2025-04-08, kimlik "yargitay:U521"). Verilen bağlantı canlıdaki kararındır. ' +
            KANITLANMADI,
        ]);
      },
    );

    test("canlı numarası okunamayan kayıt gösterdiyse not onu ikinci olasılık sayar; kaydın tarihi atıfla çelişiyorsa yalnız arşivdeki yazılır, bağlantı verilmediği söylenir", async () => {
      const yaz = () => sogukSatiri({ corpus_id: "danistay:78", source: "danistay", daire: DANISTAY.daire, esas_no: "2024/1501", karar_no: DANISTAY.karar_no });
      const ARSIVDEKI = 'karar numarası arşivde aynı dairede yakın bir esasla kayıtlı: esas numarası yanlış yazılmış olabilir (arşivdeki karar: E. 2024/1501, K. 2025/300, tarih 2025-06-03, kimlik "korpus:danistay:78")';
      const aday = await farki(() => araKarar("2025-02-10"), [DANISTAY], yaz);
      expect(hukum(aday.z)).toEqual(["bilinmiyor", "bilinmiyor", null, undefined, "https://ornek.test/karar/ara"]);
      expect(aday.not).toEqual([`atif_1: ${ARSIVDEKI} ya da aranan, canlıdaki numarası okunamayan kayıt olabilir (E. 2024/1500, tarih 2025-02-10, kimlik "bedesten:ARA"). Verilen bağlantı canlıdaki kaydındır. ${KANITLANMADI}`]);
      await SOGUK.prepare("DELETE FROM kunye").run();
      const adaysiz = await farki(() => araKarar("2024-11-05"), [DANISTAY], yaz);
      expect(hukum(adaysiz.z)).toEqual(["bilinmiyor", "bilinmiyor", "bulunamadi", undefined, null]);
      expect([adaysiz.not, adaysiz.uyari]).toEqual([[`atif_1: ${ARSIVDEKI}. Bağlantı verilmedi. Aranan karar olduğu kanıtlanmadı: metnini karar_getir ile okuyup karşılaştırın`], ["eslesme_belirsiz"]]);
    });

    test.each<[string, Record<string, unknown>, () => Promise<unknown>]>([
      ["esası uzak", {}, () => sogukSatiri({ esas_no: "2019/44" })],
      ["esası yakın ama tarihi farklı", { tarih: "2025-01-15" }, () => sogukSatiri()],
      ["esası uzak, tarihi aynı", { tarih: "2025-06-03" }, () => sogukSatiri({ esas_no: "2019/44" })],
      ["iki ayrı esas, biri yakın", {}, async () => (await sogukSatiri(), sogukSatiri({ esas_no: "2019/44" }))],
      ["karar numarası başka dairenin", {}, () => sogukSatiri({ daire: "12. Hukuk Dairesi" })],
    ])("sessiz kalır, zarf birebir aynıdır: %s", async (_ad, ek, kur) => {
      const { z, not, uyari, kayip } = await farki(() => uyusmaz(), [{ ...YAKIN, ...ek }], kur);
      expect([hukum(z), not, uyari, kayip]).toEqual([UYUSMAZ, [], [], []]);
    });

    test("aynı karar numarasını anan atıflar tek soruyu paylaşır; canlı «yok» ve «uyuşmuyor» atıfları birlikte de kendi hükmünü alır", async () => {
      await sogukSatiri();
      const { arsiv, sorgular } = sayanArsiv();
      const z = await sor(uyusmaz(), [YAKIN, { ...YAKIN, alinti: "kira bedelinin tespiti" }, { ...YAKIN, esas_no: "2024/5122" }, UZAK], arsiv);
      expect([0, 1, 2, 3].map((i) => hukum(z, i).slice(0, 4))).toEqual([UYUSMAZ.slice(0, 4), UYUSMAZ.slice(0, 4), ["bilinmiyor", false, "kunye_uyusmaz", "arsiv"], YOK.slice(0, 4)]);
      expect(notlar(z).filter((n) => n.includes(YAKIN_NOTU))).toEqual([expect.stringMatching(/^atif_1, atif_2: .*canlıdaki karar: E\. 2024\/521/), expect.stringMatching(/^atif_3: .*Bağlantısı verilen kaydın/)]);
      expect(ekSoru(sorgular)).toBe(1);
    });

    test.each<[string, string[], Record<string, unknown>, string, string]>([
      ["bağlantı uzak olanın", ["2025/700", "2025/808"], {}, "2025/808", `ikisinin de değildir, canlıdaki öbür kararındır (${canlidaki("2025/700")})`],
      ["bağlantı yakın olanın", ["2025/808", "2025/700"], {}, "2025/808", "canlıdaki kararındır"],
      ["ikisi de yakın: bağlantısı verilen", ["2025/881", "2025/808"], {}, "2025/881", "canlıdaki kararındır"],
      ["yakın olan yok: bağlantısı verilen", ["2025/700", "2025/701"], {}, "2025/700", "canlıdaki kararındır"],
      ["yakın olanın tarihi çelişiyor: bağlantısı verilen", ["2025/700", "2025/808"], { tarih: "2025-06-03" }, "2025/700", "canlıdaki kararındır"],
    ])("canlı aynı esasta birden fazla karar gösterdiyse not, karar numarası atıftakine yakın olanı yazar; hüküm ve bağlantı değişmez, bağlantı başka kararınsa not söyler: %s", async (_ad, kararlar, ek, yazilan, baglanti) => {
      const link = (karar_no: string) => `https://ornek.test/karar/${karar_no}`;
      const kayitlar = kararlar.map((karar_no) => karar({ ...CANLIDAKI, kimlik: `yargitay:${karar_no}`, karar_no, resmi_link: link(karar_no) }));
      const canli = () => new SahteBekci().yanit("yargitay", "ara", (istek) => arama((istek.govde as { esas_sira?: number }).esas_sira === 521 ? kayitlar : []));
      const { z, not } = await farki(canli, [{ ...YAKIN, ...ek }], () => sogukSatiri({ corpus_id: "yargitay:77", karar_tarihi: null })); // kayıtta olmayan tarih yazılmaz
      expect(hukum(z)).toEqual([...UYUSMAZ.slice(0, 4), link(kararlar[0]!)]);
      expect(not).toEqual([
        `atif_1: karar numarası arşivde aynı dairede yakın bir esasla kayıtlı: esas numarası yanlış yazılmış olabilir (arşivdeki karar: E. 2024/512, K. 2025/880, kimlik "korpus:yargitay:77") ya da karar numarası yanlış yazılmış olabilir (canlıdaki karar: ${canlidaki(yazilan)}). Verilen bağlantı ${baglanti}. ${KANITLANMADI}`,
      ]);
    });

    test("canlıda numarası okunamayan kaydın yanında karar numarası atıftakine yakın bir karar varsa üçü de yazılır; arşive bakılamadıysa yakınlık söylenmez", async () => {
      const NUMARALI = { kaynak: "bedesten", kimlik: "bedesten:NUM", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: DANISTAY.daire, esas_no: DANISTAY.esas_no, karar_no: "2025/330", karar_tarihi: "2025-05-06", resmi_link: "https://ornek.test/karar/num", tr_uri: null } as const;
      const iki = () => new SahteBekci().yanit("bedesten", "ara", arama([karar({ ...NUMARALI, kimlik: "bedesten:ARA", karar_no: "-", karar_tarihi: "2025-02-10", resmi_link: "https://ornek.test/karar/ara" }), karar(NUMARALI)]));
      const { z, not } = await farki(iki, [DANISTAY], () => sogukSatiri({ corpus_id: "danistay:78", source: "danistay", daire: DANISTAY.daire, esas_no: "2024/1501", karar_no: DANISTAY.karar_no }));
      expect(hukum(z)).toEqual(["bilinmiyor", "bilinmiyor", null, undefined, "https://ornek.test/karar/ara"]);
      expect(not).toEqual([
        'atif_1: karar numarası arşivde aynı dairede yakın bir esasla kayıtlı: esas numarası yanlış yazılmış olabilir (arşivdeki karar: E. 2024/1501, K. 2025/300, tarih 2025-06-03, kimlik "korpus:danistay:78") ya da karar numarası yanlış yazılmış olabilir (canlıdaki karar: E. 2024/1500, K. 2025/330, tarih 2025-05-06, kimlik "bedesten:NUM") ya da aranan, canlıdaki numarası okunamayan kayıt olabilir (E. 2024/1500, tarih 2025-02-10, kimlik "bedesten:ARA"). ' +
          `Verilen bağlantı canlıdaki numarası okunamayan kaydındır. ${KANITLANMADI.replace("ikisini", "üçünü")}`,
      ]);
      const YAKINLIK = "aynı esasta kayıtlı karar_no: 2025/330 (2025-05-06); 2025/330 atıftakine bir yazım hatası kadar yakın: karar numarası yanlış yazılmış olabilir, ama verilen bağlantı başka bir kaydındır";
      expect(notlar(z).join("\n")).toContain(YAKINLIK);
      const bakilamadi = await sor(iki(), [DANISTAY], uyuyanArsiv(() => true, D1_HATASI).arsiv);
      expect(notlar(bakilamadi).join("\n")).toContain("aynı esasta kayıtlı karar_no: 2025/330 (2025-05-06); ");
      expect(notlar(bakilamadi).join("\n")).not.toContain("yazım hatası");
    });

    test("iki işaret birden varsa ikisi de yazılır: kayıttaki karar numarası da atıftakine yakın", async () => {
      const { not, uyari, z } = await farki(() => uyusmaz("2025/808"), [YAKIN], () => sogukSatiri());
      expect(uyari).toEqual(["eslesme_belirsiz"]);
      expect(not).toEqual([expect.stringContaining("arşivdeki karar: E. 2024/512")]);
      expect(notlar(z).filter((n) => n.includes("künye uyuşmuyor"))).toEqual([expect.stringContaining("2025/808 atıftakine bir yazım hatası kadar yakın: karar numarası yanlış yazılmış olabilir")]);
    });
  });
});

// --- birim: arsivdenKararKunyesi -------------------------------------------------------------------------------------------

describe("arsivdenKararKunyesi (arşiv künye kolu, birim)", () => {
  const hedef = { uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880", source: "yargitay" as const, daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880" };

  test("sıcak önce, soğuk ikinci; hiçbirinde yoksa 'yok' (yokluk kanıtı değil)", async () => {
    expect(await arsivdenKararKunyesi(ab, hedef)).toEqual({ durum: "yok" });

    await sogukSatiri();
    const soguk = await arsivdenKararKunyesi(ab, hedef);
    expect(soguk).toMatchObject({ durum: "bulundu", kolu: "arsiv_soguk", alinma_zamani: null });

    await yazBelge(ab, sicakKarar(), "Sıcak karar.");
    const sicak = await arsivdenKararKunyesi(ab, hedef);
    expect(sicak).toMatchObject({ durum: "bulundu", kolu: "arsiv_sicak", alinma_zamani: ZAMAN });
    if (sicak.durum === "bulundu") expect(sicak.kunye).toMatchObject({ tip: "karar", esas_no: "2024/512", karar_no: "2025/880" });
  });

  test("bozuk sıcak künye kanıt değildir: soğuk dizine düşülür; soğukta da yoksa «yok» değil hatadır (kayıt var, künyesi okunamıyor)", async () => {
    await yazBelge(ab, sicakKarar(), "Sıcak karar.");
    const HATA = { durum: "hata", uyari: "arsiv_kolu_hata/kunye", sebep: "ayristirma" };
    for (const bozuk of ["{bozuk", '{"tip":"mevzuat"}', "null"]) {
      await DB.prepare("UPDATE belge SET kunye_json = ?2 WHERE kimlik = ?1").bind(hedef.uri, bozuk).run();
      expect(await arsivdenKararKunyesi(ab, hedef), bozuk).toEqual(HATA);
    }
    expect(await arsivdenKararKunyesi(ab, { ...hedef, daire: "x".repeat(5_000) })).toEqual(HATA); // soğukta aranamayan ad
    expect(await arsivdenKararKunyesi(ab, { ...hedef, uri: `${hedef.uri}1`, karar_no: "2025/8801" })).toEqual({ durum: "yok" });
    await sogukSatiri();
    expect(await arsivdenKararKunyesi(ab, hedef)).toMatchObject({ durum: "bulundu", kolu: "arsiv_soguk" });
  });

  test("türü karar olmayan ya da başka kaynaktaki satır eşleşmez: source ayrımı (yargitay ≠ danistay)", async () => {
    await sogukSatiri({ source: "danistay" });
    expect(await arsivdenKararKunyesi(ab, hedef)).toEqual({ durum: "yok" });
  });

  test("askıda D1: bütçe dolunca arsiv_kolu_hata/zaman_asimi döner (fırlatmaz)", async () => {
    const askidaDb = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") return () => ({ bind: () => ({ first: () => new Promise(() => undefined), all: () => new Promise(() => undefined) }) });
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const askida = Object.create(env, { ARSIV_SICAK: { value: askidaDb, enumerable: true } }) as typeof env;
    const r = await arsivdenKararKunyesi(sahteBaglam({ env: askida }), hedef, 30);
    expect(r).toEqual({ durum: "hata", uyari: "arsiv_kolu_hata/zaman_asimi", sebep: "zaman_asimi" });
    expect(KUNYE_KOLU_UYARILARI).toContain(r.durum === "hata" ? r.uyari : "arsiv_kolu_hata/kunye");
  });

  test("D1 hatası: arsiv_kolu_hata/beklenmeyen (fırlatmaz, ileti sızmaz)", async () => {
    const { db } = hataliDb(DB, /FROM belge WHERE kimlik/i);
    const r = await arsivdenKararKunyesi(sahteBaglam({ env: baglamEnv(db) }), hedef);
    expect(r).toEqual({ durum: "hata", uyari: "arsiv_kolu_hata/beklenmeyen", sebep: "baglanti_kesildi" });
  });
});

// --- toplu çağrının okuma payı ve karar numarasının sahibi (birim) ----------------------------------------------------------

describe("arşive bakılamadıysa neden ve sonuç ayrılır", () => {
  /** `soru` kadar büyük okumaya izin veren çağrı payı. */
  const payli = (soru: number, taban: typeof ab = ab): typeof ab => ({ ...taban, okumaPayi: { ayir: () => soru-- > 0, uzlastir: () => undefined } });
  const kotayiDoldur = () => DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", ab.saat()), D1_OKUMA_TAVANI_AYLIK).run();

  test("okuma_payi_bitince_aylik_kota_denmez: çağrının payı ile aylık kota ayrı söylenir; hüküm ve uyarı aynıdır", async () => {
    const AYLIK = "arşive bakılamadı (aylık okuma kotası dolu), karar orada olabilir";
    const PAY = "arşive bakılamadı (bu toplu çağrının arşiv okuma payı doldu), karar orada olabilir";
    const pay = gecerli(await kunyeDogrula(baglam(new SahteBekci(), { arsiv: payli(0) }), { atiflar: [YARGITAY] }));
    await kotayiDoldur();
    const kota = gecerli(await kunyeDogrula(baglam(new SahteBekci()), { atiflar: [YARGITAY] }));
    expect(notlar(pay).join("\n")).toContain(PAY);
    expect(notlar(pay).join("\n")).not.toContain("aylık");
    expect(notlar(kota)).toEqual(notlar(pay).map((n) => n.replace(PAY, AYLIK)));
    expect([pay.sonuclar, pay.uyari, pay.agent_action_hint]).toEqual([kota.sonuclar, kota.uyari, kota.agent_action_hint]);
  });

  test("arsivdenKararNoylaKunye: «kayıt yok» yalnız bakılınca denir; kota, pay, D1 hatası ve süre `bakilamadi`dır", async () => {
    const hedef = { source: "yargitay" as const, daire: "9. Hukuk Dairesi", karar_no: "2025/880" };
    const sor = (arsiv = ab, ms = 3_000) => arsivdenKararNoylaKunye(arsiv, hedef, ms);
    const soguklu = (all: () => Promise<never>) =>
      sahteBaglam({ env: Object.create(env, { ARSIV_SOGUK: { value: { prepare: () => ({ bind: () => ({ all }) }) }, enumerable: true } }) as typeof env });
    expect(await sor()).toEqual({ durum: "yok" });
    const k = await sogukSatiri({ corpus_id: "yargitay:77" });
    expect(await sor()).toMatchObject({ durum: "bulundu", kunye: { tip: "karar", esas_no: "2024/512", kimlik: "korpus:yargitay:77" } });
    // Dairesi boş atıf başka dairelerde aranmaz (karar_ara arar): bulunan, atıftaki karar olmayabilir.
    expect(await arsivdenKararNoylaKunye(ab, { source: "yargitay", daire: " ", karar_no: k.karar_no! }, 1_000)).toEqual({ durum: "bakilamadi", neden: "hata" });
    expect(await arsivdenKararKunyesi(ab, { uri: "tr://yargitay/x/1/1", source: "yargitay", daire: " ", esas_no: k.esas_no, karar_no: k.karar_no! })).toEqual({ durum: "yok" });
    expect(await sor(payli(0))).toEqual({ durum: "bakilamadi", neden: "cagri_payi" }); // sonraki çağrıda yeniden sorulur
    expect(await sor(soguklu(() => Promise.reject(new Error("sahte_d1_hatasi"))))).toEqual({ durum: "bakilamadi", neden: "hata" });
    expect(await sor(soguklu(() => new Promise<never>(() => undefined)), 30)).toEqual({ durum: "bakilamadi", neden: "sure" });
    await sogukSatiri({ esas_no: "2019/44" });
    expect(await sor()).toEqual({ durum: "belirsiz" }); // iki ayrı esas
    await kotayiDoldur();
    expect(await sor()).toEqual({ durum: "bakilamadi", neden: "kota" });
  });
});
