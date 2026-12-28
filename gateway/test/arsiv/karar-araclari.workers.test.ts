// Arşivin karar araçlarına bağlanması (Görev 12a): `karar_ara` arşiv kolu, `karar_getir` sıcak → soğuk → canlı, A4/A5 — Workers çalışma zamanında, tamamen yerel.
//
// Burada SAHTE yalnız dışa açılan dikişler: bekçi (`ctx.bekci`; canlı kaynak çağrıları), gömme/Vectorize (`sahteBaglam`) ve zaman. D1 (sıcak, soğuk), R2 (paketler), KV (künye önbelleği) gerçek yerel
// (miniflare). Ağ yoktur (global `fetch` casusu bir güvencedir). Metinler sentetiktir; TCKN geçerli sağlama toplamlı SENTETİK bir sayıdır (`10000000146`).

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kararGetirZarfi } from "../../src/araclar/karar";
import { FTS_SQL_KARAR, sicakNumarayla, terimKesmeNotu } from "../../src/arsiv/ara";
import { ftsSorgusu } from "../../src/arsiv/normal";
import { ADRES_DUZEYLERI, ADRES_KULLANILMADI_NOTU, ARSIV_KAYDI_BOZUK_BASKA_ADRES_NOTU, ARSIV_KAYDI_BOZUK_NOTU, ARSIV_KAYDI_OKUNAMADI_BASKA_ADRES_NOTU, ARSIV_KAYDI_OKUNAMADI_NOTU, arsivdenKararGetir, arsivKararAra, BASKA_KARAR_NOTU, BELGE_NO_BELIRSIZ_NOTU, DAIRESIZ_NOTU, IMLEC_NOTU, KARAR_DOGRULANAMADI_NOTU, KARAR_KOLU_UYARILARI, kararAlani, KIMLIK_DENETLENEMEDI_NOTU, KIMLIK_FARKLI_NOTU, KISMI_CANLI_NOTU, KISMI_SOGUK_NOTU, KUNYE_UYUSMADI_NOTU, korpusKimligiCoz, METIN_ARANMADI_NOTU, OKUMA_KOTASI_NOTU, onbellegeUygunKunye, sunumKolu, SUZGEC_SINIRI_NOTU, TUR_ALANLARI, TUR_DUZEYLERI, type ArsivGetirHedefi } from "../../src/arsiv/karar-kolu";
import { arsivKuyruguIsle } from "../../src/arsiv/kuyruk";
import { PaketYazici } from "../../src/arsiv/paket";
import { arsivMetni, belgeKimligi, sicakBelgeGetir } from "../../src/arsiv/sicak-depo";
import { daireNormal, KORPUS_EMSAL_ONEKI, KORPUS_KAYNAKLARI, korpusKunyesi } from "../../src/arsiv/soguk";
import { vektorle } from "../../src/arsiv/vektor";
import { donemBasi } from "../../src/arsiv/kota";
import { D1_OKUMA_TAVANI_AYLIK, type ArsivMesaji, type SogukKunye } from "../../src/arsiv/tipler";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import { DerinlikHatasi } from "../../src/derinlik";
import type { Env } from "../../src/env";
import { arsivAl, federasyonAra, GirdiHatasi, kararGetir, KIMLIK_ARSIV_NOTU, type FederasyonBaglami, type KararAraGirdisi } from "../../src/federasyon";
import { kunyeBul, kunyeKaydet } from "../../src/kunye-onbellek";
import { sha256Hex } from "../../src/ozet";
import { arsivToplamNotu, Zarf } from "../../src/zarf";
import type { Belge, CagriSonucu, Kunye, Sonuc } from "../../src/tipler";
import { ASAMA1_TURLERI, ayristir, kararUri, kunyedenUri } from "../../src/tr-uri";
import manifestler from "../../src/uretilen/manifestler.json";
import aktifJson from "../manifestler/aktif.json";
import { DB, SAAT, ZAMAN, baglamEnv, hataliDb, karar, sahteBaglam, temizle, yakinlikYaniti, yazBelge } from "./sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;
const R2 = env.ARSIV_PAKET;
const TCKN = "10000000146"; // sentetik, sağlama toplamı geçerli: maskelenmezse sızıntı olurdu
const KIRA_METNI = `Davacı kira alacağının tahsilini istemiştir. Davalı T.C. kimlik no ${TCKN}. Mahkeme davayı kısmen kabul etmiştir.`;

// --- düzen -----------------------------------------------------------------------------------------------------------------

type BekciKaydi = { kova: string; istek: CagriIstegi };
class SahteBekci {
  cagrilar: BekciKaydi[] = [];
  /** `kaynak/islem` → yanıt. Tanımsızsa boş arama sonucu. */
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

let beklenmeyen: string[];
const bekleyenler: Promise<unknown>[] = [];
const r2Anahtarlari: string[] = [];
const ab = sahteBaglam();

beforeEach(async () => {
  beklenmeyen = [];
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url;
    beklenmeyen.push(new URL(adres).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});

afterEach(async () => {
  await Promise.all(bekleyenler.splice(0));
  vi.restoreAllMocks();
  if (r2Anahtarlari.length > 0) await R2.delete(r2Anahtarlari.splice(0));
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
const arkaPlanBitti = async (): Promise<void> => void (await Promise.all(bekleyenler.splice(0)));

function kapaliManifestler() {
  const kopya = structuredClone(aktifJson);
  for (const m of Object.values(kopya.kaynaklar)) m.durum = "kapali";
  return kopya;
}

let sayac = 0;
const benzersiz = (onek: string): string => `${onek}${Date.now().toString(36)}${++sayac}`;

/** Yargıtay REST'in canlı künyesi (`tr_uri` dolu): arşivdeki `karar()` ile AYNI karar (daire, esas, karar numarası). */
const canliKarar = (uuid: string, ozel: Record<string, unknown> = {}) =>
  karar({ kimlik: `yargitay:${uuid}`, daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: `https://karararama.yargitay.gov.tr/${uuid}`, tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880", ...ozel });

async function canliBelge(k: Sonuc, metin: string): Promise<Belge> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  return { kunye: k, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: null, uyarilar: [] };
}

/** Soğuk katman: metni pakete yazar, R2'ye koyar, künyeyi D1'e ekler. Dönen künye gerçek `raw_sha256` taşır. */
async function sogukKur(i: number, metin: string, ozel: Partial<SogukKunye> = {}): Promise<SogukKunye> {
  const anahtar = `t12a-${benzersiz("paket")}`;
  const yazici = new PaketYazici();
  const a = await yazici.ekle(metin);
  await R2.put(anahtar, yazici.bitir());
  r2Anahtarlari.push(anahtar);
  const k: SogukKunye = {
    corpus_id: `yargitay:${7000 + i}`,
    source: "yargitay",
    daire: "3. Hukuk Dairesi",
    esas_no: `2023/${100 + i}`,
    karar_no: `2024/${200 + i}`,
    karar_tarihi: "2024-03-15",
    metin_uzunlugu: [...metin].length,
    maskeli_sayisi: 0,
    paket: anahtar,
    ofset: a.ofset,
    uzunluk: a.uzunluk,
    raw_sha256: await sha256Hex(metin),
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

const SOGUK_METIN = "Sentetik soğuk karar metni: kira alacağı davasında temyiz isteminin reddine karar verildi.";

// --- brief testleri --------------------------------------------------------------------------------------------------------

describe("karar_ara / karar_getir arşiv kolu (Görev 12a)", () => {
  test("canli_ve_arsiv_ayni_karar_canli_kazanir_maske_korunur (Review Focus 5)", async () => {
    // Arşivde (sıcak) AYNI karar: metni kişisel veri taşır (TCKN); belgeYaz maskeler. Arşivde ayrıca canlıda OLMAYAN ikinci bir karar var.
    const ayni = karar({ kimlik: "yargitay:AAA", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://ornek.test/a" });
    const yalnizArsiv = karar({ kimlik: "yargitay:BBB", daire: "3. Hukuk Dairesi", esas_no: "2022/9", karar_no: "2023/10", karar_tarihi: "2023-02-01", resmi_link: "https://ornek.test/b" });
    await yazBelge(ab, ayni, KIRA_METNI);
    await yazBelge(ab, yalnizArsiv, "Kira alacağı konusunda ikinci sentetik karar metni.");
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canliKarar("AAA")]));

    const zarf = await federasyonAra(baglam(bekci), { metin: "kira alacağı", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] });

    const ogeler = zarf.sonuclar.filter((s) => s.tip === "karar");
    const ayniOge = ogeler.filter((o) => o.tr_uri === "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880");
    expect(ayniOge).toHaveLength(1); // tekrar yok
    expect(ayniOge[0]).toMatchObject({ kimlik: "yargitay:AAA", kaynak: "yargitay", kaynak_kolu: "canli" }); // CANLI kopya kazandı
    expect(ayniOge[0]!.resmi_link).toBe("https://karararama.yargitay.gov.tr/AAA"); // canlı künye alanları korundu (arşivdeki bağ değil)
    expect(ayniOge[0]).toMatchObject({ alinma_zamani: ZAMAN }); // `alinma_zamani` arşivden de yazıldı
    expect(typeof (ayniOge[0] as { arsiv_skoru?: number }).arsiv_skoru).toBe("number");
    const arsivOnly = ogeler.find((o) => o.kimlik === "yargitay:BBB");
    expect(arsivOnly).toMatchObject({ kaynak_kolu: "arsiv_sicak", tamlik: "tam", alinma_zamani: ZAMAN });
    expect(ogeler.indexOf(arsivOnly!)).toBeGreaterThan(ogeler.indexOf(ayniOge[0]!)); // canlı önce, arşiv ardına
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "arsiv")).toEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: 2 });
    expect(zarf.kaynak.split(",")).toContain("arsiv");
    expect(zarf.toplam).toBe(3); // canlı parçaların bildirdiği toplam (tekilleştirme öncesi: iki Yargıtay parçası × 1) + canlıda olmayan 1 arşiv sonucu

    // Maske: arşivdeki metin D1'de maskelidir; `karar_getir` onu AYNEN maskeli döner, ham TCKN hiçbir yerde yok.
    await arkaPlanBitti(); // `federasyonAra` canlı künyeyi KV önbelleğine arka planda yazar (gerçek akış): `yargitay:AAA` → künye → sıcak anahtarı
    const g2 = await kararGetir(baglam(bekci), { kimlik: "yargitay:AAA" });
    expect(g2.zarf.durum).toBe("sonuc_var");
    expect(g2.belge!.metin).toContain("[TCKN]");
    expect(g2.belge!.metin).not.toContain(TCKN);
    expect(JSON.stringify(g2.zarf)).not.toContain(TCKN);
    expect(JSON.stringify(zarf)).not.toContain(TCKN);
    expect(bekci.kaynaga("yargitay", "getir")).toHaveLength(0); // sıcaktan döndü: canlıya gidilmedi
  });

  test("karar_getir_arsiv_once_canliya_gitmez", async () => {
    const k = canliKarar(benzersiz("U"));
    await yazBelge(ab, k, KIRA_METNI);
    await kunyeKaydet(env, [k]); // `yargitay:<uuid>` → künye → sıcak anahtarı (tr://…)
    const bekci = new SahteBekci();

    // 1) Kimlikle (künye önbellekte)
    const a = await kararGetir(baglam(bekci), { kimlik: k.kimlik });
    expect(a.zarf.durum).toBe("sonuc_var");
    expect(a.zarf.kaynak).toBe("arsiv");
    expect(a.zarf.kaynaklar_durumu).toEqual([{ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: null }]);
    expect(a.zarf.belgeler[0]!.kunye).toMatchObject({ kimlik: k.kimlik, kaynak_kolu: "arsiv_sicak", tamlik: "tam", alinma_zamani: ZAMAN });
    expect(a.belge!.ham_sha256).toBe(await sha256Hex(a.belge!.metin)); // sunulan metnin özeti
    expect(a.zarf.agent_action_hint).toBe("auto_proceed");

    // 2) `tr_uri` ile (sıcak birincil anahtar)
    const b = await kararGetir(baglam(bekci), { tr_uri: k.tr_uri! });
    expect(b.zarf.durum).toBe("sonuc_var");
    expect(b.zarf.kaynak).toBe("arsiv");

    // Sahte bekçi HİÇ çağrılmadı (ne `getir` ne künye `ara`); read-through da yok (hiçbir ham yazımı/kuyruk işi doğmadı).
    expect(bekci.cagrilar).toEqual([]);
  });

  test("karar_getir_korpus_kimligi: soğuktan döner, kaynak_kolu arsiv_soguk; sıcağa arka planda alınır ve ikinci okuma sıcaktan gelir", async () => {
    const k = await sogukKur(1, SOGUK_METIN);
    const bekci = new SahteBekci();
    const kimlik = `korpus:${k.corpus_id}`; // korpus:yargitay:7001

    const ilk = await kararGetir(baglam(bekci), { kimlik });
    expect(ilk.zarf.durum).toBe("sonuc_var");
    expect(ilk.zarf.kaynak).toBe("arsiv");
    expect(ilk.belge!.metin).toBe(SOGUK_METIN);
    expect(ilk.zarf.belgeler[0]!.kunye).toMatchObject({ kimlik, kaynak: "korpus", kaynak_kolu: "arsiv_soguk", tamlik: "tam", resmi_link_turu: "arama_sayfasi", mahkeme: "Yargıtay" });
    expect(ilk.belge!.ham_sha256).toBe(k.raw_sha256);
    expect(bekci.cagrilar).toEqual([]);

    // Ek 4: `sicagaAl` `belgeYaz`a bağlıdır; `ham_sha256 = raw_sha256`, `kaynak_kolu = arsiv_soguk`, `kaynak_veri` korpus atfıdır.
    await arkaPlanBitti();
    const kunye = korpusKunyesi(k);
    const satir = await DB.prepare("SELECT kimlik, kaynak_kolu, tamlik, ham_sha256, kaynak_veri FROM belge WHERE kimlik = ?1")
      .bind(belgeKimligi(kunye))
      .first<{ kimlik: string; kaynak_kolu: string; tamlik: string; ham_sha256: string; kaynak_veri: string }>();
    expect(satir).toMatchObject({ kaynak_kolu: "arsiv_soguk", tamlik: "tam", ham_sha256: k.raw_sha256 });
    expect(JSON.parse(satir!.kaynak_veri)).toMatchObject({ corpus_id: k.corpus_id });
    expect((await sicakBelgeGetir(ab, belgeKimligi(kunye)))?.metin).toContain("kira alacağı");

    // R2 paketi kalksa da ikinci okuma SICAKTAN gelir (soğuk R2 okuması yok); sunulan kol `arsiv_soguk` kalır (sıcağa giriş kolu).
    await R2.delete(k.paket);
    const ikinci = await kararGetir(baglam(bekci), { kimlik });
    expect(ikinci.zarf.durum).toBe("sonuc_var");
    expect(ikinci.zarf.belgeler[0]!.kunye).toMatchObject({ kaynak_kolu: "arsiv_soguk" });
    expect(ikinci.belge!.metin).toContain("kira alacağı");
  });

  test("karar_getir_tr_uri_soguga_duser: sıcakta yok → soğuk künye (daire, esas, karar) tek eşleşme", async () => {
    const k = await sogukKur(2, SOGUK_METIN, { daire: "9. Hukuk Dairesi", esas_no: "2021/55", karar_no: "2022/66" });
    const bekci = new SahteBekci();
    const r = await kararGetir(baglam(bekci), { tr_uri: "tr://yargitay/9-hukuk-dairesi/2021-55/2022-66" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(r.zarf.belgeler[0]!.kunye).toMatchObject({ kimlik: `korpus:${k.corpus_id}`, kaynak_kolu: "arsiv_soguk" });
    expect(bekci.cagrilar).toEqual([]);
  });

  test("canli_kapali_arsiv_doner_A4: bütün manifestler kapalıyken korpus kararı karar_getir ile döner; karar_ara arşiv sonucunu verir", async () => {
    const k = await sogukKur(3, SOGUK_METIN);
    const sicak = karar({ kimlik: "yargitay:SICAK1", daire: "3. Hukuk Dairesi", esas_no: "2022/9", karar_no: "2023/10", karar_tarihi: "2023-02-01", resmi_link: "https://ornek.test/s" });
    await yazBelge(ab, sicak, "Kira alacağı konulu sıcak sentetik karar.");
    const bekci = new SahteBekci();
    const kapali = baglam(bekci, { manifestler: kapaliManifestler() });

    const getir = await kararGetir(kapali, { kimlik: `korpus:${k.corpus_id}` });
    expect(getir.zarf.durum).toBe("sonuc_var");
    expect(getir.belge!.metin).toBe(SOGUK_METIN);
    expect(getir.zarf.belgeler[0]!.kunye).toMatchObject({ kaynak_kolu: "arsiv_soguk" });

    const ara = await federasyonAra(kapali, { metin: "kira alacağı" });
    expect(ara.durum).toBe("sonuc_var"); // canlı hiçbir kaynaktan sonuç yok; arşiv sonucu zarfı sonuçlu yapar
    expect(ara.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null))).toContain("yargitay:SICAK1");
    expect(ara.kaynaklar_durumu.find((x) => x.kaynak === "arsiv")).toMatchObject({ durum: "tamam" });
    expect(ara.kaynaklar_durumu.filter((x) => x.kaynak !== "arsiv").every((x) => x.durum === "erisilemedi" && x.sebep === "kaynak_aktif_degil")).toBe(true);
    expect(ara.agent_action_hint).toBe("proceed_with_caveat"); // canlı kaynaklar erişilemez: dürüst temkin
    expect(bekci.cagrilar).toEqual([]); // kapalı kaynağa istek gitmez
  });

  test("arsiv_hatasi_canliyi_bozmaz_A5: arşiv D1'i düşse de karar_ara canlı sonuçları AYNEN gelir; uyarı arsiv_kolu_hata/…; karar_getir canlıya düşer", async () => {
    const canli = canliKarar(benzersiz("C"));
    const kur = () => new SahteBekci().yanit("yargitay", "ara", arama([canli])).yanit("yargitay", "getir", { tamam: true, veri: undefined as never });

    const referans = await federasyonAra(baglam(kur(), { arsiv: null }), { metin: "kira alacağı" }); // arşiv kapalı: referans
    const { db, vurulan } = hataliDb(DB, /./);
    const bozuk = sahteBaglam({ env: baglamEnv(db) });
    const zarf = await federasyonAra(baglam(kur(), { arsiv: bozuk }), { metin: "kira alacağı" });

    expect(vurulan.sayi).toBeGreaterThan(0); // arşiv gerçekten denendi ve düştü
    expect(zarf.sonuclar).toEqual(referans.sonuclar); // canlı sonuçlar aynen
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.uyari.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "arsiv")).toMatchObject({ durum: "erisilemedi" });
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(referans.uyari.some((u) => u.startsWith("arsiv_"))).toBe(false);
    expect(JSON.stringify(zarf)).not.toContain("sahte_d1_hatasi"); // hata iletisi zarfa sızmaz

    // karar_getir: arşiv okunamadı → `arsiv` erisilemedi, zincir canlıya düşer ve canlı belge döner.
    const belge = await canliBelge(canli, "Canlı sentetik karar metni.");
    const bekci = new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: belge });
    await kunyeKaydet(env, [canli]);
    const g = await kararGetir(baglam(bekci, { arsiv: bozuk }), { kimlik: canli.kimlik });
    expect(g.zarf.durum).toBe("sonuc_var");
    expect(g.belge!.metin).toBe("Canlı sentetik karar metni.");
    expect(g.zarf.kaynaklar_durumu).toEqual([
      { kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi", toplam: null },
      { kaynak: "yargitay", durum: "tamam", sebep: null, toplam: null },
    ]);
    expect(bekci.kaynaga("yargitay", "getir")).toHaveLength(1);
    await arkaPlanBitti();
  });

  test("arşiv kolu beklenmedik biçimde FIRLATIRSA (arsivAra'nın kendi hata yönetiminin dışında) canlı kol yine bozulmaz: arsiv_kolu_hata/beklenmeyen", async () => {
    const canli = canliKarar(benzersiz("T"));
    const kur = () => new SahteBekci().yanit("yargitay", "ara", arama([canli]));
    const referans = await federasyonAra(baglam(kur(), { arsiv: null }), { metin: "kira alacağı" });
    // `arsivAra` ilk işi olarak `ab.saat()`i çağırır: fırlatan saat, kol hata yönetimine girmeden önce istisna verir.
    const patlayan = { ...ab, saat: () => { throw new Error("sahte_saat_hatasi"); } };
    const zarf = await federasyonAra(baglam(kur(), { arsiv: patlayan }), { metin: "kira alacağı" });
    expect(zarf.sonuclar).toEqual(referans.sonuclar);
    expect(zarf.uyari).toContain("arsiv_kolu_hata/beklenmeyen");
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "arsiv")).toEqual({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi", toplam: null });
    expect(JSON.stringify(zarf)).not.toContain("sahte_saat_hatasi");

    // karar_getir: arşiv istisnası zarfa `erisilemedi(arsiv)` olarak girer, zincir canlıya düşer.
    const belge = await canliBelge(canli, "Canlı sentetik karar metni.");
    const bekci = new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: belge });
    await kunyeKaydet(env, [canli]);
    const g = await kararGetir(baglam(bekci, { arsiv: { ...ab, env: { ...env, ARSIV_SICAK: undefined as never } } as never }), { kimlik: canli.kimlik });
    expect(g.zarf.durum).toBe("sonuc_var");
    expect(g.zarf.kaynak).toBe("arsiv,yargitay");
    expect(g.belge!.metin).toBe("Canlı sentetik karar metni.");
    await arkaPlanBitti();
  });

  test("eski_testler_arsiv_kapaliyla_aynen_gecer: arsiv:null arşiv bağlamalarına HİÇ dokunmaz; varsayılan çözümleme (arsivAl) bağlamaya göre açar/kapatır", async () => {
    const dokunulan: string[] = [];
    const izleyen = new Proxy(env, {
      get(hedef, ad, alici) {
        if (typeof ad === "string" && /^ARSIV_(SICAK|SOGUK|PAKET|VEKTOR)$/.test(ad)) dokunulan.push(ad);
        return Reflect.get(hedef, ad, alici);
      },
    });
    const canli = canliKarar(benzersiz("K"));
    const belge = await canliBelge(canli, "Canlı sentetik karar metni.");
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canli])).yanit("yargitay", "getir", { tamam: true, veri: belge });
    await kunyeKaydet(env, [canli]);

    // Kapalı: karar_ara + karar_getir
    const kapaliCtx = { ...baglam(bekci, { arsiv: null }), env: izleyen as unknown as typeof env };
    const ara = await federasyonAra(kapaliCtx, { metin: "kira alacağı" });
    const getir = await kararGetir(kapaliCtx, { kimlik: canli.kimlik });
    expect(dokunulan).toEqual([]);
    expect(ara.kaynaklar_durumu.map((k) => k.kaynak)).not.toContain("arsiv");
    expect(ara.uyari.some((u) => u.startsWith("arsiv_"))).toBe(false);
    expect(getir.zarf.kaynak).toBe("yargitay");

    // Varsayılan çözümleme (`arsivAl`): `arsiv` verilmedi ve `env`de ARSIV_SICAK var → üretim arşivi; `null` → kapalı; bağlama yok → kapalı.
    const { arsiv: _yok, ...varsayilan } = baglam(bekci);
    void _yok;
    expect(arsivAl({ ...varsayilan })?.env).toBe(env);
    expect(arsivAl({ ...varsayilan, arsiv: null })).toBeNull();
    expect(arsivAl({ ...varsayilan, env: { KUNYE_KV: env.KUNYE_KV, HAM: env.HAM } })).toBeNull();
    expect(arsivAl({ ...varsayilan, arsiv: ab })).toBe(ab);
    // N-1: üretim arşiv bağlamı kapının `arkaPlan`ını (ctx.waitUntil) taşır: bütçeyi aşan sorgunun kota mutabakatı yanıttan sonra da yaşar.
    const tasinan: Promise<unknown>[] = [];
    const is = Promise.resolve();
    arsivAl({ ...varsayilan, arkaPlan: (s) => void tasinan.push(s) })!.arkaPlan!(is);
    expect(tasinan).toEqual([is]);
    await arkaPlanBitti();
  });

  test("arsiv_bagi_olmayan_ortam_arsivi_kapali_sayar (sahte env: ARSIV_SICAK yok)", async () => {
    const bekci = new SahteBekci();
    const { arsiv: _yok, ...varsayilan } = baglam(bekci);
    void _yok;
    const sahteEnv = { KUNYE_KV: env.KUNYE_KV, HAM: env.HAM };
    const zarf = await federasyonAra({ ...varsayilan, env: sahteEnv }, { metin: "kira alacağı" });
    expect(zarf.kaynaklar_durumu.map((k) => k.kaynak)).not.toContain("arsiv");
  });
});

// --- ek maddeler (Görev 12a ekler) ---------------------------------------------------------------------------------------

describe("ekler", () => {
  test("ek 4: arşiv bozulması (raw_sha256 uyuşmuyor) kaynak_erisilemedi(arsiv, ayristirma) olur — ayristirma_kaymasi DEĞİL; sıcağa alınmaz; canlı yoluna düşülmez (korpus kimliği)", async () => {
    const k = await sogukKur(4, SOGUK_METIN, { raw_sha256: "f".repeat(64) });
    const bekci = new SahteBekci();
    const r = await kararGetir(baglam(bekci), { kimlik: `korpus:${k.corpus_id}` });
    expect(r.zarf.durum).toBe("kaynak_erisilemedi");
    expect(r.zarf.sebep).toBe("ayristirma");
    expect(r.zarf.sebep).not.toBe("ayristirma_kaymasi");
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "arsiv", durum: "erisilemedi", sebep: "ayristirma", toplam: null }]);
    expect(r.zarf.uyari).not.toContain("ayristirma_kaymasi_olasi");
    expect(r.zarf.sorgu_yorumu.notlar).toContain("ayrinti.arsiv: arsiv_paket");
    await arkaPlanBitti();
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>()).toEqual({ n: 0 }); // bozuk metin sıcağa girmedi
    expect(bekci.cagrilar).toEqual([]); // bekçi sayaçları/kanarya hiç etkilenmedi
  });

  test("ek 4: arkaPlan dikişi yoksa sıcağa alma BEKLENİR (söz salınmaz); varsa waitUntil'e verilir", async () => {
    const k = await sogukKur(5, SOGUK_METIN);
    const bekci = new SahteBekci();
    const { arkaPlan: _a, ...arkaPlansiz } = baglam(bekci);
    void _a;
    const r = await kararGetir(arkaPlansiz, { kimlik: `korpus:${k.corpus_id}` });
    expect(r.zarf.durum).toBe("sonuc_var");
    // Yanıt döndüğünde sıcak yazım TAMAMLANMIŞTIR (arkaPlan dikişi yok: beklendi).
    expect(await sicakBelgeGetir(ab, belgeKimligi(korpusKunyesi(k)))).not.toBeNull();

    const verilen: Promise<unknown>[] = [];
    const k2 = await sogukKur(6, SOGUK_METIN);
    await kararGetir(baglam(bekci, { arkaPlan: (s) => void verilen.push(s) }), { kimlik: `korpus:${k2.corpus_id}` });
    expect(verilen.length).toBeGreaterThan(0); // iş waitUntil'e (arkaPlan dikişine) verildi
    await Promise.all(verilen);
  });

  test("ek 4: sıcak tavan etkinken soğuk karar sıcağa alınmaz ve yanıta sicak_tavan uyarısı düşer (caveat DEĞİL)", async () => {
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES ('sicak_tavan', ?1, '2027-01-20T12:00:00.000+03:00')").bind(JSON.stringify({ size_after: 9e12 })).run();
    const k = await sogukKur(7, SOGUK_METIN);
    const r = await kararGetir(baglam(new SahteBekci()), { kimlik: `korpus:${k.corpus_id}` });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(r.zarf.uyari).toContain("sicak_tavan");
    expect(r.zarf.agent_action_hint).toBe("auto_proceed");
    await arkaPlanBitti();
    expect(await sicakBelgeGetir(ab, belgeKimligi(korpusKunyesi(k)))).toBeNull();
  });

  test("toplu yükleme alt tavanında (45 milyon) dururken soğuktan okunan karar yine sıcağa alınır", async () => {
    // Aylık D1 yazma sayacı `korpus-aktar` ile ortaktır; alt tavan yalnız onundur, kapı 47 milyona dek yazar.
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, 45000000)").bind(donemBasi("d1_yazilan_satir", SAAT)).run();
    const k = await sogukKur(8, SOGUK_METIN);
    expect((await kararGetir(baglam(new SahteBekci()), { kimlik: `korpus:${k.corpus_id}` })).zarf.durum).toBe("sonuc_var");
    await arkaPlanBitti();
    expect(await sicakBelgeGetir(ab, belgeKimligi(korpusKunyesi(k)))).not.toBeNull();
  });

  test("korpus kimliği arşivde yoksa http_404; arşiv kapalıysa kaynak_aktif_degil; biçim bozuksa girdi hatası", async () => {
    const yok = await kararGetir(baglam(new SahteBekci()), { kimlik: "korpus:yargitay:99999" });
    expect(yok.zarf.durum).toBe("kaynak_erisilemedi");
    expect(yok.zarf.sebep).toBe("http_404");
    const kapali = await kararGetir(baglam(new SahteBekci(), { arsiv: null }), { kimlik: "korpus:yargitay:99999" });
    expect(kapali.zarf.sebep).toBe("kaynak_aktif_degil");
    await expect(kararGetir(baglam(new SahteBekci()), { kimlik: "korpus:bilinmeyen:1" })).rejects.toBeInstanceOf(GirdiHatasi);
    await expect(kararGetir(baglam(new SahteBekci()), { kimlik: "korpus:yargitay:" })).rejects.toBeInstanceOf(GirdiHatasi);
    expect(korpusKimligiCoz("korpus:aym_norm:2020-1")).toEqual({ kaynak: "aym_norm", corpusId: "aym_norm:2020-1" });
    expect(korpusKimligiCoz("korpus:yargitay:../x")).toBeNull();
  });

  test("kısmi sıcak kayıt tam karar diye dönmez: canlıya düşülür", async () => {
    const k = canliKarar(benzersiz("P"));
    await yazBelge(ab, k, "Yalnız kısmi metin.", { tamlik: "kismi" });
    await kunyeKaydet(env, [k]);
    const belge = await canliBelge(k, "Canlı TAM sentetik karar metni.");
    const bekci = new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: belge });
    const r = await kararGetir(baglam(bekci), { kimlik: k.kimlik });
    expect(r.belge!.metin).toBe("Canlı TAM sentetik karar metni.");
    expect(r.zarf.kaynak).toBe("yargitay");
    expect(r.zarf.sorgu_yorumu.notlar.some((n) => n.includes("kısmi"))).toBe(true);
    await arkaPlanBitti();
  });

  test("dairesiz esas_no soğuk dizinin bütün dairelerinde aranır; canlıda olan karar bir kez gelir, not bütün dairelere bakıldığını söyler", async () => {
    const canli = canliKarar(benzersiz("E"));
    await sogukKur(41, SOGUK_METIN, { daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03" });
    await sogukKur(42, SOGUK_METIN, { daire: "5. Ceza Dairesi", esas_no: "2024/512", karar_no: "2025/11" });
    await sogukKur(43, SOGUK_METIN, { corpus_id: "danistay:43", source: "danistay", daire: "6. Daire", esas_no: "2024/512", karar_no: "2025/12" });
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canli]));
    const zarf = await federasyonAra(baglam(bekci), { esas_no: "2024/512" });
    expect(zarf.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null))).toEqual([canli.kimlik, "korpus:yargitay:7042", "korpus:danistay:43"]);
    expect(zarf.uyari).toEqual([]);
    expect(zarf.sorgu_yorumu.notlar).toContain(DAIRESIZ_NOTU);
    expect(zarf.agent_action_hint).toBe("auto_proceed");
    // Süzgeçler dairesiz aramada da uygulanır.
    const suzulen = async (g: Partial<KararAraGirdisi>) => idler(await federasyonAra(baglam(new SahteBekci()), { esas_no: "2024/512", ...g }));
    expect(await suzulen({ karar_no: "2025/12" })).toEqual(["korpus:danistay:43"]);
    expect(await suzulen({ alan: ["ceza"] })).toEqual(["korpus:yargitay:7042"]);
    expect(await suzulen({ tarih_bas: "2025-01-01", tarih_bit: "2025-12-31" })).toEqual(["korpus:yargitay:7041"]);
    expect(await suzulen({ mahkeme_duzeyi: ["istinaf"] })).toEqual([]);
  });

  test("R1 I-1: D1 okuma kotası dolu: karar_ara arşiv FTS'ini atlar (arsiv_kolu_atlandi/okuma_kotasi: hata ve caveat DEĞİL); canlı sonuçlar etkilenmez", async () => {
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    const canli = canliKarar(benzersiz("K"));
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canli]));
    const zarf = await federasyonAra(baglam(bekci), { metin: "kira alacağı" });
    expect(zarf.uyari).toContain("arsiv_kolu_atlandi/okuma_kotasi");
    expect(zarf.uyari.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(false);
    expect(zarf.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null))).toContain(canli.kimlik); // canlı kaynak etkilenmedi
    expect(zarf.agent_action_hint).toBe("auto_proceed"); // atlama temkin gerektirmez
    // Sayaç dolu kalır: reddedilen ayırma hiçbir şey eklemez.
    expect((await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>())!.kullanilan).toBe(D1_OKUMA_TAVANI_AYLIK);
  });

  test("N-2: D1 okuma kotası dolu: karar_getir zarfı atlamayı uyarı ve notla bildirir; canlı belge yine döner (caveat değil)", async () => {
    const k = canliKarar(benzersiz("N2"));
    await kunyeKaydet(env, [k]);
    const cagir = async () => kararGetir(baglam(new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: await canliBelge(k, "Canlı sentetik karar metni.") })), { kimlik: k.kimlik });
    const once = await cagir();
    await arkaPlanBitti();
    expect(once.zarf.uyari).not.toContain("arsiv_kolu_atlandi/okuma_kotasi"); // kota boşken sessiz
    await DB.prepare("DELETE FROM belge").run();
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    const r = await cagir();
    expect(r.belge!.metin).toBe("Canlı sentetik karar metni.");
    expect(r.zarf.uyari).toContain("arsiv_kolu_atlandi/okuma_kotasi");
    expect(r.zarf.sorgu_yorumu.notlar).toContain(OKUMA_KOTASI_NOTU);
    expect(r.zarf.agent_action_hint).toBe(once.zarf.agent_action_hint);
    await arkaPlanBitti();
  });

  test("N-8: 12'den fazla terimli karar_ara sorgusunda zarfın sorgu_yorumu.notlar'ı arşiv aramasının ilk 12 terimle yapıldığını söyler (sessiz kesme yok)", async () => {
    const uzun = "kira alacağı tahsil davası kiracı itiraz mahkeme karar somut uyuşmazlık kapsam değerlendirme gerekçe hüküm fer'i";
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canliKarar(benzersiz("N8"))]));
    const zarf = await federasyonAra(baglam(bekci), { metin: uzun });
    expect(zarf.sorgu_yorumu?.notlar.filter((n) => n.startsWith("arşiv araması"))).toEqual([terimKesmeNotu(ftsSorgusu(uzun).kesilen)]);
    const kisa = await federasyonAra(baglam(new SahteBekci().yanit("yargitay", "ara", arama([canliKarar(benzersiz("N8"))]))), { metin: "kira alacağı" });
    expect(kisa.sorgu_yorumu?.notlar.some((n) => n.startsWith("arşiv araması"))).toBe(false);
  });

  test("karar_ara boş dönerse ve soru arşivin son gününden sonrasını kapsıyorsa o gün notta yazar", async () => {
    await sogukKur(9, SOGUK_METIN, { corpus_id: "danistay:7009", source: "danistay", daire: "6. Daire", karar_tarihi: "2026-03-05" });
    const sor = async (g: Partial<KararAraGirdisi>): Promise<string[]> => {
      const zarf = await federasyonAra(baglam(new SahteBekci()), { metin: '+"imar planı"', daire: "6. Daire", ...g });
      expect(zarf.durum).toBe("sonuc_yok");
      return zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith("arsiv_sonu: "));
    };
    const [not, ...oburleri] = await sor({ tarih_bas: "2026-01-01", tarih_bit: "2026-12-31" });
    expect([not, oburleri]).toEqual([expect.stringContaining("Danıştay kararları 2026-03-05 gününe kadar"), []]);
    expect(not).toContain("sonrası arşivde eksiktir");
    expect(not).not.toContain("Yargıtay kararları");
    expect(await sor({ tarih_bas: "2018-01-01", tarih_bit: "2018-12-31" })).toEqual([]);
    expect(await sor({})).toEqual([not]); // tarih yazılmadıysa bugüne kadar sorulmuştur
    expect(await sor({ karar_no: "2018/12" })).toEqual([]); // karar numarasının yılı üst sınırdır
    expect(await sor({ tarih_bas: "2026-01-01", tarih_bit: "2026-12-31", daire: "9. Hukuk Dairesi" })).toEqual([]); // arşivde Yargıtay kararı yok
  });

  test("karar_ara soğuk kolu: daire + esas_no künye araması korpus künyesini döner (kaynak_kolu arsiv_soguk, tamlik tam)", async () => {
    const k = await sogukKur(8, SOGUK_METIN, { daire: "3. Hukuk Dairesi", esas_no: "2023/108", karar_no: "2024/208" });
    expect((await federasyonAra(baglam(new SahteBekci()), { daire: "3. Hukuk Dairesi", esas_no: "2023/0108" })).sonuclar.map((s) => (s as Kunye).kimlik)).toEqual([`korpus:${k.corpus_id}`]); // başı sıfırlı sıra aynı numaradır
    const zarf = await federasyonAra(baglam(new SahteBekci()), { daire: "3. Hukuk Dairesi", esas_no: "2023/108" });
    const oge = zarf.sonuclar.find((s) => "kimlik" in s && s.kimlik === `korpus:${k.corpus_id}`);
    expect(oge).toMatchObject({ kaynak: "korpus", kaynak_kolu: "arsiv_soguk", tamlik: "tam", resmi_link_turu: "arama_sayfasi" });
    expect(zarf.uyari.some((u) => u.startsWith("arsiv_kolu_"))).toBe(false);
  });

  test("karar_ara: 2. sayfada, bedesten_turler/mahkeme_turu verilince arşiv sorgulanmaz (sabit not); mahkeme_duzeyi süzgeci; boyut tavanı", async () => {
    const kira = (kimlik: string, ozel: Record<string, unknown> = {}) => karar({ kimlik, resmi_link: `https://ornek.test/${kimlik}`, ...ozel });
    await yazBelge(ab, kira("yargitay:Y1", { esas_no: "2020/1", karar_no: "2021/1" }), "Kira alacağı yüksek yargı kararı.");
    await yazBelge(ab, kira("emsal:I1", { tur: "ISTINAFHUKUK", mahkeme: "Bölge Adliye Mahkemesi", daire: "5. Hukuk Dairesi", esas_no: "2020/2", karar_no: "2021/2", kaynak: "bedesten" }), "Kira alacağı istinaf kararı.");
    const bekci = new SahteBekci();

    // süzgeç: yalnız istinaf → yüksek yargı arşiv sonucu ELENİR
    const istinaf = await federasyonAra(baglam(bekci), { metin: "kira alacağı", mahkeme_duzeyi: ["istinaf"] });
    const kimlikler = istinaf.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null));
    expect(kimlikler).toContain("emsal:I1");
    expect(kimlikler).not.toContain("yargitay:Y1");

    // atlama koşulları
    const atlayanlar: Array<Partial<KararAraGirdisi>> = [{ sayfa: 2 }, { bedesten_turler: ["YARGITAYKARARI"] }, { mahkeme_turu: ["Asliye Ticaret"], mahkeme_duzeyi: ["ilk_derece"] }];
    for (const girdi of atlayanlar) {
      const z = await federasyonAra(baglam(bekci), { metin: "kira alacağı", ...girdi });
      expect(z.kaynaklar_durumu.map((k) => k.kaynak), JSON.stringify(girdi)).not.toContain("arsiv");
      expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("arşiv kolu"))).toBe(true);
    }

    // boyut tavanı: `boyut: 1` yalnız 1 arşiv sonucu
    const tek = await federasyonAra(baglam(bekci), { metin: "kira alacağı", boyut: 1 });
    expect(tek.sonuclar.filter((s) => "kaynak_kolu" in s && s.kaynak_kolu === "arsiv_sicak")).toHaveLength(1);
  });

  test("arşivden dönen sonuç ile canlı AYNI kararı farklı daire yazımıyla verirse de (H.D. kısaltması) tekrar yok", async () => {
    const arsivKaydi = karar({ kimlik: "yargitay:DD1", daire: "9. H.D.", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://ornek.test/dd1", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" });
    await yazBelge(ab, arsivKaydi, "Kira alacağı karar metni.");
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canliKarar("DD2")]));
    const zarf = await federasyonAra(baglam(bekci), { metin: "kira alacağı" });
    expect(zarf.sonuclar.filter((s) => s.tip === "karar")).toHaveLength(1);
    expect(zarf.sonuclar[0]).toMatchObject({ kimlik: "yargitay:DD2", kaynak_kolu: "canli" });
  });
});

// --- birim: arsivdenKararGetir ve sunum -------------------------------------------------------------------------------------

describe("karar-kolu birimleri", () => {
  test("sunumKolu: canli → arsiv_sicak, diğerleri aynen", () => {
    expect(sunumKolu("canli")).toBe("arsiv_sicak");
    expect(sunumKolu("arsiv_sicak")).toBe("arsiv_sicak");
    expect(sunumKolu("arsiv_soguk")).toBe("arsiv_soguk");
    expect(sunumKolu("arsiv_tohum")).toBe("arsiv_tohum");
  });

  test("KARAR_KOLU_UYARILARI arsiv_kolu_hata/ önekinde ve kapalı küme", () => {
    expect(KARAR_KOLU_UYARILARI.every((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
  });

  test("arsivdenKararGetir: sıcakta da soğukta da yok → yok (yokluk kanıtı değil); D1 düşerse hata/baglanti_kesildi", async () => {
    expect(await arsivdenKararGetir(ab, { kimlik: "yargitay:YOK", uri: null, kunye: null })).toEqual({ durum: "yok", notlar: [] });
    const { db } = hataliDb(DB, /./);
    const bozuk = sahteBaglam({ env: baglamEnv(db) });
    expect(await arsivdenKararGetir(bozuk, { kimlik: "yargitay:YOK", uri: null, kunye: null })).toMatchObject({ durum: "hata", sebep: "baglanti_kesildi" });
  });

  test("zarf: arşivden gelen belge Zarf.parse'tan geçer (yeni alanlar)", async () => {
    const k = await sogukKur(9, SOGUK_METIN);
    const r = await kararGetir(baglam(new SahteBekci()), { kimlik: `korpus:${k.corpus_id}` });
    expect(() => Zarf.parse(r.zarf)).not.toThrow();
    await arkaPlanBitti();
  });
});

// --- 12a düzeltme turu 1 (inceleme: I1–I3) -----------------------------------------------------------------------------------------

const idler = (z: { sonuclar: readonly Sonuc[] }): string[] => z.sonuclar.map((o) => ("kimlik" in o ? o.kimlik : "?"));

describe("12a düzeltme turu 1: I1 devam_imleci kaynaktan bağımsız tutarlı", () => {
  const UZUN = Array.from({ length: 60 }, (_, i) => `Paragraf ${i}: kira alacağı davasında sentetik gerekçe cümlesi.`).join("\n\n");

  test("I1: canlıdan okunan karar arşive alınınca devam_imleci kırılmaz (canlı 1. sayfa → arşivlendi → 2. sayfa aynı metnin devamı)", async () => {
    const k = canliKarar(benzersiz("CUR"));
    const ham = new TextEncoder().encode(`<html><p>${UZUN}</p></html>`);
    const belge: Belge = { kunye: k, mime: "text/html", metin: UZUN, ham_sha256: await sha256Hex(ham), ham_b64: null, uyarilar: [] };
    await kunyeKaydet(env, [k]);
    const bekci = new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: belge });
    const z1 = await kararGetirZarfi(baglam(bekci), { kimlik: k.kimlik, depth: "full", max_tokens: 200 });
    const imlec = z1.belgeler[0]!.devam_imleci;
    expect(z1.kaynak).toBe("yargitay");
    expect(imlec).not.toBeNull();
    await yazBelge(ab, k, UZUN); // arka plan kuyruğu belgeyi sıcağa yazdı (gerçek akış)
    const z2 = await kararGetirZarfi(baglam(bekci), { kimlik: k.kimlik, depth: "full", max_tokens: 200, devam_imleci: imlec! });
    const s1 = z1.belgeler[0]!.metin;
    const s2 = z2.belgeler[0]!.metin;
    expect(UZUN.startsWith(s1 + s2)).toBe(true); // 2. sayfa, 1. sayfanın bıraktığı yerden ve AYNI metinden sürer
    expect(s2.length).toBeGreaterThan(0);
    await arkaPlanBitti();
  });

  test("I1: soğuktan okunan karar sıcağa alınınca metin ve ham_sha256 değişmez; 1. sayfa soğuktan, 2. sayfa sıcaktan gelse de imleç geçerli", async () => {
    const metin = `${Array.from({ length: 50 }, (_, i) => `Başlık ${i}\n\n\nİlk paragraf   \n\nİkinci paragraf kira alacağı\n\n\n\nSon paragraf ${i}.`).join("\n\n")}\n`;
    const k = await sogukKur(11, metin);
    const kimlik = `korpus:${k.corpus_id}`;
    const bekci = new SahteBekci();
    const ilk = await kararGetir(baglam(bekci), { kimlik });
    await arkaPlanBitti(); // sıcağa alındı
    const ikinci = await kararGetir(baglam(bekci), { kimlik });
    expect(ikinci.zarf.durum).toBe("sonuc_var");
    expect(ikinci.belge!.metin).toBe(ilk.belge!.metin); // aynı karar, aynı metin
    expect(ikinci.belge!.ham_sha256).toBe(ilk.belge!.ham_sha256); // ... ve aynı özet
    // araç düzeyinde: 1. sayfa (sıcağa alınmadan önceki okuma) → 2. sayfa
    const k2 = await sogukKur(12, metin);
    const z1 = await kararGetirZarfi(baglam(bekci), { kimlik: `korpus:${k2.corpus_id}`, depth: "full", max_tokens: 200 });
    const imlec = z1.belgeler[0]!.devam_imleci;
    expect(imlec).not.toBeNull();
    await arkaPlanBitti();
    const z2 = await kararGetirZarfi(baglam(bekci), { kimlik: `korpus:${k2.corpus_id}`, depth: "full", max_tokens: 200, devam_imleci: imlec! });
    const tam = (await kararGetir(baglam(bekci), { kimlik: `korpus:${k2.corpus_id}` })).belge!.metin;
    expect(tam.startsWith(z1.belgeler[0]!.metin + z2.belgeler[0]!.metin)).toBe(true);
  });

  test("I1: sıcaktan okunan karar için imleç sıcaktan sürer", async () => {
    const k = canliKarar(benzersiz("SIC"));
    await yazBelge(ab, k, UZUN);
    await kunyeKaydet(env, [k]);
    const bekci = new SahteBekci();
    const z1 = await kararGetirZarfi(baglam(bekci), { kimlik: k.kimlik, depth: "full", max_tokens: 200 });
    const z2 = await kararGetirZarfi(baglam(bekci), { kimlik: k.kimlik, depth: "full", max_tokens: 200, devam_imleci: z1.belgeler[0]!.devam_imleci! });
    expect(z1.kaynak).toBe("arsiv");
    expect(z2.kaynak).toBe("arsiv");
    expect(bekci.cagrilar).toEqual([]);
  });
});

describe("12a düzeltme turu 1: I2 arşiv kolu süzgeçleri", () => {
  async function arsivKur(): Promise<void> {
    await yazBelge(ab, karar({ kimlik: "yargitay:A", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://o.test/a" }), "Kira alacağı davası sentetik karar metni A.");
    await yazBelge(ab, karar({ kimlik: "yargitay:B", daire: "3. Hukuk Dairesi", esas_no: "2022/9", karar_no: "2023/10", karar_tarihi: "2023-02-01", resmi_link: "https://o.test/b" }), "Kira alacağı davası sentetik karar metni B.");
    await yazBelge(ab, karar({ kimlik: "yargitay:C", daire: "5. Ceza Dairesi", esas_no: "2021/1", karar_no: "2022/2", karar_tarihi: "2022-02-01", resmi_link: "https://o.test/c" }), "Kira alacağı ile ilgili ceza davası sentetik metin C.");
    await yazBelge(ab, karar({ kimlik: "bedesten:D", kaynak: "bedesten", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "5. Daire", esas_no: "2020/7", karar_no: "2021/8", karar_tarihi: "2021-05-05", resmi_link: "https://o.test/d" }), "Kira alacağı idari dava sentetik karar metni D.");
    await yazBelge(ab, karar({ kimlik: "yargitay:E", daire: null, mahkeme: "Yargıtay", esas_no: "2019/3", karar_no: "2020/4", karar_tarihi: "2020-01-01", resmi_link: "https://o.test/e" }), "Kira alacağı konulu dairesiz sentetik karar metni E.");
  }
  const ara = async (g: KararAraGirdisi) => federasyonAra(baglam(new SahteBekci()), { metin: "kira alacağı", ...g });

  test("I2: daire süzgeci yalnız o daireyi döner", async () => {
    await arsivKur();
    expect(idler(await ara({ daire: "9. Hukuk Dairesi" }))).toEqual(["yargitay:A"]);
    expect(idler(await ara({ daire: "9. HD" }))).toEqual(["yargitay:A"]); // kısaltma aynı anahtara iner
  });

  test("I2: tarih aralığı, esas_no ve karar_no süzgeçleri", async () => {
    await arsivKur();
    expect(idler(await ara({ tarih_bas: "2025-01-01", tarih_bit: "2025-12-31" }))).toEqual(["yargitay:A"]);
    const esas = await ara({ esas_no: "2024/512" });
    expect(idler(esas)).toEqual(["yargitay:A"]);
    expect(esas.uyari.filter((u) => u.startsWith("arsiv_kolu_"))).toEqual([]);
    expect(idler(await ara({ karar_no: "2023/10", esas_no: "2022/9" }))).toEqual(["yargitay:B"]);
    expect(idler(await ara({ alan: ["hukuk"], tarih_bas: "2020-01-01", tarih_bit: "2023-12-31" }))).toEqual(["yargitay:B"]); // üst uç: A (2025) elenir
    expect(idler(await ara({ tarih_bas: "2024-01-01", tarih_bit: "2026-12-31" }))).toEqual(["yargitay:A"]); // alt uç: B (2023) elenir
    expect(idler(await ara({ karar_no: "2025/880" }))).toEqual(["yargitay:A"]); // yalnız karar_no (esas_no verilmeden)
  });

  test("I2: alan süzgeci: hukuk, Ceza ve Danıştay kararlarını eler; ceza ve idare kendi kararlarını döner; alan verilmezse hepsi gelir", async () => {
    await arsivKur();
    const hukuk = idler(await ara({ alan: ["hukuk"] }));
    expect(hukuk).toContain("yargitay:A");
    expect(hukuk).toContain("yargitay:B");
    expect(hukuk).not.toContain("yargitay:C");
    expect(hukuk).not.toContain("bedesten:D");
    expect(idler(await ara({ alan: ["ceza"] }))).toEqual(["yargitay:C"]);
    expect(idler(await ara({ alan: ["idare"], mahkeme_duzeyi: ["yuksek_yargi"] }))).toEqual(["bedesten:D"]);
    // alan verilmedi: süzgeç yok, alanı anlaşılamayan karar da (E) görünür
    for (const g of [{}, { alan: ["hukuk" as const, "ceza" as const, "idare" as const] }]) {
      const z = await ara(g);
      expect(idler(z).sort(), JSON.stringify(g)).toEqual(["bedesten:D", "yargitay:A", "yargitay:B", "yargitay:C", "yargitay:E"]);
      expect(z.sorgu_yorumu.notlar.some((n) => n.includes("alan süzgecinden elendi")), JSON.stringify(g)).toBe(false);
    }
  });

  test("I2: alanı belirlenemeyen karar süzgeçli sorguda elenir ve sabit notla bildirilir (sessiz süzgeçsiz sonuç yok)", async () => {
    await arsivKur();
    const z = await ara({ alan: ["hukuk"] });
    expect(idler(z)).not.toContain("yargitay:E"); // dairesiz Yargıtay kararı: hukuk mu ceza mı bilinmiyor
    expect(z.sorgu_yorumu.notlar.some((n) => n.includes("alanı belirlenemeyen"))).toBe(true);
  });

  test("I2: süzgeçle elenen arşiv adayı varsa sınırlılık notu düşer; süzgeçsiz sorguda düşmez", async () => {
    await arsivKur();
    const suzgeclisi = await ara({ daire: "9. Hukuk Dairesi" });
    expect(suzgeclisi.sorgu_yorumu.notlar.some((n) => n.includes("süzgeç") && n.includes("arşiv"))).toBe(true);
  });

  test("I2: mahkeme_turu ve bedesten_turler hâlâ arşivi atlar (sabit not), sonuç süzgeçsiz DÖNMEZ", async () => {
    await arsivKur();
    for (const g of [{ mahkeme_turu: ["Asliye Ticaret"], mahkeme_duzeyi: ["ilk_derece" as const] }, { bedesten_turler: ["YARGITAYKARARI"] }]) {
      const z = await ara(g);
      expect(idler(z)).toEqual([]);
      expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("arşiv kolu atlandı"))).toBe(true);
    }
  });

  test("I2: soğuk künye sonuçlarına da aynı süzgeçler uygulanır (alan, düzey)", async () => {
    const k = await sogukKur(13, SOGUK_METIN, { daire: "5. Ceza Dairesi", esas_no: "2023/113", karar_no: "2024/213" });
    const z = await ara({ daire: "5. Ceza Dairesi", esas_no: "2023/113", alan: ["hukuk"] });
    expect(idler(z)).toEqual([]); // açıkça hukuk istendi: ceza dairesi kararı elenir
    const ceza = await ara({ daire: "5. Ceza Dairesi", esas_no: "2023/113", alan: ["ceza"] });
    expect(idler(ceza)).toEqual([`korpus:${k.corpus_id}`]);
    // alan verilmediyse daire adının gösterdiği alan geçerlidir (şerit A, A4); daire de yoksa alan süzgeci yoktur
    expect(idler(await ara({ esas_no: "2023/113", tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" }))).toEqual([`korpus:${k.corpus_id}`]);
    for (const daire of ["5. Ceza Dairesi", "Yargıtay 5. CD"]) expect(idler(await ara({ daire, esas_no: "2023/113" })), daire).toEqual([`korpus:${k.corpus_id}`]);
  });
});

describe("12a düzeltme turu 1: I3 arşiv-only sonuç kimlikle karar_getir'e verilebilir", () => {
  test("I3: karar_ara arşiv-only sonucu → künye KV'ye yazılır (sunum alanları olmadan) → karar_getir{kimlik}, canlı kapalıyken de arşivden döner", async () => {
    const kimlik = `yargitay:${benzersiz("ARS")}`;
    const k = karar({ kimlik, daire: "3. Hukuk Dairesi", esas_no: "2022/9", karar_no: "2023/10", karar_tarihi: "2023-02-01", resmi_link: "https://ornek.test/b", tr_uri: "tr://yargitay/3-hukuk-dairesi/2022-9/2023-10" });
    await yazBelge(ab, k, "Kira alacağı konusunda arşivde yalnız sıcakta olan sentetik karar metni.");
    expect(await kunyeBul(env, kimlik)).toBeNull(); // KV boş: canlı bu sorguda dönmedi
    const bekci = new SahteBekci();
    const z = await federasyonAra(baglam(bekci), { metin: "kira alacağı" });
    expect(idler(z)).toContain(kimlik);
    await arkaPlanBitti();
    const kv = await kunyeBul(env, kimlik);
    expect(kv).not.toBeNull();
    for (const alan of ["kaynak_kolu", "alinma_zamani", "arsiv_skoru", "tamlik"]) expect(kv, alan).not.toHaveProperty(alan); // sunum alanları önbelleğe girmez

    const kapali = baglam(new SahteBekci(), { manifestler: kapaliManifestler() });
    const r = await kararGetir(kapali, { kimlik });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(r.zarf.kaynak).toBe("arsiv");
    expect(r.belge!.metin).toContain("sıcakta olan");
    const acik = new SahteBekci();
    const r2 = await kararGetir(baglam(acik), { kimlik });
    expect(r2.zarf.kaynak).toBe("arsiv");
    expect(acik.cagrilar).toEqual([]); // kaynağa ikinci kez gidilmedi (spec §5.7)
  });
});

// --- 12a düzeltme turu 1: I1/I3 ek sınamalar ve Minor'lar (M2, M3, M4, M8, M11) --------------------------------------------------

/** `desen`e uyan deyimin `all/first/run/raw` çağrıları HİÇ dönmez (takılan D1): gerisi gerçek D1'e gider. */
function asiliDb(gercek: D1Database, desen: RegExp): D1Database {
  return new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare") {
        return (sql: string) => {
          const d = hedef.prepare(sql);
          if (!desen.test(sql)) return d;
          const sar = (x: D1PreparedStatement): D1PreparedStatement =>
            ({
              bind: (...a: unknown[]) => sar(x.bind(...a)),
              all: () => new Promise(() => undefined),
              first: () => new Promise(() => undefined),
              run: () => new Promise(() => undefined),
              raw: () => new Promise(() => undefined),
            }) as unknown as D1PreparedStatement;
          return sar(d);
        };
      }
      const v = Reflect.get(hedef, ad) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(hedef) : v;
    },
  });
}

describe("12a düzeltme turu 1: I1 imleç özeti (imlecSha) ve sıcak biçimli soğuk metin", () => {
  test("arsivdenKararGetir: sıcakta özet eşleşirse sunulur, eşleşmezse yok + sabit not (başka metne uygulanmaz); özet sıcak metnin SHA-256'sıdır", async () => {
    const k = canliKarar(benzersiz("OZ"));
    await yazBelge(ab, k, "Kira alacağı sıcak kopya: özet sınaması için sentetik karar metni.");
    const hedef = { kimlik: k.kimlik, uri: k.tr_uri, kunye: null }; // sıcak anahtarı `tr_uri`
    const serbest = await arsivdenKararGetir(ab, hedef);
    expect(serbest.durum).toBe("bulundu");
    const ozet = serbest.durum === "bulundu" ? serbest.belge.ham_sha256 : "";
    expect(ozet).toBe(await sha256Hex(serbest.durum === "bulundu" ? serbest.belge.metin : ""));
    expect((await arsivdenKararGetir(ab, hedef, { imlecSha: ozet })).durum).toBe("bulundu");
    expect((await arsivdenKararGetir(ab, hedef, { imlecSha: null })).durum).toBe("bulundu");
    expect(await arsivdenKararGetir(ab, hedef, { imlecSha: "0".repeat(64) })).toEqual({ durum: "yok", notlar: [IMLEC_NOTU], imlecUyusmadi: true });
  });

  test("soğuk metin SICAK biçimde sunulur: maskeli, özet sunulan metnin özeti; imleç özeti eşleşirse soğuktan, eşleşmezse yok; imleçle okuma sıcağa almaz", async () => {
    const ham = `${SOGUK_METIN}\n\n\nDavalı T.C. kimlik no ${TCKN}.   \n`;
    const k = await sogukKur(21, ham);
    const hedef = { kimlik: `korpus:${k.corpus_id}`, uri: null, kunye: null };
    const beklenen = arsivMetni(ham, "karar")!;
    expect(beklenen.metin).not.toContain(TCKN);

    const yok = await arsivdenKararGetir(ab, hedef, { imlecSha: "0".repeat(64) });
    expect(yok).toEqual({ durum: "yok", notlar: [IMLEC_NOTU], imlecUyusmadi: true });
    const eslesen = await arsivdenKararGetir(ab, hedef, { imlecSha: await sha256Hex(beklenen.metin) });
    expect(eslesen).toMatchObject({ durum: "bulundu", kolu: "arsiv_soguk" });
    await arkaPlanBitti();
    expect(await sicakBelgeGetir(ab, belgeKimligi(korpusKunyesi(k)))).toBeNull(); // imleçli okuma sıcağa ALMAZ

    const serbest = await arsivdenKararGetir(ab, hedef, { arkaPlan: (soz) => void bekleyenler.push(soz) });
    expect(serbest.durum).toBe("bulundu");
    if (serbest.durum !== "bulundu") return;
    expect(serbest.belge.metin).toBe(beklenen.metin); // maskeli sıcak biçim
    expect(serbest.belge.metin).toContain("[TCKN]");
    expect(serbest.belge.ham_sha256).toBe(await sha256Hex(beklenen.metin));
    await arkaPlanBitti();
    const sicak = await sicakBelgeGetir(ab, belgeKimligi(korpusKunyesi(k)));
    expect(sicak?.metin).toBe(serbest.belge.metin); // soğuk okuma ile sıcak okuma birebir aynı metin
  });
});

describe("12a düzeltme turu 1: I3 ek (önbelleğe yalnız arşiv-only künyeler, sunum alanları olmadan)", () => {
  test("onbellegeUygunKunye: sunum alanları atılır; korpus: ve karar dışı künye yazılmaz", () => {
    const k = { ...karar({ kimlik: "yargitay:ONB", tr_uri: "tr://yargitay/3-hukuk-dairesi/2020-100/2021-200" }), kaynak_kolu: "arsiv_sicak", alinma_zamani: ZAMAN, arsiv_skoru: 0.5, tamlik: "tam" } as Sonuc;
    const temiz = onbellegeUygunKunye(k);
    expect(temiz).not.toBeNull();
    for (const alan of ["kaynak_kolu", "alinma_zamani", "arsiv_skoru", "tamlik"]) expect(temiz, alan).not.toHaveProperty(alan);
    expect(temiz).toMatchObject({ kimlik: "yargitay:ONB", daire: "3. Hukuk Dairesi" });
    expect(onbellegeUygunKunye(karar({ kimlik: "korpus:yargitay:5", kaynak: "korpus" }))).toBeNull();
    // sıcak anahtarı künye kimliğinin kendisi olan (adres üretilemeyen) karar: önbelleksiz de bulunur → yazılmaz
    const adressiz = karar({ kimlik: "yargitay:ADRESSIZ", daire: null, karar_no: null });
    expect(belgeKimligi(adressiz)).toBe("yargitay:ADRESSIZ");
    expect(onbellegeUygunKunye(adressiz)).toBeNull();
  });

  test("soğuk (korpus:) sonuçlar önbelleğe YAZILMAZ; canlı künye aynı kimlikte arşivinkini ezer (canlı kazanır)", async () => {
    const s = await sogukKur(22, SOGUK_METIN, { daire: "3. Hukuk Dairesi", esas_no: "2023/122", karar_no: "2024/222" });
    const z = await federasyonAra(baglam(new SahteBekci()), { daire: "3. Hukuk Dairesi", esas_no: "2023/122" });
    expect(idler(z)).toEqual([`korpus:${s.corpus_id}`]);
    await arkaPlanBitti();
    expect(await kunyeBul(env, `korpus:${s.corpus_id}`)).toBeNull();

    const uuid = benzersiz("KV");
    await yazBelge(ab, karar({ kimlik: `yargitay:${uuid}`, daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://arsiv.test/eski" }), "Kira alacağı canlı kazanır sınaması.");
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canliKarar(uuid)]));
    await federasyonAra(baglam(bekci), { metin: "kira alacağı" });
    await arkaPlanBitti();
    const kv = await kunyeBul(env, `yargitay:${uuid}`);
    expect(kv).toMatchObject({ resmi_link: `https://karararama.yargitay.gov.tr/${uuid}` }); // canlı künye, arşivinki değil
  });
});

describe("12a düzeltme turu 1: M2 kısmi sıcak not metni", () => {
  test("sıcak kısmi + soğukta TAM kopya: tam metin soğuktan, not 'soğuk kayıttan alındı' (canlıya gidilmedi)", async () => {
    const s = await sogukKur(23, SOGUK_METIN);
    await yazBelge(ab, korpusKunyesi(s), "Yalnız kısmi sıcak metin.", { tamlik: "kismi", kaynak: "korpus", kaynak_kolu: "arsiv_soguk" });
    const bekci = new SahteBekci();
    const r = await kararGetir(baglam(bekci), { kimlik: `korpus:${s.corpus_id}` });
    expect(r.zarf.kaynak).toBe("arsiv");
    expect(r.belge!.metin).toBe(arsivMetni(SOGUK_METIN, "karar")!.metin);
    expect(r.zarf.sorgu_yorumu.notlar).toContain(KISMI_SOGUK_NOTU);
    expect(r.zarf.sorgu_yorumu.notlar).not.toContain(KISMI_CANLI_NOTU);
    expect(bekci.cagrilar).toEqual([]);
    await arkaPlanBitti();
  });

  test("sıcak kısmi ve soğukta kopya yok: canlıdan okunur, not kopyanın sunulmadığını söyler", async () => {
    const k = canliKarar(benzersiz("KS"));
    await yazBelge(ab, k, "Yalnız kısmi sıcak metin.", { tamlik: "kismi" });
    await kunyeKaydet(env, [k]);
    const bekci = new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: await canliBelge(k, "Canlı TAM sentetik karar metni.") });
    const r = await kararGetir(baglam(bekci), { kimlik: k.kimlik });
    expect(r.zarf.kaynak).toBe("yargitay");
    expect(r.zarf.sorgu_yorumu.notlar).toContain(KISMI_CANLI_NOTU);
    expect(r.zarf.sorgu_yorumu.notlar).not.toContain(KISMI_SOGUK_NOTU);
    await arkaPlanBitti();
  });
});

describe("12a düzeltme turu 1: M3 arşiv adımlarının süre bütçesi", () => {
  test("karar_ara: arsivAra'dan SONRAKİ künye çözümü takılırsa kol bütçede düşer (arsiv_kolu_hata/zaman_asimi, basarisiz zaman_asimi); canlı beklemez", async () => {
    await yazBelge(ab, karar({ kimlik: "yargitay:TA1", resmi_link: "https://ornek.test/ta1" }), "Kira alacağı takılma sınaması için sentetik karar metni.");
    const askili = sahteBaglam({ env: baglamEnv(asiliDb(DB, /kunye_json, tamlik, kaynak_kolu, alinma_zamani FROM belge/)) });
    const t0 = Date.now();
    const kol = await arsivKararAra(askili, { metin: "kira alacağı" }, 600);
    expect(kol).toEqual({ ogeler: [], uyarilar: ["arsiv_kolu_hata/zaman_asimi"], notlar: [], basarisiz: "zaman_asimi" });
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  test("karar_getir: takılan D1 bütçede hata/zaman_asimi olur (çağıran canlıya düşer)", async () => {
    const askili = sahteBaglam({ env: baglamEnv(asiliDb(DB, /./)) });
    const t0 = Date.now();
    const r = await arsivdenKararGetir(askili, { kimlik: "yargitay:TAKILI", uri: null, kunye: null }, { butceMs: 40 });
    expect(r).toMatchObject({ durum: "hata", sebep: "zaman_asimi", ayrinti: "arsiv_butcesi" });
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  test("bütçe dolmadan biten iş bütçe sonucunu ezmez (zamanlayıcı temizlenir)", async () => {
    const k = canliKarar(benzersiz("BT"));
    await yazBelge(ab, k, "Kira alacağı bütçe içinde biten sentetik karar metni.");
    expect((await arsivdenKararGetir(ab, { kimlik: k.kimlik, uri: k.tr_uri, kunye: null }, { butceMs: 5000 })).durum).toBe("bulundu");
    expect((await arsivKararAra(ab, { metin: "kira alacağı" }, 5000)).ogeler.length).toBeGreaterThan(0);
  });
});

describe("12a düzeltme turu 1: M4 tür tabloları (tek kaynak + kapsam bekçisi)", () => {
  test("tür tabloları manifest/korpusla tutarlı: her bedesten_tur ve korpus türü TUR_DUZEYLERI'nde, manifestin düzeyi/alanıyla uyumlu", () => {
    const kaynaklar = manifestler.kaynaklar as unknown as Record<string, { kapsam: Array<{ alan: string; mahkeme_duzeyi: string | null; bedesten_tur?: string[] }> }>;
    const turAlanlari = new Map<string, string[]>(); // bir tür birden çok alanda olabilir (YARGITAYKARARI, KYB: hukuk ve ceza)
    for (const [kaynak, m] of Object.entries(kaynaklar)) {
      for (const k of m.kapsam) {
        for (const tur of k.bedesten_tur ?? []) {
          expect(TUR_DUZEYLERI[tur], `${kaynak}/${tur} TUR_DUZEYLERI'nde yok`).toContain(k.mahkeme_duzeyi);
          turAlanlari.set(tur, [...(turAlanlari.get(tur) ?? []), k.alan]);
        }
      }
    }
    expect(turAlanlari.size).toBeGreaterThan(0);
    for (const [tur, alanlar] of turAlanlari) expect(alanlar, `${tur}: TUR_ALANLARI yedeği manifestte yok`).toContain(TUR_ALANLARI[tur]);
    for (const source of KORPUS_KAYNAKLARI) {
      const { tur, kimlik } = korpusKunyesi({ corpus_id: `${source}:1`, source, daire: "x", esas_no: "2020/1", karar_no: "2021/1", karar_tarihi: "2021-01-01", metin_uzunlugu: 1, maskeli_sayisi: 0, paket: "p", ofset: 0, uzunluk: 1, raw_sha256: "0".repeat(64) });
      expect(TUR_DUZEYLERI[tur], `korpus ${source} türü ${tur}`).toBeDefined();
      expect(kimlik.startsWith(KORPUS_EMSAL_ONEKI), kimlik).toBe(tur === "EMSAL"); // sıcak arama emsal kararını bu önekten süzer
    }
    expect(TUR_DUZEYLERI["YARGITAY"]).toBeDefined(); // Yargıtay REST türü (Python adaptörü sabiti)
  });

  test("ADRES_DUZEYLERI: her karar adresi türü tabloda; künyesinden adres üretilen her türde adresin düzeyi TUR_DUZEYLERI ile aynı", () => {
    // Çelişseydi adaylardan önceki süzgeç, künye süzgecinin tutacağı kararı sessizce atardı.
    expect(Object.keys(ADRES_DUZEYLERI).sort()).toEqual(ASAMA1_TURLERI.filter((t) => t !== "kanun" && t !== "rg").sort());
    const gorulen = new Set<string>();
    for (const [tur, duzeyler] of Object.entries(TUR_DUZEYLERI)) {
      const uri = kunyedenUri(karar({ tur, mahkeme: "Sentetik Mahkeme", daire: "3. Hukuk Dairesi", esas_no: "2020/1", karar_no: "2021/1" }));
      if (uri === null) continue; // EMSAL: adresi yoktur
      const mahkeme = ayristir(uri)!.tur;
      gorulen.add(mahkeme);
      expect([ADRES_DUZEYLERI[mahkeme]], tur).toEqual(duzeyler);
    }
    expect([...gorulen].sort()).toEqual(Object.keys(ADRES_DUZEYLERI).sort());
  });

  test("varsayılan düzey/alan tek kaynaktan: federasyon ve arşiv kolu AYNI sabitleri kullanır", async () => {
    const sabitler = await import("../../src/karar-sabitleri");
    expect(sabitler.VARSAYILAN_DUZEYLER).toEqual(["yuksek_yargi"]);
    expect(sabitler.VARSAYILAN_ALANLAR).toEqual([...sabitler.ALANLAR]);
  });
});

describe("varsayılan düzey (yalnız Yargıtay ve Danıştay): yalnız arşivde bulunan istinaf kararı", () => {
  const BAM = "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi";
  const ara = (g: KararAraGirdisi) => federasyonAra(baglam(new SahteBekci()), g);
  const kapsamNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("varsayilan_kapsam:"));

  test("sıcakta: varsayılan aramada gelmez ve yanıt bunu söyler; düzeyi ya da mahkemesinin adı verilince gelir", async () => {
    await yazBelge(ab, karar({ kimlik: "bedesten:BAM1", kaynak: "bedesten", tur: "ISTINAFHUKUK", mahkeme: BAM, daire: null, esas_no: "2021/100", karar_no: "2022/200", resmi_link: "https://ornek.test/bam1" }), "Kira alacağı istinaf incelemesi için sentetik karar metni.");
    const varsayilan = await ara({ metin: "kira alacağı" });
    expect(idler(varsayilan)).toEqual([]);
    expect(varsayilan).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    expect(varsayilan.uyari).toContain("sorgu_dar_olabilir");
    expect(kapsamNotlari(varsayilan)).toHaveLength(1);
    expect(kapsamNotlari(varsayilan)[0]).toContain("öbür düzeyler aranmadı");
    for (const g of [{ mahkeme_duzeyi: ["istinaf" as const] }, { daire: BAM }]) {
      const z = await ara({ metin: "kira alacağı", ...g });
      expect(idler(z), JSON.stringify(g)).toEqual(["bedesten:BAM1"]);
      expect(kapsamNotlari(z), JSON.stringify(g)).toEqual([]);
    }
  });

  test("soğukta (emsal): mahkemenin adı ve esas numarası yeter, düzey istemek gerekmez", async () => {
    const k = await sogukKur(31, SOGUK_METIN, { corpus_id: "emsal:7031", source: "emsal", daire: BAM, esas_no: "2021/131", karar_no: "2022/231" });
    expect(idler(await ara({ daire: BAM, esas_no: "2021/131" }))).toEqual([`korpus:${k.corpus_id}`]);
  });
});

describe("12a düzeltme turu 1: M8 sayfalar arası toplam/yineleme notu", () => {
  test("arşivden eklenen sonuç varsa toplam notu düşer; 2. sayfa notu tekrarı belirtir", async () => {
    await yazBelge(ab, karar({ kimlik: "yargitay:TP1", daire: "3. Hukuk Dairesi", resmi_link: "https://ornek.test/tp1" }), "Kira alacağı toplam notu sınaması için sentetik karar.");
    const z = await federasyonAra(baglam(new SahteBekci()), { metin: "kira alacağı" });
    expect(z.toplam).toBe(1);
    expect(z.sorgu_yorumu.notlar).toContain(arsivToplamNotu(1));
    const z2 = await federasyonAra(baglam(new SahteBekci()), { metin: "kira alacağı", sayfa: 2 });
    expect(z2.sorgu_yorumu.notlar.some((n) => n.startsWith("arşiv kolu yalnız 1. sayfada") && n.includes("yeniden görünebilir"))).toBe(true);
    expect(z2.sorgu_yorumu.notlar.some((n) => n.startsWith("toplam, arşivden eklenen"))).toBe(false);
  });
});

describe("12a düzeltme turu 1: M11 korpus belge kimliği deseni (künye ve karar_getir AYNI kural)", () => {
  test("korpusKimligiCoz: uzun/garip ama güvenli kimlikler çözülür; yol/boşluk/çok uzun reddedilir", () => {
    for (const id of ["1234567", "Ab_1.2~x+y:z", "ÇAĞ-1", "a".repeat(200)]) expect(korpusKimligiCoz(`korpus:yargitay:${id}`), id).toEqual({ kaynak: "yargitay", corpusId: `yargitay:${id}` });
    for (const id of ["../x", "a/b", "a b", "", "a".repeat(201), "a\nb", "a%2Fb"]) expect(korpusKimligiCoz(`korpus:yargitay:${id}`), JSON.stringify(id)).toBeNull();
  });

  test("desene uymayan belge kimliği karar_ara'da LİSTELENMEZ (karar_getir açamayacağı kimlik gösterilmez): arsiv_kolu_hata/kunye uyarısı", async () => {
    const k = await sogukKur(24, SOGUK_METIN, { corpus_id: "yargitay:a/b", daire: "3. Hukuk Dairesi", esas_no: "2023/124", karar_no: "2024/224" });
    expect(korpusKimligiCoz(korpusKunyesi(k).kimlik)).toBeNull(); // künye üretilir (eski sözleşme) ama kimliği açılamaz
    const z = await federasyonAra(baglam(new SahteBekci()), { daire: "3. Hukuk Dairesi", esas_no: "2023/124" });
    expect(idler(z)).toEqual([]);
    expect(z.uyari).toContain("arsiv_kolu_hata/kunye");
  });

  test("garip ama geçerli kimlik: karar_ara'nın listelediği korpus: kimliği karar_getir ile açılır", async () => {
    const k = await sogukKur(25, SOGUK_METIN, { corpus_id: "yargitay:Ab_1.2~x+y:z", daire: "3. Hukuk Dairesi", esas_no: "2023/125", karar_no: "2024/225" });
    const z = await federasyonAra(baglam(new SahteBekci()), { daire: "3. Hukuk Dairesi", esas_no: "2023/125" });
    expect(idler(z)).toEqual(["korpus:yargitay:Ab_1.2~x+y:z"]);
    const r = await kararGetir(baglam(new SahteBekci()), { kimlik: idler(z)[0]! });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(r.zarf.kaynak).toBe("arsiv");
    expect(k.corpus_id).toBe("yargitay:Ab_1.2~x+y:z");
    await arkaPlanBitti();
  });
});

// --- Görev 12a yeniden inceleme Minor'ları (M-R1 … M-R6) ---------------------------------------------------------------------

describe("12a yeniden inceleme: M-R3 alan çıkarımı tablosu (Yargıtay daire/kurul adlarının tamamı, emsal, Danıştay)", () => {
  type Satir = { ad: string; tur?: string; mahkeme?: string; daire?: string | null; alan: string[] | "anayasa" };
  const al = (s: Satir): string[] | "anayasa" => {
    const k = karar({ kimlik: "yargitay:T", tur: s.tur ?? "YARGITAY", mahkeme: s.mahkeme ?? "Yargıtay", daire: s.daire === undefined ? s.ad : s.daire });
    const a = kararAlani(k);
    return a === "anayasa" ? a : [...a].sort();
  };

  test("Yargıtay 1–23. Hukuk ve Ceza daireleri (kapatılanlar ve kısaltmalar dahil)", () => {
    for (let n = 1; n <= 23; n++) {
      for (const [ad, alan] of [[`${n}. Hukuk Dairesi`, "hukuk"], [`${n}. Ceza Dairesi`, "ceza"], [`(Kapatılan) ${n}. Hukuk Dairesi`, "hukuk"], [`(Kapatılan) ${n}. Ceza Dairesi`, "ceza"], [`${n}. H.D.`, "hukuk"], [`${n}. C.D.`, "ceza"]] as const) {
        expect(al({ ad, alan: [alan] }), ad).toEqual([alan]);
      }
    }
  });

  test("Yargıtay kurulları: alan sözcüğü taşıyanlar kendi alanında, taşımayanlar (İBBGK, Birinci Başkanlık, Büyük Genel Kurul) hukuk VE ceza", () => {
    const tablo: Satir[] = [
      { ad: "Hukuk Genel Kurulu", alan: ["hukuk"] },
      { ad: "HGK", alan: ["hukuk"] },
      { ad: "Ceza Genel Kurulu", alan: ["ceza"] },
      { ad: "CGK", alan: ["ceza"] },
      { ad: "Hukuk Daireleri Başkanlar Kurulu", alan: ["hukuk"] },
      { ad: "Ceza Daireleri Başkanlar Kurulu", alan: ["ceza"] },
      { ad: "İçtihadı Birleştirme Hukuk Genel Kurulu", alan: ["hukuk"] },
      { ad: "İçtihadı Birleştirme Ceza Genel Kurulu", alan: ["ceza"] },
      { ad: "İçtihadı Birleştirme Büyük Genel Kurulu", alan: ["ceza", "hukuk"] },
      { ad: "İçtihatları Birleştirme Büyük Genel Kurulu", alan: ["ceza", "hukuk"] },
      { ad: "İBBGK", alan: ["ceza", "hukuk"] },
      { ad: "Birinci Başkanlık Kurulu", alan: ["ceza", "hukuk"] },
      { ad: "Büyük Genel Kurulu", alan: ["ceza", "hukuk"] },
      { ad: "Genel Kurul", alan: ["ceza", "hukuk"] },
    ];
    for (const s of tablo) expect(al(s), s.ad).toEqual(s.alan);
    for (const tur of ["YARGITAYKARARI", "KYB"]) expect(al({ ad: "İçtihadı Birleştirme Büyük Genel Kurulu", tur, alan: [] }), tur).toEqual(["ceza", "hukuk"]);
  });

  test("ilk derece ve istinaf mahkemeleri (emsal/Bedesten): Asliye Ticaret, İş, Tüketici, Aile, Kadastro, İcra, Sulh/Asliye Hukuk hukuk; ceza ve idare mahkemeleri kendi alanında", () => {
    const emsal = (ad: string): Satir => ({ ad, tur: "EMSAL", mahkeme: ad, daire: null, alan: [] });
    const hukuk = ["Ankara 3. Asliye Ticaret Mahkemesi", "İstanbul 5. İş Mahkemesi", "Ankara 2. Tüketici Mahkemesi", "İzmir 4. Aile Mahkemesi", "Bursa Kadastro Mahkemesi", "İstanbul 3. İcra Mahkemesi", "Konya Sulh Hukuk Mahkemesi", "Adana 2. Asliye Hukuk Mahkemesi", "İstanbul 1. Fikri ve Sınai Haklar Hukuk Mahkemesi", "İstanbul Bölge Adliye Mahkemesi 12. Hukuk Dairesi", "Ankara Bölge Adliye Mahkemesi 35. Hukuk Dairesi", "Ankara Batı Asliye Ticaret Mahkemesi"];
    for (const ad of hukuk) expect(al(emsal(ad)), ad).toEqual(["hukuk"]);
    const ceza = ["İstanbul 14. Ağır Ceza Mahkemesi", "Ankara 3. Asliye Ceza Mahkemesi", "Konya Sulh Ceza Hakimliği", "İzmir 2. Çocuk Mahkemesi", "Bursa İnfaz Hakimliği", "İstanbul Bölge Adliye Mahkemesi 3. Ceza Dairesi", "İstanbul 2. İcra Ceza Mahkemesi"];
    for (const ad of ceza) expect(al(emsal(ad)), ad).toEqual(["ceza"]);
    const idare = ["Ankara 5. İdare Mahkemesi", "İstanbul 3. Vergi Mahkemesi", "Bölge İdare Mahkemesi 2. İdari Dava Dairesi"];
    for (const ad of idare) expect(al(emsal(ad)), ad).toEqual(["idare"]);
    // Bedesten ilk derece/istinaf: `mahkeme` = birim adı, daire yok, tür yedeği devrede
    expect(al({ ad: "x", tur: "YERELHUKUK", mahkeme: "Kayseri Asliye Hukuk", daire: null, alan: [] })).toEqual(["hukuk"]);
    expect(al({ ad: "x", tur: "YERELHUKUK", mahkeme: "Sakarya 1. Sulh", daire: null, alan: [] }), "tür yedeği").toEqual(["hukuk"]);
    expect(al({ ad: "x", tur: "ISTINAFHUKUK", mahkeme: "Bölge Adliye Mahkemesi", daire: null, alan: [] })).toEqual(["hukuk"]);
  });

  test("Danıştay daire/kurulları idare; AYM alan süzgecine girmez; adı olmayan Yargıtay/emsal kararı belirsiz", () => {
    const d = (ad: string | null): Satir => ({ ad: ad ?? "yok", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: ad, alan: [] });
    for (const ad of ["5. Daire", "13. Daire", "Danıştay 15. Daire Başkanlığı", "İdari Dava Daireleri Kurulu", "İdare Dava Daireleri Kurulu", "Vergi Dava Daireleri Kurulu", "İçtihatları Birleştirme Kurulu", null]) expect(al(d(ad)), String(ad)).toEqual(["idare"]);
    for (const tur of ["AYM_NORM", "AYM_BIREYSEL"]) expect(kararAlani(karar({ kimlik: "aym:x", tur, mahkeme: "Anayasa Mahkemesi", daire: "Birinci Bölüm" }))).toBe("anayasa");
    expect(al({ ad: "x", daire: null, alan: [] }), "dairesiz Yargıtay").toEqual([]);
    expect(al({ ad: "x", tur: "EMSAL", mahkeme: "Emsal", daire: null, alan: [] }), "adsız emsal").toEqual([]);
  });

  // S9-M2: Bedesten Yargıtay'ın hukuk ve ceza dairelerini aynı türlerle verir; adı alan söylemeyen karar iki alana da uyar.
  test("ad alan söylemiyorsa KYB ve YARGITAYKARARI hukuk VE ceza, öbür türler tek alan; ad söylüyorsa yalnız o alan", () => {
    for (const tur of ["YARGITAYKARARI", "KYB"]) {
      expect(al({ ad: "x", tur, daire: null, alan: [] }), tur).toEqual(["ceza", "hukuk"]);
      expect(al({ ad: "12. Ceza Dairesi", tur, alan: [] }), tur).toEqual(["ceza"]);
      expect(al({ ad: "9. Hukuk Dairesi", tur, alan: [] }), tur).toEqual(["hukuk"]);
    }
    for (const [tur, alan] of [["ISTINAFHUKUK", "hukuk"], ["YERELHUKUK", "hukuk"], ["DANISTAYKARAR", "idare"]] as const) expect(al({ ad: "x", tur, mahkeme: tur, daire: null, alan: [] }), tur).toEqual([alan]);
  });

  test("manifestte bir tür hangi alanlarda aranıyorsa adı alan söylemeyen kararı o alanların hiçbirinde elenmez", () => {
    const kaynaklar = manifestler.kaynaklar as unknown as Record<string, { kapsam: Array<{ alan: string; bedesten_tur?: string[] }> }>;
    const ciftler = Object.values(kaynaklar).flatMap((m) => m.kapsam.flatMap((k) => (k.bedesten_tur ?? []).map((tur) => [tur, k.alan] as const)));
    expect(ciftler.length).toBeGreaterThan(0);
    for (const [tur, alan] of ciftler) expect(al({ ad: "x", tur, mahkeme: tur, daire: null, alan: [] }), `${tur} ${alan} sorgusunda`).toContain(alan);
  });

  test("dairesiz KYB hukuk ve ceza sorgusunda da gelir; ceza daireli KYB hukukta gelmez", async () => {
    const yaz = (kimlik: string, daire: string | null, no: number) => yazBelge(ab, karar({ kimlik, kaynak: "bedesten", tur: "KYB", daire, esas_no: `2020/${no}`, karar_no: `2021/${no}` }), "Kanun yararına bozma alan sınaması için sentetik karar metni.");
    await yaz("bedesten:KYB-dairesiz", null, 21);
    await yaz("bedesten:KYB-ceza", "12. Ceza Dairesi", 22);
    const ara = async (alan: KararAraGirdisi["alan"]) => idler(await federasyonAra(baglam(new SahteBekci()), { metin: "kanun yararına bozma", alan })).sort();
    expect(await ara(["hukuk"])).toEqual(["bedesten:KYB-dairesiz"]);
    expect(await ara(["ceza"])).toEqual(["bedesten:KYB-ceza", "bedesten:KYB-dairesiz"]);
    expect(await ara(["idare"])).toEqual([]);
  });

  test("alan: [hukuk] sorgusu Asliye Ticaret, İş, Tüketici, Aile mahkemesi ve İBBGK kararlarını ELEMEZ; ceza ve idare kararlarını eler", async () => {
    const yaz = (kimlik: string, ozel: Record<string, unknown>, no: number) => yazBelge(ab, karar({ kimlik, kaynak: "korpus", esas_no: `2020/${no}`, karar_no: `2021/${no}`, karar_tarihi: "2021-05-05", resmi_link: `https://ornek.test/${kimlik}`, ...ozel }), "Kira alacağı alan çıkarımı sınaması için sentetik karar metni.");
    await yaz("emsal:TIC", { tur: "EMSAL", mahkeme: "Ankara 3. Asliye Ticaret Mahkemesi", daire: null }, 1);
    await yaz("emsal:IS", { tur: "EMSAL", mahkeme: "İstanbul 5. İş Mahkemesi", daire: null }, 2);
    await yaz("emsal:TUK", { tur: "EMSAL", mahkeme: "Ankara 2. Tüketici Mahkemesi", daire: null }, 3);
    await yaz("emsal:AILE", { tur: "EMSAL", mahkeme: "İzmir 4. Aile Mahkemesi", daire: null }, 4);
    await yaz("yargitay:IBBGK", { daire: "İçtihadı Birleştirme Büyük Genel Kurulu" }, 5);
    await yaz("emsal:CZ", { tur: "EMSAL", mahkeme: "İstanbul 14. Ağır Ceza Mahkemesi", daire: null }, 6);
    await yaz("bedesten:IDR", { kaynak: "bedesten", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "5. Daire" }, 7);
    const z = await federasyonAra(baglam(new SahteBekci()), { metin: "kira alacağı", alan: ["hukuk"], mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] });
    expect(idler(z).sort()).toEqual(["emsal:AILE", "emsal:IS", "emsal:TIC", "emsal:TUK", "yargitay:IBBGK"]);
    expect(z.sorgu_yorumu.notlar.some((n) => n.includes("alanı belirlenemeyen"))).toBe(false); // hiçbiri belirsiz sayılmadı
  });
});

describe("12a yeniden inceleme: M-R2 önbelleğe yalnız gereken künyeler (tr_uri'li, canlıda dönmeyen arşiv-only)", () => {
  test("sıcak anahtarı künye kimliği olan (adres üretilemeyen) arşiv künyesi KV'ye yazılmaz (kimlikle doğrudan bulunur); türetilen tr:// anahtarlı olan yazılır", async () => {
    const suz = `yargitay:${benzersiz("SZ")}`;
    const uriLi = `yargitay:${benzersiz("UL")}`;
    await yazBelge(ab, karar({ kimlik: suz, daire: null, karar_no: null, esas_no: "2022/9", karar_tarihi: "2023-02-01", resmi_link: "https://ornek.test/sz" }), "Kira alacağı adressiz sentetik karar metni.");
    await yazBelge(ab, karar({ kimlik: uriLi, daire: "5. Hukuk Dairesi", esas_no: "2021/9", karar_no: "2022/10", karar_tarihi: "2022-02-01", resmi_link: "https://ornek.test/ul", tr_uri: "tr://yargitay/5-hukuk-dairesi/2021-9/2022-10" }), "Kira alacağı tr_uri'li sentetik karar metni.");
    const z = await federasyonAra(baglam(new SahteBekci()), { metin: "kira alacağı", alan: ["hukuk", "ceza", "idare"] }); // adressiz künyenin alanı belirsiz: süzgeçsiz sorgu
    expect(idler(z).sort()).toEqual([suz, uriLi].sort());
    await arkaPlanBitti();
    expect(await kunyeBul(env, suz)).toBeNull();
    expect(await kunyeBul(env, uriLi)).not.toBeNull();
    // tr_uri'siz olan kimlikle YİNE bulunur (sıcak anahtarı künye kimliği); canlı kapalı
    const r = await kararGetir(baglam(new SahteBekci(), { manifestler: kapaliManifestler() }), { kimlik: suz });
    expect(r.zarf.kaynak, JSON.stringify([r.zarf.durum, r.zarf.kaynaklar_durumu, r.zarf.sorgu_yorumu.notlar])).toBe("arsiv");
  });

  test("canlıda başka kimlikle dönen AYNI karar (tr_uri/anahtar eşleşmesi) için arşivin künyesi yazılmaz; canlı künye yazılır", async () => {
    const arsivKimlik = `yargitay:${benzersiz("AR")}`;
    const canliUuid = benzersiz("LV");
    await yazBelge(ab, karar({ kimlik: arsivKimlik, daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://arsiv.test/eski" }), "Kira alacağı canlıda başka kimlikle dönen sentetik karar.");
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canliKarar(canliUuid)]));
    const z = await federasyonAra(baglam(bekci), { metin: "kira alacağı" });
    expect(z.sonuclar.filter((o) => o.tip === "karar")).toHaveLength(1); // arşiv ve canlı tek sonuçta birleşti
    await arkaPlanBitti();
    expect(await kunyeBul(env, `yargitay:${canliUuid}`)).not.toBeNull();
    expect(await kunyeBul(env, arsivKimlik)).toBeNull(); // arşivin künyesi gereksiz yazılmadı
  });

  test("canlıda da dönen karar için arşivin künyesi yazılmaz (canlı künye yazılır)", async () => {
    const uuid = benzersiz("CV");
    await yazBelge(ab, karar({ kimlik: `yargitay:${uuid}`, daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", resmi_link: "https://arsiv.test/eski", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" }), "Kira alacağı canlıda da dönen sentetik karar.");
    const bekci = new SahteBekci().yanit("yargitay", "ara", arama([canliKarar(uuid)]));
    await federasyonAra(baglam(bekci), { metin: "kira alacağı" });
    await arkaPlanBitti();
    expect(await kunyeBul(env, `yargitay:${uuid}`)).toMatchObject({ resmi_link: `https://karararama.yargitay.gov.tr/${uuid}` });
  });
});

describe("12a yeniden inceleme: M-R1 künye önbelleği boşken kimlikle çağrının açık notu", () => {
  test("tr_uri'li arşiv kararı, KV boş, canlı kapalı: kaynak_erisilemedi + KIMLIK_ARSIV_NOTU; aynı karar tr_uri ile arşivden döner", async () => {
    const kimlik = `yargitay:${benzersiz("M1")}`;
    const uri = "tr://yargitay/3-hukuk-dairesi/2022-9/2023-10";
    await yazBelge(ab, karar({ kimlik, daire: "3. Hukuk Dairesi", esas_no: "2022/9", karar_no: "2023/10", karar_tarihi: "2023-02-01", resmi_link: "https://ornek.test/m1", tr_uri: uri }), "Kira alacağı KV boş senaryosu için sentetik karar metni.");
    expect(await kunyeBul(env, kimlik)).toBeNull();
    const kapali = baglam(new SahteBekci(), { manifestler: kapaliManifestler() });
    const r = await kararGetir(kapali, { kimlik });
    expect(r.zarf.durum).toBe("kaynak_erisilemedi");
    expect(r.zarf.sorgu_yorumu.notlar).toContain(KIMLIK_ARSIV_NOTU);
    const uriIle = await kararGetir(baglam(new SahteBekci(), { manifestler: kapaliManifestler() }), { tr_uri: uri });
    expect(uriIle.zarf.kaynak).toBe("arsiv"); // tr_uri ile çağrı her zaman çalışır
    expect(uriIle.zarf.sorgu_yorumu.notlar).not.toContain(KIMLIK_ARSIV_NOTU);
  });

  test("KV okunamadıysa «önbellek boş» denmez: kayıt olabilir", async () => {
    const kv = { get: async () => Promise.reject(new Error("kv okuma")), getWithMetadata: async () => Promise.reject(new Error("kv okuma")), put: async () => undefined };
    const ctx = baglam(new SahteBekci(), { manifestler: kapaliManifestler() });
    const r = await kararGetir({ ...ctx, env: Object.create(ctx.env, { KUNYE_KV: { value: kv } }) as typeof ctx.env }, { kimlik: `yargitay:${benzersiz("KH")}` });
    expect(r.zarf.durum).toBe("kaynak_erisilemedi");
    expect(r.zarf.sorgu_yorumu.notlar).not.toContain(KIMLIK_ARSIV_NOTU);
    expect(r.zarf.sorgu_yorumu.notlar.join(" ")).toContain("künye önbelleği okunamadı");
    expect(JSON.stringify(r.zarf)).not.toContain("önbellek boş");
  });

  test("not yalnız gerçekten çözülemeyen kimlik çağrısında düşer: künye önbellekteyken ve korpus: kimliğinde düşmez", async () => {
    const k = canliKarar(benzersiz("N1"));
    await yazBelge(ab, k, "Kira alacağı not sınaması sentetik karar.");
    await kunyeKaydet(env, [k]);
    const r = await kararGetir(baglam(new SahteBekci()), { kimlik: k.kimlik });
    expect(r.zarf.kaynak).toBe("arsiv");
    expect(r.zarf.sorgu_yorumu.notlar).not.toContain(KIMLIK_ARSIV_NOTU);
    const yok = await kararGetir(baglam(new SahteBekci()), { kimlik: "korpus:yargitay:99999" });
    expect(yok.zarf.sorgu_yorumu.notlar).not.toContain(KIMLIK_ARSIV_NOTU);
  });
});

describe("12a yeniden inceleme: M-R4 imleç uyuşmazlığında yanıltıcı mesaj yok", () => {
  const UZUN = Array.from({ length: 60 }, (_, i) => `Paragraf ${i}: kira alacağı davasında sentetik gerekçe cümlesi.`).join("\n\n");

  test("korpus: kimliği + başka kopyadan üretilmiş imleç: 'bulunamadı' değil devam_imleci_baska_belge", async () => {
    const k = await sogukKur(31, UZUN);
    const kimlik = `korpus:${k.corpus_id}`;
    const yanlis = `${"0".repeat(64)}`;
    const imlec = (await kararGetirZarfi(baglam(new SahteBekci()), { kimlik, depth: "full", max_tokens: 200 })).belgeler[0]!.devam_imleci!;
    await arkaPlanBitti();
    // imleci başka özetle yeniden kur: JSON içindeki sha'yı değiştir
    const nesne = JSON.parse(atob(imlec.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (imlec.length % 4)) % 4))) as { ofset: number; sha: string; b: string };
    const bozuk = btoa(JSON.stringify({ ...nesne, sha: yanlis })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await expect(kararGetirZarfi(baglam(new SahteBekci()), { kimlik, depth: "full", max_tokens: 200, devam_imleci: bozuk })).rejects.toMatchObject({ kod: "devam_imleci_baska_belge" });
    // kapı düzeyi: "arşivde bulunamadı" denmez; not imleç uyuşmazlığını söyler ve bayrak yükselir
    const ham = await kararGetir(baglam(new SahteBekci()), { kimlik }, { imlecSha: yanlis });
    expect(ham.zarf.durum).toBe("kaynak_erisilemedi");
    expect(ham.imlecUyusmadi).toBe(true);
    expect(ham.zarf.sorgu_yorumu.notlar).toContain(IMLEC_NOTU);
    expect(ham.zarf.sorgu_yorumu.notlar.some((n) => n.includes("arşivde bulunamadı"))).toBe(false);
    await expect(kararGetirZarfi(baglam(new SahteBekci()), { kimlik, depth: "full", max_tokens: 200, devam_imleci: bozuk })).rejects.toBeInstanceOf(DerinlikHatasi);
    // doğru imleç yine çalışır
    const z2 = await kararGetirZarfi(baglam(new SahteBekci()), { kimlik, depth: "full", max_tokens: 200, devam_imleci: imlec });
    expect(z2.durum).toBe("sonuc_var");
  });

  test("canlı-kökenli imleç + canlı kapalı: kaynak_aktif_degil değil devam_imleci_baska_belge (imleçsiz yeniden okuma arşivden çalışır)", async () => {
    const k = canliKarar(benzersiz("CL"));
    const ham = new TextEncoder().encode(`<html><p>${UZUN}</p></html>`);
    const belge: Belge = { kunye: k, mime: "text/html", metin: UZUN, ham_sha256: await sha256Hex(ham), ham_b64: null, uyarilar: [] };
    await kunyeKaydet(env, [k]);
    const bekci = new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: belge });
    const z1 = await kararGetirZarfi(baglam(bekci), { kimlik: k.kimlik, depth: "full", max_tokens: 200 });
    const imlec = z1.belgeler[0]!.devam_imleci!;
    await yazBelge(ab, k, UZUN);
    const kapali = baglam(new SahteBekci(), { manifestler: kapaliManifestler() });
    await expect(kararGetirZarfi(kapali, { kimlik: k.kimlik, depth: "full", max_tokens: 200, devam_imleci: imlec })).rejects.toMatchObject({ kod: "devam_imleci_baska_belge" });
    const imlecsiz = await kararGetirZarfi(baglam(new SahteBekci(), { manifestler: kapaliManifestler() }), { kimlik: k.kimlik, depth: "full", max_tokens: 200 });
    expect(imlecsiz.kaynak).toBe("arsiv");
    await arkaPlanBitti();
  });

  test("uyuşmayan imleç ama canlı kopya açık: canlı sunar, hata yok", async () => {
    const k = canliKarar(benzersiz("AC"));
    const ham = new TextEncoder().encode(`<html><p>${UZUN}</p></html>`);
    const belge: Belge = { kunye: k, mime: "text/html", metin: UZUN, ham_sha256: await sha256Hex(ham), ham_b64: null, uyarilar: [] };
    await kunyeKaydet(env, [k]);
    const bekci = new SahteBekci().yanit("yargitay", "getir", { tamam: true, veri: belge });
    const z1 = await kararGetirZarfi(baglam(bekci), { kimlik: k.kimlik, depth: "full", max_tokens: 200 });
    await yazBelge(ab, k, UZUN);
    const z2 = await kararGetirZarfi(baglam(bekci), { kimlik: k.kimlik, depth: "full", max_tokens: 200, devam_imleci: z1.belgeler[0]!.devam_imleci! });
    expect(z2.durum).toBe("sonuc_var");
    expect(z2.kaynak).toBe("yargitay");
    await arkaPlanBitti();
  });
});

// --- aynı numaralı iki AYM kararı (son inceleme 5, §5) ------------------------------------------------------------------------------

describe("aynı numaralı iki AYM kararı: `tr://aym/…` adresi ikisini ayırmaz", () => {
  const ADRES = "tr://aym/bireysel/2023-4567";
  const TEDBIR_UUID = "aaaaaaaa-0000-4000-8000-000000000001";
  const ESAS_UUID = "bbbbbbbb-0000-4000-8000-000000000002";
  const aym = (ozel: Record<string, unknown> = {}): Kunye =>
    karar({ kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Genel Kurul", esas_no: "2023/4567", karar_no: null, tr_uri: ADRES, ...ozel });
  const tedbir = aym({ kimlik: `aym:BireyselBasvuru:${TEDBIR_UUID}`, karar_tarihi: "2023-05-10" });
  const esas = aym({ kimlik: `aym:BireyselBasvuru:${ESAS_UUID}`, karar_tarihi: "2025-11-19" });

  /** AYM adaptörünün `getir` çıktısı: künyesizdir (kapı önbellekten doldurur), ham baytlarını taşır. */
  async function aymBelgesi(metin: string): Promise<Belge> {
    const ham = new TextEncoder().encode(`<p>${metin}</p>`);
    return { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: btoa(String.fromCharCode(...ham)), uyarilar: [] };
  }

  /** Üretimdeki yol: canlı okuma → ham kopya R2'ye, ileti kuyruğa → kuyruk tüketicisi D1'e. Arşivden dönen okumada ileti doğmaz. */
  async function oku(bekci: SahteBekci, istek: { kimlik: string; tr_uri?: string }): ReturnType<typeof kararGetir> {
    const iletiler: ArsivMesaji[] = [];
    const kuyruklu = Object.create(env, { ARSIV_KUYRUK: { value: { send: async (m: ArsivMesaji) => void iletiler.push(m) } } }) as Env;
    const r = await kararGetir(baglam(bekci, { env: kuyruklu }), istek);
    await arkaPlanBitti();
    const ack = vi.fn();
    await arsivKuyruguIsle({ queue: "arsiv", messages: iletiler.map((body) => ({ id: "1", timestamp: SAAT, attempts: 1, body, ack, retry: vi.fn() })) } as unknown as MessageBatch<ArsivMesaji>, env as unknown as Env, ab);
    expect(ack).toHaveBeenCalledTimes(iletiler.length);
    return r;
  }

  test.each([
    ["ikincisi uzunsa arşivde ilkinin yerini alır", "Sentetik tedbir kararı: talep kabul edildi.", "Sentetik esas kararı: başvuru kabul edilebilir bulundu, mülkiyet hakkı ihlal edildi.", esas],
    ["ikincisi kısaysa arşivde ilki kalır", "Sentetik tedbir kararı: talebin gerekçesi uzun uzun anlatılır ve kabul edilir.", "Sentetik esas kararı: ihlal yok.", tedbir],
  ])("her kimlik KENDİ metnini döndürür; %s", async (_ad, tedbirMetni, esasMetni, arsivdeKalan) => {
    const belgeler: Record<string, Belge> = { [TEDBIR_UUID]: await aymBelgesi(tedbirMetni), [ESAS_UUID]: await aymBelgesi(esasMetni) };
    const bekci = new SahteBekci()
      .yanit("aym", "ara", (i) => arama((i.govde as { tip: string }).tip === "BireyselBasvuru" ? [tedbir, esas] : []))
      .yanit("aym", "getir", (i) => ({ tamam: true, veri: belgeler[(i.govde as { uuid: string }).uuid]! }));
    await federasyonAra(baglam(bekci), { metin: "mülkiyet hakkı", mahkeme_duzeyi: ["anayasa"] }); // iki künye de önbellekte
    await arkaPlanBitti();

    expect((await oku(bekci, { kimlik: tedbir.kimlik })).belge!.metin).toBe(tedbirMetni); // canlıdan; arşive alındı
    const ikinci = await oku(bekci, { kimlik: esas.kimlik });
    expect(ikinci.belge!.metin).toBe(esasMetni);
    expect(ikinci.zarf).toMatchObject({ kaynak: "aym", agent_action_hint: "auto_proceed", sorgu_yorumu: { notlar: [BASKA_KARAR_NOTU] } });

    // Yazma yolu ikisini tek satırda toplar ve iki kimliği de listeler. Liste «aynı karar» demek değildir, ama gereklidir: docs/kurulum.md §D.7 silinecek ham kopyaların klasörlerini buradan bulur.
    const satirlar = await DB.prepare("SELECT kimlik, json_extract(kunye_json, '$.kimlik') AS kunye_kimlik, es_kimlikler_json FROM belge").all();
    expect(satirlar.results).toEqual([{ kimlik: ADRES, kunye_kimlik: arsivdeKalan.kimlik, es_kimlikler_json: JSON.stringify([tedbir.kimlik, esas.kimlik]) }]);
    for (const [k, metin] of [[tedbir, tedbirMetni], [esas, esasMetni]] as const) {
      const r = await oku(bekci, { kimlik: k.kimlik });
      expect(r.belge!.metin).toBe(metin);
      expect(r.zarf.belgeler[0]!.kunye).toMatchObject({ kimlik: k.kimlik, karar_tarihi: k.karar_tarihi, es_kimlikler: [] }); // öbür karar «eş kimlik» diye gösterilmez
      expect(r.zarf.kaynak).toBe(k === arsivdeKalan ? "arsiv" : "aym"); // arşivdeki karar arşivden gelmeyi sürdürür
    }
  });

  const KORPUS_METNI = "Sentetik tedbir kararı: korpustaki metin.";
  const SICAK_METIN = "Sentetik karar: canlıdan okunan daha uzun metin sıcakta duruyor.";
  test.each([
    ["başka kararsa kendi SOĞUK kaydından", esas, KORPUS_METNI],
    ["aynı kararsa (tarih soğuk künyeyle aynı) sıcaktan", tedbir, SICAK_METIN],
  ])("korpus: kimliği: sıcaktaki canlı kopya %s okunur (canlıya gidilmez, not düşmez)", async (_ad, sicaktaki, beklenen) => {
    const k = await sogukKur(41, KORPUS_METNI, { corpus_id: `aym_bb:${TEDBIR_UUID}`, source: "aym_bb", daire: "Genel Kurul", esas_no: "2023/4567", karar_no: null, karar_tarihi: "2023-05-10" });
    await yazBelge(ab, sicaktaki, SICAK_METIN);
    const bekci = new SahteBekci();
    const r = await kararGetir(baglam(bekci), { kimlik: `korpus:${k.corpus_id}` });
    expect(r.belge!.metin).toBe(beklenen);
    expect(r.zarf.sorgu_yorumu.notlar).toEqual([]);
    expect(bekci.cagrilar).toEqual([]);
  });

  const korpus = (ozel: Record<string, unknown> = {}): Kunye => aym({ kaynak: "korpus", kimlik: `korpus:aym_bb:${TEDBIR_UUID}`, karar_tarihi: "2023-05-10", ...ozel });

  test("künye önbelleği boşken aym: kimliği ve adres birlikte: öbür kararın korpus kopyası istenen karar diye sunulmaz; kopyaya yalnız adresle ulaşılır", async () => {
    await yazBelge(ab, korpus(), KORPUS_METNI);
    const istek = { kimlik: "aym:BireyselBasvuru:cccccccc-0000-4000-8000-000000000003", tr_uri: ADRES }; // bu dosyada hiç aranmayan kimlik (KV testler arasında temizlenmez)
    expect(await kunyeBul(env, istek.kimlik)).toBeNull();
    const kesik = await oku(new SahteBekci().yanit("aym", "getir", { tamam: false, sebep: "zaman_asimi" }), istek);
    expect(kesik.zarf).toMatchObject({ durum: "kaynak_erisilemedi", belgeler: [], sorgu_yorumu: { notlar: [KARAR_DOGRULANAMADI_NOTU, KIMLIK_ARSIV_NOTU] } });
    // Notun gösterdiği yol: yalnız adres, kopyayı KENDİ künyesiyle verir (tarihi hangi karar olduğunu söyler).
    const adresle = await kararGetir(baglam(new SahteBekci()), { tr_uri: ADRES });
    expect(adresle.zarf).toMatchObject({ kaynak: "arsiv", belgeler: [{ kunye: { kimlik: korpus().kimlik, karar_tarihi: "2023-05-10" } }], sorgu_yorumu: { notlar: [] } });
    const esasMetni = "Sentetik esas kararı: canlıdaki metin.";
    const canli = await oku(new SahteBekci().yanit("aym", "getir", { tamam: true, veri: await aymBelgesi(esasMetni) }), istek);
    expect(canli.belge!.metin).toBe(esasMetni);
    expect(canli.zarf).toMatchObject({ kaynak: "aym", sorgu_yorumu: { notlar: [KARAR_DOGRULANAMADI_NOTU] } });
  });

  // docs/kurulum.md §A.9, 6 (g): içe aktarma sonrası denetimin çıktıları.
  test.each<[string, string | null, Record<string, unknown>]>([
    ["korpustakiyle aynıysa korpus kopyası sunulur", "2023-05-10", { kaynak: "arsiv", belgeler: [{ kunye: { kaynak_kolu: "arsiv_soguk" } }], sorgu_yorumu: { notlar: [] } }],
    ["farklıysa canlıdan okunur, nedeni notta", "2023-05-11", { kaynak: "aym", sorgu_yorumu: { notlar: [BASKA_KARAR_NOTU] } }],
    ["yoksa canlıdan okunur, nedeni notta", null, { kaynak: "aym", sorgu_yorumu: { notlar: [KARAR_DOGRULANAMADI_NOTU] } }],
  ])("korpus içe aktarıldıktan sonra aramadan gelen aym: kimliği; canlı künyenin tarihi %s", async (_ad, karar_tarihi, beklenen) => {
    const canli = aym({ kimlik: "aym:BireyselBasvuru:dddddddd-0000-4000-8000-000000000004", karar_tarihi });
    await yazBelge(ab, korpus(), KORPUS_METNI, { kaynak_kolu: "arsiv_soguk" }); // içe aktarmanın yazdığı kol
    const bekci = new SahteBekci()
      .yanit("aym", "ara", (i) => arama((i.govde as { tip: string }).tip === "BireyselBasvuru" ? [canli] : []))
      .yanit("aym", "getir", { tamam: true, veri: await aymBelgesi("Sentetik karar: canlıdaki metin.") });
    await federasyonAra(baglam(bekci), { metin: "mülkiyet hakkı", mahkeme_duzeyi: ["anayasa"] });
    await arkaPlanBitti();
    expect((await oku(bekci, { kimlik: canli.kimlik })).zarf).toMatchObject(beklenen);
  });

  const norm = { tur: "AYM_NORM", esas_no: "2023/45", tr_uri: "tr://aym/norm/2023-45", karar_tarihi: "2023-09-14" };
  const iste = (k: Kunye, ozel: Partial<ArsivGetirHedefi> = {}): ArsivGetirHedefi => ({ kimlik: k.kimlik, uri: null, kunye: k, ...ozel });
  const yargitay = { kaynak: "bedesten", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880" };
  /** Son sütun: kopya sunulmuyorsa düşen not, sunuluyorsa `null`. */
  test.each<[string, Kunye, ArsivGetirHedefi, string | null]>([
    // Başka karar olduğu BİLİNİYOR.
    ["tarih farklı (arşivdeki korpus kopyası)", korpus(), iste(esas), BASKA_KARAR_NOTU],
    ["karar numarası farklı, tarih aynı", korpus({ ...norm, karar_no: "2023/150" }), iste(aym({ ...norm, kimlik: "aym:NormDenetimi:n1", karar_no: "2023/151" })), BASKA_KARAR_NOTU],
    ["yalnız aym: kimlikleri farklı, tarih bilinmiyor", aym({ ...tedbir, karar_tarihi: null }), iste(aym({ ...esas, karar_tarihi: null })), BASKA_KARAR_NOTU],
    ["künye önbelleği boş, kimlik ve adres birlikte verilmiş: kimlikler farklı", tedbir, iste(esas, { uri: ADRES, kunye: null }), BASKA_KARAR_NOTU],
    ["iki ayrı korpus kaydı, tarihleri aynı", korpus(), iste(korpus({ kimlik: `korpus:aym_bb:${ESAS_UUID}` })), BASKA_KARAR_NOTU],
    // İstenen kararın karşılaştırılacak hiçbir alanı bilinmiyor: aynı karar olduğu DOĞRULANAMAZ.
    ["künye önbelleği boş, arşivdeki korpus kopyası", korpus(), iste(esas, { uri: ADRES, kunye: null }), KARAR_DOGRULANAMADI_NOTU],
    ["önbellekteki künyenin tarihi ve numarası yok", korpus(), iste(aym({ ...esas, karar_tarihi: null })), KARAR_DOGRULANAMADI_NOTU],
    ["tarih yok, karar numarası okunamıyor", korpus({ ...norm, karar_no: "2023/51" }), iste(aym({ ...norm, kimlik: "aym:NormDenetimi:n1", karar_no: "2023/51 (tedbir)", karar_tarihi: null })), KARAR_DOGRULANAMADI_NOTU],
    ["korpus: kimliğinin soğuk künyesi yok, arşivdeki canlı kopya", esas, iste(korpus(), { uri: ADRES, kunye: null }), KARAR_DOGRULANAMADI_NOTU],
    // Aynı karar, ya da karşılaştırılan alanlarda fark yok: arşiv sunulur.
    ["aynı karar", tedbir, iste(tedbir), null],
    ["aynı kimlik, künye önbelleği boş", tedbir, iste(tedbir, { uri: ADRES, kunye: null }), null],
    ["aynı kimlik, tarihi kaynakta düzeltilmiş", tedbir, iste(aym({ ...tedbir, karar_tarihi: "2023-05-11" })), null],
    ["aynı kimlik, karar numarası kaynakta düzeltilmiş", aym({ ...norm, kimlik: "aym:NormDenetimi:n1", karar_no: "2023/15" }), iste(aym({ ...norm, kimlik: "aym:NormDenetimi:n1", karar_no: "2023/150" })), null],
    ["aynı kararın korpus kopyası", korpus(), iste(tedbir), null],
    ["tarih yalnız istekte dolu", korpus({ karar_tarihi: null }), iste(tedbir), null],
    ["tarih istekte yok, karar numarası aynı", korpus({ ...norm, karar_no: "2023/51" }), iste(aym({ ...norm, kimlik: "aym:NormDenetimi:n1", karar_no: "2023/51", karar_tarihi: null })), null],
    ["karar numarasının yazımı farklı", korpus({ ...norm, karar_no: "2023/051" }), iste(aym({ ...norm, kimlik: "aym:NormDenetimi:n1", karar_no: "2023-51" })), null],
    ["karar numarası okunamıyor", korpus({ ...norm, karar_no: "2023/51 (tedbir)" }), iste(aym({ ...norm, kimlik: "aym:NormDenetimi:n1", karar_no: "2023/51" })), null],
    ["kimliğin yalnız harf büyüklüğü farklı", tedbir, iste(aym({ ...tedbir, kimlik: `aym:BireyselBasvuru:${TEDBIR_UUID.toUpperCase()}` })), null],
    ["adresle istek: önbellekteki künye öbür kararın", tedbir, { kimlik: null, uri: ADRES, kunye: esas }, null],
    ["AYM dışı adres karar numarasını taşır: tarih farkı arşivi atlatmaz", karar({ ...yargitay, kimlik: "bedesten:1", karar_tarihi: "2025-06-03" }), iste(karar({ ...yargitay, kimlik: "bedesten:2", karar_tarihi: "2025-06-04" })), null],
  ])("ölçüt: %s", async (_ad, arsivdeki, hedef, beklenen) => {
    await yazBelge(ab, arsivdeki, "Sentetik karar metni.");
    const r = await arsivdenKararGetir(ab, hedef);
    expect({ durum: r.durum, notlar: r.notlar }).toEqual(beklenen === null ? { durum: "bulundu", notlar: [] } : { durum: "yok", notlar: [beklenen] });
  });
});

// --- kimlik ve tr_uri birlikte (son inceleme 6, S7) ---------------------------------------------------------------------------------

describe("kimlik ve tr_uri birlikte: kimlik önceliklidir, arşivde de", () => {
  const kunyeKur = (ozel: Record<string, unknown>): Kunye => {
    const k = karar({ kaynak: "bedesten", tur: "YARGITAYKARARI", daire: "9. Hukuk Dairesi", ...ozel });
    return { ...k, tr_uri: kunyedenUri(k) };
  };
  const C_NO = { esas_no: "2023/11", karar_no: "2024/22" };
  const A = kunyeKur({ kimlik: "bedesten:701", esas_no: "2024/512", karar_no: "2025/880" });
  const C = kunyeKur({ kimlik: "bedesten:702", ...C_NO });
  const A_METNI = "Sentetik A kararının metni.";
  const C_METNI = "Sentetik C kararının metni.";
  const C_UZUN = "Sentetik C kararının metni, ikinci kopyada daha uzun.";
  const istinaf = kunyeKur({ kimlik: "bedesten:705", tur: "ISTINAFHUKUK", mahkeme: "Ankara Bölge Adliye Mahkemesi 5. Hukuk Dairesi", daire: null, esas_no: "2024/1", karar_no: "2024/2" });
  const adressiz = kunyeKur({ kimlik: "bedesten:706", tur: "bilinmeyen", daire: null, esas_no: "2024/3", karar_no: "2024/4" });
  const aymC = kunyeKur({ kimlik: "aym:BireyselBasvuru:c1", kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Genel Kurul", esas_no: "2023/77", karar_no: null });
  const C_SOGUK = "Sentetik C kararının soğuktaki tam metni.";

  /** Sunulan metin, uyarılar ve notlar. `imlecMetni`: `devam_imleci`nin üretildiği kopyanın metni. */
  const getirOzeti = async (hedef: ArsivGetirHedefi, imlecMetni: string | null = null) => {
    const r = await arsivdenKararGetir(ab, hedef, { imlecSha: imlecMetni === null ? null : await sha256Hex(imlecMetni), arkaPlan: (is) => void bekleyenler.push(is) });
    return { metin: r.durum === "bulundu" ? r.belge.metin : null, uyarilar: r.durum === "hata" ? [r.ayrinti] : (r.uyarilar ?? []), notlar: r.notlar };
  };
  /** `KIMLIK_FARKLI_NOTU` ile `eslesme_belirsiz` uyarısı hep BİRLİKTE düşer: not «denetleyin» derken ajan ipucu «ilerle» demesin. */
  const beklenen = (metin: string | null, notlar: string[]) => ({ metin, uyarilar: notlar.includes(KIMLIK_FARKLI_NOTU) ? ["eslesme_belirsiz"] : [], notlar });

  test.each<[string, [Kunye, string][], ArsivGetirHedefi, string | null, string[]]>([
    // Künye biliniyor: adres künyeden gelir, verilen adres kullanılmaz.
    ["künye biliniyor: başka kararın adresi yok sayılır", [[A, A_METNI], [C, C_METNI]], { kimlik: A.kimlik, uri: C.tr_uri, kunye: A }, A_METNI, [ADRES_KULLANILMADI_NOTU]],
    ["künye biliniyor, arşivde yalnız öbür karar var: sunulmaz", [[C, C_METNI]], { kimlik: A.kimlik, uri: C.tr_uri, kunye: A }, null, [ADRES_KULLANILMADI_NOTU]],
    ["künyede adres yok: verilen adres yine kullanılmaz, ama farklı olduğu da söylenemez", [[C, C_METNI]], { kimlik: adressiz.kimlik, uri: C.tr_uri, kunye: adressiz }, null, []],
    ["künye biliniyor, adres kendi adresi", [[A, A_METNI]], { kimlik: A.kimlik, uri: A.tr_uri, kunye: A }, A_METNI, []],
    ["künye biliniyor, kopya aynı kararın öbür kimliğinden", [[C, C_METNI]], { kimlik: "bedesten:703", uri: C.tr_uri, kunye: kunyeKur({ kimlik: "bedesten:703", ...C_NO }) }, C_METNI, []],
    // Künye bilinmiyor: kopya verilen adresle bulunur. Aynı ad uzayından başka bir kimliği varsa sunulur ama söylenir.
    ["künye bilinmiyor, kopyanın kimliği aynı", [[A, A_METNI]], { kimlik: A.kimlik, uri: A.tr_uri, kunye: null }, A_METNI, []],
    ["künye bilinmiyor, kimliğin yalnız harf büyüklüğü farklı", [[kunyeKur({ kimlik: "yargitay:ab-1", kaynak: "yargitay", ...C_NO }), C_METNI]], { kimlik: "yargitay:AB-1", uri: C.tr_uri, kunye: null }, C_METNI, []],
    ["künye bilinmiyor, aynı ad uzayında kimlik farklı", [[C, C_METNI]], { kimlik: A.kimlik, uri: C.tr_uri, kunye: null }, C_METNI, [KIMLIK_FARKLI_NOTU]],
    ["künye bilinmiyor, kopyanın eş kimliği aynı ad uzayından ve farklı", [[kunyeKur({ kimlik: "korpus:yargitay:900", kaynak: "korpus", ...C_NO }), C_UZUN], [C, C_METNI]], { kimlik: A.kimlik, uri: C.tr_uri, kunye: null }, C_UZUN, [KIMLIK_FARKLI_NOTU]],
    ["künye bilinmiyor, istenen kimlik kopyanın eş kimliği", [[C, C_METNI], [kunyeKur({ kimlik: "bedesten:703", ...C_NO }), C_UZUN]], { kimlik: C.kimlik, uri: C.tr_uri, kunye: null }, C_UZUN, []],
    ["künye bilinmiyor, ad uzayları farklı: karşılaştırılmaz, denetlenemediği söylenir", [[kunyeKur({ kimlik: "korpus:yargitay:900", kaynak: "korpus", ...C_NO }), C_METNI]], { kimlik: A.kimlik, uri: C.tr_uri, kunye: null }, C_METNI, [KIMLIK_DENETLENEMEDI_NOTU]],
    ["yalnız adres: önbellekteki künye ne olursa olsun verilen adres kullanılır", [[C, C_METNI]], { kimlik: null, uri: C.tr_uri, kunye: A }, C_METNI, []],
  ])("sıcak: %s", async (_ad, sicaktakiler, hedef, metin, notlar) => {
    for (const [k, m] of sicaktakiler) await yazBelge(ab, k, m);
    expect(await getirOzeti(hedef)).toEqual(beklenen(metin, notlar));
  });

  // S8: sıcak kayıt kısmiyken, imleç ona uymazken ve kimliğin arşivde KENDİ satırı varken de kural aynıdır. Soğukta hep C'nin tam metni durur.
  test.each<[string, [Kunye, string, "tam" | "kismi"][], ArsivGetirHedefi, string | null, string | null, string[]]>([
    // [ad, sıcaktakiler, hedef, imlecin üretildiği metin, sunulan metin, notlar]
    ["C'nin sıcak kaydı kısmi, metin soğuktan: fark yine söylenir", [[C, C_METNI, "kismi"]], { kimlik: A.kimlik, uri: C.tr_uri, kunye: null }, null, C_SOGUK, [KISMI_SOGUK_NOTU, KIMLIK_FARKLI_NOTU]],
    ["imleç C'nin sıcak kopyasına değil soğuktakine uyuyor: fark yine söylenir", [[C, C_METNI, "tam"]], { kimlik: A.kimlik, uri: C.tr_uri, kunye: null }, C_SOGUK, C_SOGUK, [KIMLIK_FARKLI_NOTU]],
    ["kısmi kayıt istenen kimliği taşıyor: fark notu düşmez", [[C, C_METNI, "kismi"]], { kimlik: C.kimlik, uri: C.tr_uri, kunye: null }, null, C_SOGUK, [KISMI_SOGUK_NOTU]],
    ["kopya sunulmuyorsa fark notu da düşmez", [[istinaf, C_METNI, "kismi"]], { kimlik: A.kimlik, uri: istinaf.tr_uri, kunye: null }, null, null, [KISMI_CANLI_NOTU]],
    ["kimliğin kendi satırı var: başka kararın adresi önüne geçmez", [[adressiz, A_METNI, "tam"], [C, C_METNI, "tam"]], { kimlik: adressiz.kimlik, uri: C.tr_uri, kunye: null }, null, A_METNI, []],
    ["kimliğin kendi satırı var, öbür karar korpus kopyası", [[adressiz, A_METNI, "tam"], [kunyeKur({ kimlik: "korpus:yargitay:900", kaynak: "korpus", ...C_NO }), C_METNI, "tam"]], { kimlik: adressiz.kimlik, uri: C.tr_uri, kunye: null }, null, A_METNI, []],
    ["AYM: kimliğin kendi satırı var, öbür kararın adresi yüzünden arşiv atlanmaz", [[kunyeKur({ ...aymC, kimlik: "aym:BireyselBasvuru:a1", esas_no: "2023-78" }), A_METNI, "tam"], [aymC, C_METNI, "tam"]], { kimlik: "aym:BireyselBasvuru:a1", uri: aymC.tr_uri, kunye: null }, null, A_METNI, []],
    ["kimliğin kendi satırı kısmi: başka kararın tam metni ne sıcaktan ne soğuktan sunulur", [[adressiz, A_METNI, "kismi"], [C, C_METNI, "tam"]], { kimlik: adressiz.kimlik, uri: C.tr_uri, kunye: null }, null, null, [KISMI_CANLI_NOTU]],
    ["kimliğin kendi satırı var, imleç başka kararın soğuk metninden: sunulmaz", [[adressiz, A_METNI, "tam"]], { kimlik: adressiz.kimlik, uri: C.tr_uri, kunye: null }, C_SOGUK, null, [IMLEC_NOTU]],
  ])("sıcak ve soğuk: %s", async (_ad, sicaktakiler, hedef, imlec, metin, notlar) => {
    for (const [k, m, tamlik] of sicaktakiler) await yazBelge(ab, k, m, { tamlik });
    await sogukKur(53, C_SOGUK, { daire: "9. Hukuk Dairesi", ...C_NO });
    expect(await getirOzeti(hedef, imlec)).toEqual(beklenen(metin, notlar));
  });

  // Künyeden adres üretilemezse satır kimlikle açılır; künye sonradan düzelince ya AYNI satıra adres gelir ya da adresle İKİNCİ bir satır açılır. Çelişmeyen istek bundan etkilenmez.
  const ESKI_KOPYA = "Sentetik ilk kopyanın metni.";
  const YENI_KOPYA = "Sentetik düzelen kopyanın metni.";
  test.each<[string, Kunye, Kunye, "tam" | "kismi", string[], string, string[]]>([
    // [ad, ilk künye, düzelen künye, tamlık, sıcaktaki anahtarlar, sunulan metin, notlar] (verilen adres hep C'nin)
    ["tek satır, verilen adres başka kararın: kendi satırı sunulur, adresin kullanılmadığı söylenir", kunyeKur({ ...istinaf, tur: "TANINMAYAN" }), istinaf, "tam", [istinaf.kimlik], YENI_KOPYA, [ADRES_KULLANILMADI_NOTU]],
    ["tek satır kısmi, verilen adres kendi adresi: tam metin soğuktan gelir", kunyeKur({ ...C, esas_no: "2023-11" }), C, "kismi", [C.kimlik], C_SOGUK, [KISMI_SOGUK_NOTU]],
    ["iki satır, verilen adres kendi adresi: adresteki (yeni) satır sunulur", kunyeKur({ ...C, tur: "TANINMAYAN", mahkeme: "9. Hukuk Dairesi", daire: null }), C, "tam", [C.kimlik, C.tr_uri!], YENI_KOPYA, []],
  ])("künyesi sonradan düzelen karar: %s", async (_ad, ilk, duzelen, tamlik, anahtarlar, metin, notlar) => {
    await yazBelge(ab, ilk, ESKI_KOPYA, { tamlik });
    await yazBelge(ab, duzelen, YENI_KOPYA, { tamlik });
    expect((await DB.prepare("SELECT kimlik FROM belge ORDER BY kimlik").all<{ kimlik: string }>()).results.map((s) => s.kimlik)).toEqual(anahtarlar);
    await sogukKur(54, C_SOGUK, { daire: "9. Hukuk Dairesi", ...C_NO });
    expect(await getirOzeti({ kimlik: duzelen.kimlik, uri: C.tr_uri, kunye: null })).toEqual(beklenen(metin, notlar));
  });

  test("fark uyarısı sıcak tavan uyarısının yerine geçmez: ikisi birlikte düşer", async () => {
    await yazBelge(ab, C, C_METNI, { tamlik: "kismi" });
    await sogukKur(55, C_SOGUK, { daire: "9. Hukuk Dairesi", ...C_NO });
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES ('sicak_tavan', ?1, '2027-01-20T12:00:00.000+03:00')").bind(JSON.stringify({ size_after: 9e12 })).run();
    expect(await getirOzeti({ kimlik: A.kimlik, uri: C.tr_uri, kunye: null })).toEqual({ ...beklenen(C_SOGUK, [KISMI_SOGUK_NOTU, KIMLIK_FARKLI_NOTU]), uyarilar: ["sicak_tavan", "eslesme_belirsiz"] });
  });

  // S9: kopyada istenen kimlikle karşılaştırılacak kimlik yoksa (yalnız korpus kopyası) bunu nötr bir not söyler. İlk okuma soğuktan gelir ve kararı sıcağa alır, ikincisi sıcaktan gelir: sonuç aynıdır.
  test.each<[string, ArsivGetirHedefi, string[]]>([
    ["künyesi bilinmeyen kimlik ve adres: denetlenemediği söylenir", { kimlik: A.kimlik, uri: C.tr_uri, kunye: null }, [KIMLIK_DENETLENEMEDI_NOTU]],
    ["yalnız kimlik: not düşmez", { kimlik: "korpus:yargitay:7056", uri: null, kunye: null }, []],
    ["yalnız adres: not düşmez", { kimlik: null, uri: C.tr_uri, kunye: null }, []],
    ["künyesi bilinen kimlik ve adres: not düşmez", { kimlik: C.kimlik, uri: C.tr_uri, kunye: C }, []],
  ])("yalnız korpus kopyası, %s", async (_ad, hedef, notlar) => {
    await sogukKur(56, C_SOGUK, { daire: "9. Hukuk Dairesi", ...C_NO, karar_tarihi: C.karar_tarihi });
    for (const katman of ["soğuk", "sıcak"]) {
      expect({ katman, ...(await getirOzeti(hedef)) }).toEqual({ katman, metin: C_SOGUK, uyarilar: [], notlar });
      await arkaPlanBitti(); // karar sıcağa alındı
      await R2.delete(r2Anahtarlari.splice(0)); // paket yok: ikinci okuma yalnız sıcaktan gelebilir
    }
  });

  test("denetlenemedi notu nötrdür: uyarı düşmez, ajan ipucu auto_proceed kalır", async () => {
    await yazBelge(ab, kunyeKur({ kimlik: "korpus:yargitay:900", kaynak: "korpus", ...C_NO }), C_METNI);
    expect(await kunyeBul(env, "bedesten:9702")).toBeNull(); // künye bilinmiyor
    const { zarf } = await kararGetir(baglam(new SahteBekci()), { kimlik: "bedesten:9702", tr_uri: C.tr_uri! });
    expect({ uyari: zarf.uyari, ipucu: zarf.agent_action_hint, notlar: zarf.sorgu_yorumu.notlar }).toEqual({ uyari: [], ipucu: "auto_proceed", notlar: [KIMLIK_DENETLENEMEDI_NOTU] });
  });

  test("ajan ipucu: fark notu düşen yanıtta proceed_with_caveat, kendi satırından ya da kendi adresinden okunanda auto_proceed", async () => {
    await yazBelge(ab, adressiz, A_METNI);
    await yazBelge(ab, C, C_METNI);
    for (const [kimlik, metin, uyari, ipucu] of [
      ["bedesten:9701", C_METNI, ["eslesme_belirsiz"], "proceed_with_caveat"],
      [C.kimlik, C_METNI, [], "auto_proceed"],
      [adressiz.kimlik, A_METNI, [], "auto_proceed"],
    ] as const) {
      expect(await kunyeBul(env, kimlik)).toBeNull(); // künye bilinmiyor
      const r = await kararGetir(baglam(new SahteBekci()), { kimlik, tr_uri: C.tr_uri! });
      expect({ kimlik, metin: r.belge?.metin, uyari: r.zarf.uyari, ipucu: r.zarf.agent_action_hint }).toEqual({ kimlik, metin, uyari, ipucu });
    }
  });

  test("soğuk: künyesi bilinen istinaf kararı, başka kararın Yargıtay adresiyle istenince o kararın soğuk kaydı sunulmaz", async () => {
    await sogukKur(51, C_METNI, { daire: "9. Hukuk Dairesi", ...C_NO });
    expect(await arsivdenKararGetir(ab, { kimlik: istinaf.kimlik, uri: C.tr_uri, kunye: istinaf })).toEqual({ durum: "yok", notlar: [ADRES_KULLANILMADI_NOTU] });
  });

  test("korpus: kimliğinin künyesi soğuktan bilinir: başka kararın sıcak kopyası değil, kendi soğuk kaydı sunulur", async () => {
    const k = await sogukKur(52, A_METNI, { daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880" });
    await yazBelge(ab, C, C_METNI);
    const r = await kararGetir(baglam(new SahteBekci()), { kimlik: `korpus:${k.corpus_id}`, tr_uri: C.tr_uri! });
    expect(r.belge!.metin).toBe(A_METNI);
    expect(r.zarf.sorgu_yorumu.notlar).toEqual([ADRES_KULLANILMADI_NOTU]);
    await arkaPlanBitti();
  });

  test("arşiv açık da kapalı da olsa aynı karar döner: künyesi önbellekteki kimlik kendi metnini verir", async () => {
    await yazBelge(ab, C, C_METNI);
    await kunyeKaydet(env, [A]);
    for (const arsiv of [ab, null]) {
      const bekci = new SahteBekci().yanit("bedesten", "getir", { tamam: true, veri: await canliBelge(A, A_METNI) });
      const r = await kararGetir(baglam(bekci, { arsiv }), { kimlik: A.kimlik, tr_uri: C.tr_uri! });
      expect(r.belge!.metin).toBe(A_METNI);
      expect(r.zarf.belgeler[0]!.kunye).toMatchObject({ kimlik: A.kimlik });
    }
    await arkaPlanBitti();
  });

  // S7-M1: `korpus:` kimliğinin canlı karşılığı yoktur; arşivin notu canlıya gidildiğini söylerse sonraki notla çelişir.
  test.each<[string, Kunye, "tam" | "kismi", string, string]>([
    ["başka karar", kunyeKur({ kimlik: "korpus:aym_bb:b1", kaynak: "korpus", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", esas_no: "2023/77", karar_no: null }), "tam", "korpus:aym_bb:a1", BASKA_KARAR_NOTU],
    ["kısmi kayıt", C, "kismi", "korpus:yargitay:999999", KISMI_CANLI_NOTU],
  ])("korpus: kimliğinde «%s» notu canlıya gidildiğini söylemez", async (_ad, sicaktaki, tamlik, kimlik, not) => {
    await yazBelge(ab, sicaktaki, C_METNI, { tamlik });
    const bekci = new SahteBekci();
    const { zarf } = await kararGetir(baglam(bekci), { kimlik, tr_uri: sicaktaki.tr_uri! });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", belgeler: [], sorgu_yorumu: { notlar: [not, expect.stringContaining("canlı kaynakta karşılığı yoktur")] } });
    expect(zarf.sorgu_yorumu.notlar.join(" ")).not.toContain("canlı kaynağa gidildi");
    expect(bekci.cagrilar).toEqual([]);
  });
});

// --- belge numarasıyla arşiv (tur 28, madde 2) ---------------------------------------------------------------------------------

describe("belge numarasıyla arşiv: canlının numarası arşivdeki corpus_id'nin numarasıdır", () => {
  const HGK = { daire: "Hukuk Genel Kurulu", esas_no: "2017/1637", karar_no: "2020/13", karar_tarihi: "2020-01-14" };
  const canliKunye = (no: string, ozel: Record<string, unknown> = {}): Kunye => {
    const k = karar({ kaynak: "bedesten", tur: "YARGITAYKARARI", kimlik: `bedesten:${no}`, resmi_link: `https://ornek.test/${no}`, ...HGK, ...ozel });
    return { ...k, tr_uri: kunyedenUri(k) };
  };
  const danistay = { corpus_id: "danistay:801", source: "danistay", daire: "6. Daire", esas_no: "2018/5", karar_no: "2019/6" };
  const CANLI_METIN = "Sentetik canlı karar metni.";
  const sogukla = (db: D1Database) => sahteBaglam({ env: Object.create(env, { ARSIV_SOGUK: { value: db, enumerable: true } }) as Env });
  const canliBekci = async (k: Kunye): Promise<SahteBekci> => new SahteBekci().yanit("bedesten", "getir", { tamam: true, veri: await canliBelge(k, CANLI_METIN) });

  test.each([
    ["bedesten:800", "korpus:yargitay:800"],
    ["yargitay:800", "korpus:yargitay:800"],
    ["bedesten:801", "korpus:danistay:801"],
    ["danistay:801", "korpus:danistay:801"],
  ])("künye önbelleği boşken %s arşivden açılır, siteye gidilmez", async (kimlik, arsivKimligi) => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:800", ...HGK });
    await sogukKur(1, SOGUK_METIN, danistay);
    const bekci = new SahteBekci();
    for (const katman of ["soguk", "sicak"]) {
      const { zarf, belge } = await kararGetir(baglam(bekci), { kimlik });
      expect({ katman, kaynak: zarf.kaynak, kimlik: zarf.belgeler[0]?.kunye, metin: belge?.metin }).toMatchObject({ kaynak: "arsiv", kimlik: { kimlik: arsivKimligi }, metin: SOGUK_METIN });
      expect({ uyari: zarf.uyari, notlar: zarf.sorgu_yorumu.notlar }).toEqual({ uyari: [], notlar: [] });
      await arkaPlanBitti(); // karar sıcağa alındı
      await R2.delete(r2Anahtarlari.splice(0)); // paket yok: ikinci okuma yalnız sıcaktan gelebilir
    }
    expect(bekci.cagrilar).toEqual([]);
  });

  test("sıcakta yalnız adresiyle duran karar da bulunur: adresi soğuk künyeden gelir", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:800", ...HGK });
    await yazBelge(ab, canliKunye("800"), CANLI_METIN);
    await R2.delete(r2Anahtarlari.splice(0)); // paket yok: metin yalnız sıcaktan gelebilir
    const { zarf, belge } = await kararGetir(baglam(new SahteBekci()), { kimlik: "bedesten:800" });
    expect({ kaynak: zarf.kaynak, metin: belge?.metin }).toEqual({ kaynak: "arsiv", metin: CANLI_METIN });
  });

  test.each<[string, Record<string, unknown>, Partial<SogukKunye>]>([
    ["üçü de aynı", {}, {}],
    ["arşivdeki esasta daire yazılı", { esas_no: "2017/2122" }, { esas_no: "2017/(7)22-2122" }],
    ["önbellekteki esasta daire yazılı", { esas_no: "2017/(7)22-2122" }, { esas_no: "2017/2122" }],
    ["daire adı başka yazılmış", { daire: "Yargıtay Hukuk Genel Kurulu" }, {}],
    ["önbellekteki künyenin karar numarası yok", { karar_no: null }, {}],
    ["arşivdekinin tarihi yok", {}, { karar_tarihi: null }],
  ])("önbellekteki künyeyle uyuşan karar arşivden verilir: %s", async (_ad, onbellekte, arsivde) => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:800", ...HGK, ...arsivde });
    await kunyeKaydet(env, [canliKunye("800", onbellekte)]);
    const bekci = new SahteBekci();
    const { zarf, belge } = await kararGetir(baglam(bekci), { kimlik: "bedesten:800" });
    expect({ kaynak: zarf.kaynak, metin: belge?.metin, notlar: zarf.sorgu_yorumu.notlar, cagri: bekci.cagrilar.length }).toEqual({ kaynak: "arsiv", metin: SOGUK_METIN, notlar: [], cagri: 0 });
    await arkaPlanBitti();
  });

  test.each<[string, Partial<SogukKunye>]>([
    ["esas", { esas_no: "2017/1638" }],
    ["karar", { karar_no: "2020/14" }],
    ["tarih", { karar_tarihi: "2020-01-15" }],
  ])("önbellekteki künyeyle %s uyuşmuyorsa arşivdeki verilmez, siteye gidilir", async (_ad, arsivde) => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:800", ...HGK, ...arsivde });
    const k = canliKunye("800");
    await kunyeKaydet(env, [k]);
    const bekci = await canliBekci(k);
    const { zarf, belge } = await kararGetir(baglam(bekci), { kimlik: k.kimlik });
    expect({ kaynak: zarf.kaynak, metin: belge?.metin }).toEqual({ kaynak: "bedesten", metin: CANLI_METIN });
    expect(zarf.sorgu_yorumu.notlar).toContain(KUNYE_UYUSMADI_NOTU);
    expect(bekci.kaynaga("bedesten", "getir")).toHaveLength(1);
    await arkaPlanBitti();
  });

  test("aynı numarayı iki mahkemenin kararı taşıyorsa hiçbiri seçilmez; künyesi ya da kimliği mahkemeyi söylerse onunki verilir", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:801", ...HGK });
    await sogukKur(1, SOGUK_METIN, danistay);
    const k = canliKunye("801");
    const bekci = await canliBekci(k);
    const belirsiz = await kararGetir(baglam(bekci), { kimlik: k.kimlik });
    expect(belirsiz.zarf.kaynak).toBe("bedesten");
    expect(belirsiz.zarf.sorgu_yorumu.notlar).toContain(BELGE_NO_BELIRSIZ_NOTU);
    expect((await kararGetir(baglam(bekci), { kimlik: "danistay:801" })).zarf.belgeler[0]!.kunye).toMatchObject({ kimlik: "korpus:danistay:801" });
    await kunyeKaydet(env, [k]);
    expect((await kararGetir(baglam(bekci), { kimlik: k.kimlik })).zarf.belgeler[0]!.kunye).toMatchObject({ kimlik: "korpus:yargitay:801" });
    expect(bekci.cagrilar).toHaveLength(1);
    await arkaPlanBitti();
  });

  test("danistay:<no> arşivde yoksa aynı numarayla siteden açılır; gelen karar Danıştay'ın değilse uyarıyla döner", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:805", ...HGK });
    for (const [k, uyari] of [
      [canliKunye("802", { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "6. Daire" }), []],
      [canliKunye("805"), ["eslesme_belirsiz"]],
    ] as const) {
      const bekci = await canliBekci(k);
      const { zarf } = await kararGetir(baglam(bekci), { kimlik: k.kimlik.replace("bedesten", "danistay") });
      expect({ kaynak: zarf.kaynak, uyari: zarf.uyari }).toEqual({ kaynak: "bedesten", uyari });
      expect(bekci.kaynaga("bedesten", "getir")[0]).toMatchObject({ govde: { document_id: k.kimlik.slice("bedesten:".length) } });
    }
    await arkaPlanBitti();
  });

  test("numara olmayan kimlik için soğuk künyeye bakılmaz", async () => {
    const { db, vurulan } = hataliDb(SOGUK, /FROM kunye/);
    const sayan = sogukla(db);
    for (const kimlik of ["yargitay:AbC-1", "bedesten:BAM1"]) expect(await arsivdenKararGetir(sayan, { kimlik, uri: null, kunye: null }), kimlik).toEqual({ durum: "yok", notlar: [] });
    expect(vurulan.sayi).toBe(0);
  });

  test("soğuk künye okunamadıysa sıcaktaki kopya yine verilir; o da yoksa arşiv «erişilemedi» yazılır ve siteye gidilir", async () => {
    const bozuk = sogukla(hataliDb(SOGUK, /FROM kunye/).db);
    const adressiz = canliKunye("803", { tur: "bilinmeyen", daire: null });
    await yazBelge(ab, adressiz, CANLI_METIN);
    expect((await kararGetir(baglam(new SahteBekci(), { arsiv: bozuk }), { kimlik: adressiz.kimlik })).zarf.kaynak).toBe("arsiv");
    const { zarf } = await kararGetir(baglam(await canliBekci(canliKunye("804")), { arsiv: bozuk }), { kimlik: "bedesten:804" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi", toplam: null });
    await arkaPlanBitti();
  });

  /** Soğuk D1: her soru `birak` çağrılana dek yanıtsızdır (uykudaki veritabanı). */
  const uyuyanSoguk = () => {
    let birak!: () => void;
    const uyandi = new Promise<void>((coz) => (birak = coz));
    const db = new Proxy(SOGUK, {
      get: (hedef, ad) =>
        ad !== "prepare"
          ? Reflect.get(hedef, ad)
          : (m: string) => ({ bind: (...x: unknown[]) => ({ first: async () => (await uyandi, hedef.prepare(m).bind(...x).first()), all: async () => (await uyandi, hedef.prepare(m).bind(...x).all()) }) }),
    });
    return { arsiv: sogukla(db as D1Database), birak };
  };

  describe("uykudaki soğuk D1 sıcakta hazır duran kararı bekletmez", () => {
    const ADRESSIZ = canliKunye("880", { daire: null, tr_uri: null });
    const ADRESLI = canliKunye("881");
    test.each<[string, Kunye, Record<string, unknown>]>([
      ["yalnız kimlik, kararın kendi satırı", ADRESSIZ, { kimlik: ADRESSIZ.kimlik }],
      ["kimlik ve adres", ADRESLI, { kimlik: ADRESLI.kimlik, tr_uri: ADRESLI.tr_uri }],
      ["korpus kimliği, kararın kendi satırı", { ...ADRESSIZ, kimlik: "korpus:yargitay:882" }, { kimlik: "korpus:yargitay:882" }],
    ])("%s: soğuk geç yanıtlasa da hiç yanıtlamasa da sıcak kopya kısa sürede sunulur, siteye gidilmez", async (_ad, k, g) => {
      await yazBelge(ab, k, CANLI_METIN);
      for (const gec of [true, false]) {
        const { arsiv, birak } = uyuyanSoguk();
        const bekci = new SahteBekci();
        const bas = performance.now();
        const { zarf, belge } = await kararGetir(baglam(bekci, { arsiv }), g);
        const sure = performance.now() - bas;
        expect({ gec, kaynak: zarf.kaynak, metin: belge?.metin, uyari: zarf.uyari, notlar: zarf.sorgu_yorumu.notlar, istek: bekci.cagrilar.length }).toEqual({ gec, kaynak: "arsiv", metin: CANLI_METIN, uyari: [], notlar: [], istek: 0 });
        expect(sure).toBeLessThan(3000);
        if (gec) birak(); // geç yanıt verilmiş sonucu değiştirmez
      }
      await arkaPlanBitti();
    });

    test("sıcakta yoksa geç gelen soğuk künye beklenir: karar arşivden açılır; verilen adres onun değilse söylenir", async () => {
      await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:883", ...HGK });
      for (const [g, notlar] of [
        [{ kimlik: "bedesten:883" }, []],
        [{ kimlik: "bedesten:883", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-1/2025-2" }, [ADRES_KULLANILMADI_NOTU]],
      ] as const) {
        const { arsiv, birak } = uyuyanSoguk();
        setTimeout(birak, 1500);
        const bekci = new SahteBekci();
        const { zarf, belge } = await kararGetir(baglam(bekci, { arsiv }), g);
        expect({ kaynak: zarf.kaynak, metin: belge?.metin, uyari: zarf.uyari, notlar: zarf.sorgu_yorumu.notlar, istek: bekci.cagrilar.length }).toEqual({ kaynak: "arsiv", metin: SOGUK_METIN, uyari: [], notlar, istek: 0 });
        await arkaPlanBitti();
        await temizle();
      }
    });
  });

  describe("korpus: kimliği soğukta tek kararı gösterir: soğuk D1 gecikince adresteki başka karar onun yerine sunulmaz", () => {
    const X = "korpus:yargitay:9001";
    const X_KENDI = { ...canliKunye("9001"), kimlik: X };
    const Y = canliKunye("9100", { daire: "9. Hukuk Dairesi", esas_no: "2024/1", karar_no: "2025/2", karar_tarihi: "2025-01-02" });
    const Y_METNI = "Sentetik başka karar metni.";
    const SOGUKTAN = { durum: "bulundu", kimlik: X, metin: SOGUK_METIN, uyarilar: [] };
    const SUNULMAZ = { durum: "hata", kimlik: undefined, metin: undefined, uyarilar: undefined, notlar: [ARSIV_KAYDI_OKUNAMADI_NOTU] };
    const getir = async (arsiv: typeof ab, h: Partial<ArsivGetirHedefi>, butceMs?: number) => {
      const s = await arsivdenKararGetir(arsiv, { kimlik: X, uri: null, kunye: null, ...h }, { arkaPlan: (soz) => void bekleyenler.push(soz), ...(butceMs === undefined ? {} : { butceMs }) });
      const b = s.durum === "bulundu" ? s : undefined;
      return { durum: s.durum, kimlik: b?.belge.kunye?.tip === "karar" ? b.belge.kunye.kimlik : undefined, metin: b?.belge.metin, uyarilar: b?.uyarilar, notlar: s.notlar };
    };
    beforeEach(async () => void (await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:9001", ...HGK })));
    afterEach(arkaPlanBitti);

    test.each<[string, Kunye | null, string, Record<string, unknown>, Record<string, unknown>]>([
      ["Y'nin adresi, sıcaktaki Y bedesten: kimlikli", Y, Y.tr_uri!, { ...SOGUKTAN, notlar: [ADRES_KULLANILMADI_NOTU] }, SUNULMAZ],
      ["Y'nin adresi, Y'nin kendi korpus: kimliği var", { ...Y, es_kimlikler: ["korpus:yargitay:9100"] }, Y.tr_uri!, { ...SOGUKTAN, notlar: [ADRES_KULLANILMADI_NOTU] }, SUNULMAZ],
      ["X'in kendi adresi", X_KENDI, X_KENDI.tr_uri!, { ...SOGUKTAN, metin: CANLI_METIN, notlar: [] }, { ...SOGUKTAN, metin: CANLI_METIN, notlar: [] }],
      ["arşivde olmayan adres", null, "tr://yargitay/3-hukuk-dairesi/2024-7/2025-8", { ...SOGUKTAN, notlar: [ADRES_KULLANILMADI_NOTU] }, SUNULMAZ],
    ])("%s", async (ad, sicaktaki, uri, gecikince, yanitsizken) => {
      if (sicaktaki !== null) await yazBelge(ab, sicaktaki, sicaktaki === X_KENDI ? CANLI_METIN : Y_METNI);
      const yanitsiz = uyuyanSoguk();
      const bas = performance.now();
      expect(await getir(yanitsiz.arsiv, { uri }, 2000), `${ad}, soğuk yanıtsız`).toEqual(yanitsizken);
      if (sicaktaki === X_KENDI) expect(performance.now() - bas).toBeLessThan(1800); // künye beklenmedi
      const gec = uyuyanSoguk();
      setTimeout(gec.birak, 2500);
      expect(await getir(gec.arsiv, { uri }), `${ad}, soğuk 2,5 sn`).toEqual(gecikince);
      yanitsiz.birak();
    });

    test("soğuk D1 hata verirse de adresteki başka karar sunulmaz", async () => {
      await yazBelge(ab, Y, Y_METNI);
      expect(await getir(sogukla(hataliDb(SOGUK, /FROM kunye/).db), { uri: Y.tr_uri! })).toEqual(SUNULMAZ);
    });

    test("korpus: + tr_uri arşiv hatasıyla dönünce ne yapılacağı yazar; bozuk künyede yeniden denemek önerilmez", async () => {
      await yazBelge(ab, Y, Y_METNI);
      const okunamadi = await getir(sogukla(hataliDb(SOGUK, /FROM kunye/).db), { uri: Y.tr_uri! });
      expect(okunamadi.notlar).toEqual([ARSIV_KAYDI_OKUNAMADI_NOTU]);
      const gecikti = uyuyanSoguk();
      expect((await getir(gecikti.arsiv, { uri: Y.tr_uri! }, 1500)).notlar).toEqual([ARSIV_KAYDI_OKUNAMADI_NOTU]);
      gecikti.birak();
      await sogukKur(2, SOGUK_METIN, { corpus_id: "yargitay:9002", ...HGK, source: "bozuk" });
      const s = await arsivdenKararGetir(ab, { kimlik: "korpus:yargitay:9002", uri: Y.tr_uri!, kunye: null });
      expect(s).toMatchObject({ durum: "hata", notlar: [ARSIV_KAYDI_BOZUK_NOTU] });
      // Adres verilmediyse ya da kimlik korpus: değilse not düşmez.
      expect((await getir(sogukla(hataliDb(SOGUK, /FROM kunye/).db), {})).notlar).toEqual([]);
    });

    test("arşiv kaydı bozuksa (paket) yeniden deneme önerilmez; adres başka kararınsa tek ve tutarlı not kalır", async () => {
      await sogukKur(3, SOGUK_METIN, { corpus_id: "yargitay:9003", ...HGK, raw_sha256: "f".repeat(64) });
      const bozuk = "korpus:yargitay:9003";
      const kendi = canliKunye("9003").tr_uri!;
      expect(await getir(ab, { kimlik: bozuk, uri: kendi })).toMatchObject({ durum: "hata", notlar: [ARSIV_KAYDI_BOZUK_NOTU] });
      expect(await getir(ab, { kimlik: bozuk, uri: Y.tr_uri! })).toMatchObject({ durum: "hata", notlar: [ARSIV_KAYDI_BOZUK_BASKA_ADRES_NOTU] });
      // Künye okunur (adresin başka kararın olduğu anlaşılır), metin okunurken D1/R2 düşer.
      const dusen = { ...ab, env: Object.create(ab.env, { ARSIV_PAKET: { value: { get: async () => Promise.reject(new Error("r2")) }, enumerable: true } }) as Env };
      const s = await getir(dusen, { uri: Y.tr_uri! });
      expect(s).toMatchObject({ durum: "hata", notlar: [ARSIV_KAYDI_OKUNAMADI_BASKA_ADRES_NOTU] });
    });

    test("soğukta kaydı hiç olmayan kimlik, yanıt geç gelse de adresinden sunulur", async () => {
      await yazBelge(ab, Y, Y_METNI);
      const { arsiv, birak } = uyuyanSoguk();
      setTimeout(birak, 1500);
      expect(await getir(arsiv, { kimlik: "korpus:yargitay:9999", uri: Y.tr_uri! })).toEqual({ durum: "bulundu", kimlik: Y.kimlik, metin: Y_METNI, uyarilar: [], notlar: [KIMLIK_DENETLENEMEDI_NOTU] });
    });

    test("bedesten: geç gelen künyeyle açılan karara adresteki başka kararın «kısmi» notu düşmez; kendi kısmi kaydınınki düşer", async () => {
      await yazBelge(ab, Y, Y_METNI, { tamlik: "kismi" });
      for (const [uri, notlar] of [[Y.tr_uri!, [ADRES_KULLANILMADI_NOTU]], [X_KENDI.tr_uri!, [KISMI_SOGUK_NOTU]]] as const) {
        const { arsiv, birak } = uyuyanSoguk();
        setTimeout(birak, 1500);
        expect(await getir(arsiv, { kimlik: "bedesten:9001", uri })).toEqual({ ...SOGUKTAN, notlar });
        await arkaPlanBitti();
        await temizle();
        await yazBelge(ab, canliKunye("9002"), CANLI_METIN, { tamlik: "kismi" }); // X'in adresindeki kısmi kayıt
      }
    });
  });

  test("iki mahkemede aynı numara varken verilen adresteki kopya sunulduysa «sunulmadı» denmez", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:884", ...HGK });
    await sogukKur(1, SOGUK_METIN, { ...danistay, corpus_id: "danistay:884" });
    const k = canliKunye("884");
    await yazBelge(ab, k, CANLI_METIN);
    const { zarf, belge } = await kararGetir(baglam(new SahteBekci()), { kimlik: k.kimlik, tr_uri: k.tr_uri! });
    expect({ kaynak: zarf.kaynak, metin: belge?.metin, notlar: zarf.sorgu_yorumu.notlar }).toEqual({ kaynak: "arsiv", metin: CANLI_METIN, notlar: [] });
  });

  test("dairesi boş künyenin numarası bütün dairelerde aranmaz: bulunan başka dairenin kararı olabilir", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:800", ...HGK });
    expect(await arsivdenKararGetir(ab, { kimlik: "bedesten:806", uri: null, kunye: canliKunye("806", { daire: "" }) })).toEqual({ durum: "yok", notlar: [] });
  });

  test("canlının «2017/(7)22-2122» yazdığı genel kurul kararı ile arşivdeki «2017/2122» listede tek karardır; adresiyle de açılır", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:890", ...HGK, esas_no: "2017/2122" });
    const k = canliKunye("891", { esas_no: "2017/(7)22-2122" });
    const bekci = (await canliBekci(k)).yanit("bedesten", "ara", arama([k]));
    for (const daire of ["Hukuk Genel Kurulu", undefined]) {
      const z = await federasyonAra(baglam(bekci), { esas_no: "2017/2122", ...(daire === undefined ? {} : { daire }) });
      expect({ toplam: z.toplam, kimlikler: idler(z) }, daire).toEqual({ toplam: 1, kimlikler: ["bedesten:891"] });
    }
    await arkaPlanBitti();
    await SOGUK.prepare("DELETE FROM kunye").run();
    const { zarf, belge } = await kararGetir(baglam(bekci), { tr_uri: "tr://yargitay/hukuk-genel-kurulu/2017-2122/2020-13" });
    expect({ uyari: zarf.uyari, metin: belge?.metin }).toEqual({ uyari: [], metin: CANLI_METIN });
    await arkaPlanBitti();
  });

  test("esası dairesiyle yazılı genel kurul kararının adresi düz yazımdır ve aynı kararı açar", async () => {
    const k = canliKunye("892", { esas_no: "2017/(7)22-2122" });
    expect(k.tr_uri).toBe("tr://yargitay/hukuk-genel-kurulu/2017-2122/2020-13");
    await yazBelge(ab, k, CANLI_METIN);
    await yazBelge(ab, canliKunye("893", { daire: "Ceza Genel Kurulu", esas_no: "2017/2122" }), "Sentetik başka kurul kararı.");
    const bekci = new SahteBekci();
    const { zarf, belge } = await kararGetir(baglam(bekci), { tr_uri: k.tr_uri! });
    expect({ metin: belge?.metin, kimlik: zarf.belgeler[0]?.kunye, cagri: bekci.cagrilar.length }).toMatchObject({ metin: CANLI_METIN, kimlik: { kimlik: k.kimlik, esas_no: "2017/(7)22-2122" }, cagri: 0 });
  });

  test("karar_ara daireli yazımla verilen esası arşivdeki düz yazımlı kayıtla eşler", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:894", ...HGK, esas_no: "2017/2122" });
    for (const daire of ["Hukuk Genel Kurulu", "HGK", undefined]) {
      const z = await federasyonAra(baglam(new SahteBekci()), { esas_no: "2017/(7)22-2122", nereden: "arsiv", ...(daire === undefined ? {} : { daire }) } as KararAraGirdisi);
      expect(idler(z), daire).toEqual(["korpus:yargitay:894"]);
    }
  });

  test("künyesinde esası dairesiyle yazılı genel kurul kararı arşivde numarasıyla bulunur", async () => {
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:800", ...HGK, esas_no: "2017/2122" });
    const kunye = canliKunye("0", { kimlik: "yargitay:AbC-2", esas_no: "2017/(7)22-2122" }); // numara olmayan kimlik: yalnız künyesinden aranır
    expect(await arsivdenKararGetir(ab, { kimlik: kunye.kimlik, uri: null, kunye })).toMatchObject({ durum: "bulundu", belge: { kunye: { kimlik: "korpus:yargitay:800" } }, notlar: [] });
  });
});

// --- numarayla arama sıcak katmana da bakar (tur 28, madde 5) ----------------------------------------------------------------

describe("numarayla arama: sıcakta olup soğuk dizinde olmayan karar da bulunur", () => {
  const NO = { esas_no: "2026/512", karar_no: "2026/880" };
  const kunyeKur = (kimlik: string, ozel: Record<string, unknown> = {}): Kunye => {
    const k = karar({ kaynak: "bedesten", tur: "YARGITAYKARARI", kimlik: `bedesten:${kimlik}`, resmi_link: `https://ornek.test/${kimlik}`, daire: "9. Hukuk Dairesi", karar_tarihi: "2026-06-03", ...NO, ...ozel });
    return { ...k, tr_uri: kunyedenUri(k) };
  };
  const DANISTAY = { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "6. Daire", karar_no: "2026/7", karar_tarihi: "2026-09-01" };
  const yaz = (k: Kunye, metin = "Sentetik karar metni."): Promise<unknown> => yazBelge(ab, k, metin);
  const ara = (g: Record<string, unknown>, ek: Partial<FederasyonBaglami> = {}) => federasyonAra(baglam(new SahteBekci(), ek), g as KararAraGirdisi);

  test("esas numarası: bütün dairelerde, en yeni karar önde; komşu numaralar gelmez", async () => {
    await yaz(kunyeKur("Y"));
    await yaz(kunyeKur("D", DANISTAY));
    await yaz(kunyeKur("K1", { esas_no: "2026/5120" }));
    await yaz(kunyeKur("K2", { esas_no: "2026/51" }));
    for (const nereden of ["otomatik", "arsiv"]) {
      const z = await ara({ esas_no: "2026/0512", nereden });
      expect(idler(z), nereden).toEqual(["bedesten:D", "bedesten:Y"]);
      expect(z.sonuclar[0]).toMatchObject({ kaynak_kolu: "arsiv_sicak", tamlik: "tam" });
      expect(z.sonuclar[0]).not.toHaveProperty("arsiv_skoru", expect.any(Number));
      expect(z.sorgu_yorumu.notlar).toContain(DAIRESIZ_NOTU);
      expect(z.uyari.filter((u) => u.startsWith("arsiv_kolu"))).toEqual([]);
    }
  });

  test("öbür süzgeçler uygulanır: daire, karar numarası, tarih, alan, düzey", async () => {
    await yaz(kunyeKur("Y"));
    await yaz(kunyeKur("D", DANISTAY));
    await yaz(kunyeKur("I", { tur: "ISTINAFHUKUK", mahkeme: "Ankara Bölge Adliye Mahkemesi 5. Hukuk Dairesi", daire: null }));
    for (const [g, beklenen] of [
      [{ daire: "9. Hukuk Dairesi" }, ["bedesten:Y"]],
      [{ daire: "Danıştay 6. Daire Başkanlığı" }, ["bedesten:D"]],
      [{ karar_no: "2026/7" }, ["bedesten:D"]],
      [{ karar_no: "2026/8" }, []],
      [{ tarih_bas: "2026-06-01", tarih_bit: "2026-06-30" }, ["bedesten:Y"]],
      [{ alan: ["idare"] }, ["bedesten:D"]],
      [{ mahkeme_duzeyi: ["istinaf"] }, ["bedesten:I"]],
    ] as const) expect(idler(await ara({ esas_no: NO.esas_no, ...g })), JSON.stringify(g)).toEqual(beklenen);
  });

  test("AYM kararı esas ya da başvuru numarasıyla bulunur", async () => {
    const aym = { kaynak: "aym", mahkeme: "Anayasa Mahkemesi", daire: null };
    await yaz(kunyeKur("x", { ...aym, kimlik: "aym:NormDenetimi:n1", tur: "AYM_NORM" }));
    await yaz(kunyeKur("x", { ...aym, kimlik: "aym:BireyselBasvuru:b1", tur: "AYM_BIREYSEL", karar_no: null, karar_tarihi: "2026-01-01" }));
    expect(idler(await ara({ esas_no: NO.esas_no, mahkeme_duzeyi: ["anayasa"] }))).toEqual(["aym:NormDenetimi:n1", "aym:BireyselBasvuru:b1"]);
  });

  test("aynı karar soğukta da varsa bir kez, sıcaktaki kopyasıyla gelir", async () => {
    await yaz(kunyeKur("Y"));
    await sogukKur(0, SOGUK_METIN, { corpus_id: "yargitay:900", daire: "9. Hukuk Dairesi", ...NO, karar_tarihi: "2026-06-03" });
    await sogukKur(1, SOGUK_METIN, { corpus_id: "yargitay:901", daire: "3. Hukuk Dairesi", ...NO, karar_tarihi: "2026-07-01" });
    expect(idler(await ara({ esas_no: NO.esas_no }))).toEqual(["korpus:yargitay:901", "bedesten:Y"]);
  });

  test("metinle birlikte: sözü taşımayan karar notuyla gelir, taşıyan bir kez ve skoruyla gelir", async () => {
    await yaz(kunyeKur("Y"), "Kira alacağı davasında sentetik karar.");
    await yaz(kunyeKur("D", DANISTAY), "İmar planının iptali istemiyle sentetik karar.");
    for (const numara of [{ esas_no: NO.esas_no }, { karar_no: "2026/7" }]) {
      const z = await ara({ metin: "kira alacağı", ...numara });
      expect(idler(z), JSON.stringify(numara)).toEqual("esas_no" in numara ? ["bedesten:Y", "bedesten:D"] : ["bedesten:D"]);
      expect(z.uyari).toContain("filtre_yok_sayildi");
      expect(z.sorgu_yorumu.notlar).toContain(METIN_ARANMADI_NOTU);
    }
    const tek = await ara({ metin: "kira alacağı", daire: "9. Hukuk Dairesi", esas_no: NO.esas_no });
    expect(tek.sonuclar).toMatchObject([{ kimlik: "bedesten:Y", arsiv_skoru: expect.any(Number) }]);
    expect(tek.uyari).not.toContain("filtre_yok_sayildi");
    expect(tek.sorgu_yorumu.notlar).not.toContain(SUZGEC_SINIRI_NOTU); // numara araması kesilmedi: elenen öbür daire eksik aday değildir
  });

  test("sıcak numara araması düşerse «yok» denmez; okuma hakkı doluysa atlandığı yazılır", async () => {
    const bozuk = sahteBaglam({ env: baglamEnv(hataliDb(DB, /WITH RECURSIVE/).db) });
    const z = await ara({ esas_no: NO.esas_no }, { arsiv: bozuk });
    expect(z.uyari).toContain("arsiv_kolu_hata/atif");
    expect(z.kaynaklar_durumu).toContainEqual({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi", toplam: null });
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", ab.saat()), D1_OKUMA_TAVANI_AYLIK).run();
    expect((await ara({ esas_no: NO.esas_no })).uyari).toContain("arsiv_kolu_atlandi/okuma_kotasi");
  });

  test("tam tarama yok: okunan satır dairedeki karar sayısıyla artmaz", async () => {
    await DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 600)
       INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, indeks_durumu, kokleyici)
       SELECT 'tr://' || CASE i % 3 WHEN 0 THEN 'yargitay/3-hukuk-dairesi' WHEN 1 THEN 'yargitay/9-hukuk-dairesi' ELSE 'danistay/6-daire' END || '/2025-' || i || '/2026-' || i, 'karar', 'bedesten', 'canli', '{}', 'tam', '2026-12-01T00:00:00.000Z', 'yalniz_fts', 'x' FROM n`,
    ).run();
    const esasla = await sicakNumarayla(ab, { esas_no: "2025/300", karar_no: undefined }, ["yargitay", "danistay"]);
    expect(esasla.kimlikler).toEqual(["tr://yargitay/3-hukuk-dairesi/2025-300/2026-300"]);
    expect(esasla.maliyet.rows_read).toBeLessThan(30);
    expect((await sicakNumarayla(ab, { esas_no: undefined, karar_no: "2026/301" }, undefined)).kimlikler).toEqual(["tr://yargitay/9-hukuk-dairesi/2025-301/2026-301"]);
  });
});

// --- S10: metin varken soğuk künye kolu --------------------------------------------------------------------------------------

describe("S10: metin varken soğuk künye kolu yalnız numarayla çalışır", () => {
  const DAIRE = "9. Hukuk Dairesi";
  const ARALIK = { tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" };
  const IFADE = '"ihbar tazminatı"'; // soğuk kararların metninde geçmez
  const SICAK_METIN = "Davacı ihbar tazminatı istemiştir: sentetik karar metni.";

  /** Soğuk D1'de yapılan karar aramalarını sayan bağlam: sonucun boş olması sorgunun yapılmadığını göstermez. Boş aramanın notu için arşivin son gününü okuyan sorgu sayılmaz. */
  function sogukSayan() {
    const cagrilar: string[] = [];
    const db = new Proxy(SOGUK, {
      get(hedef, ad) {
        const v = Reflect.get(hedef, ad) as unknown;
        if (typeof v !== "function") return v;
        return (...a: unknown[]) => {
          if (!String(a[0]).startsWith("SELECT karar_tarihi FROM kunye ")) cagrilar.push(String(ad));
          return (v as (...x: unknown[]) => unknown).apply(hedef, a);
        };
      },
    });
    return { arsiv: sahteBaglam({ env: Object.create(env, { ARSIV_SOGUK: { value: db, enumerable: true } }) as Env }), cagrilar };
  }
  async function ara(g: KararAraGirdisi, canli: Sonuc[] = []) {
    const { arsiv, cagrilar } = sogukSayan();
    const zarf = await federasyonAra(baglam(new SahteBekci().yanit("yargitay", "ara", arama(canli)), { arsiv }), g);
    await arkaPlanBitti();
    const metinNotlari = zarf.sorgu_yorumu.notlar.filter((n) => n.includes("metin aranmadı"));
    return { zarf, ozet: { durum: zarf.durum, idler: idler(zarf), uyari: zarf.uyari, metinNotlari, ipucu: zarf.agent_action_hint, sogukCagri: cagrilar.length } };
  }
  /** Aynı dairede ve aynı tarih aralığında üç soğuk karar: `2023/161`–`163`, `2024/261`–`263`. */
  const sogukDaire = async (): Promise<void> => {
    for (const i of [61, 62, 63]) await sogukKur(i, SOGUK_METIN, { daire: DAIRE });
  };
  const sicakYaz = async (ozel: Record<string, unknown> = {}): Promise<void> => {
    await yazBelge(ab, karar({ kimlik: "yargitay:S10", daire: DAIRE, esas_no: "2023/900", karar_no: "2024/901", karar_tarihi: "2024-05-05", resmi_link: "https://ornek.test/s10", ...ozel }), SICAK_METIN);
  };

  test.each<[string, Partial<KararAraGirdisi>]>([
    ["daire", { daire: DAIRE }],
    ["tarih aralığı", ARALIK],
    ["daire + tarih aralığı", { daire: DAIRE, ...ARALIK }],
  ])("metin + %s: soğuk D1'e hiç gidilmez; metinle bulunan sıcak karar gelir, uyarı düşmez", async (_ad, suzgec) => {
    await sogukDaire();
    await sicakYaz();
    expect((await ara({ metin: IFADE, ...suzgec })).ozet).toEqual({ durum: "sonuc_var", idler: ["yargitay:S10"], uyari: [], metinNotlari: [], ipucu: "auto_proceed", sogukCagri: 0 });
  });

  test("canlıda ve sıcakta eşleşme yokken metin + daire sonuc_yok döner: dairenin rastgele kararları sonuç olmaz", async () => {
    await sogukDaire();
    expect((await ara({ metin: IFADE, daire: DAIRE })).ozet).toEqual({ durum: "sonuc_yok", idler: [], uyari: [], metinNotlari: [], ipucu: "proceed_with_caveat", sogukCagri: 0 });
  });

  test.each<[string, Partial<KararAraGirdisi>]>([
    ["daire + esas_no", { daire: DAIRE, esas_no: "2023/161" }],
    ["daire + karar_no", { daire: DAIRE, karar_no: "2024/261" }],
    ["tarih aralığı + karar_no", { ...ARALIK, karar_no: "2024/261" }],
  ])("metin + %s: numarayla bulunan soğuk karar gelir; metnin onda aranmadığı uyarı ve tek notla söylenir, ipucu proceed_with_caveat olur", async (_ad, suzgec) => {
    await sogukDaire();
    expect((await ara({ metin: IFADE, ...suzgec })).ozet).toEqual({
      durum: "sonuc_var",
      idler: ["korpus:yargitay:7061"],
      uyari: ["filtre_yok_sayildi"],
      metinNotlari: [METIN_ARANMADI_NOTU],
      ipucu: "proceed_with_caveat",
      sogukCagri: 1,
    });
  });

  test("metin yoksa davranış değişmez: daire + esas_no uyarısız, daire tek başına (kol düzeyinde) dairenin künyelerini verir", async () => {
    await sogukDaire();
    expect((await ara({ daire: DAIRE, esas_no: "2023/161" })).ozet).toEqual({ durum: "sonuc_var", idler: ["korpus:yargitay:7061"], uyari: [], metinNotlari: [], ipucu: "auto_proceed", sogukCagri: 1 });
    const kol = await arsivKararAra(ab, { daire: DAIRE });
    expect({ ...kol, ogeler: kol.ogeler.length }).toEqual({ ogeler: 3, uyarilar: [], notlar: [], basarisiz: null });
  });

  test("metin + dairesiz numara daireli gibidir: soğuk dizin bir kez aranır, metnin aranmadığı söylenir", async () => {
    await sogukDaire();
    await sicakYaz({ esas_no: "2023/161", karar_no: "2024/999" });
    expect((await ara({ metin: IFADE, esas_no: "2023/161" })).ozet).toEqual({
      durum: "sonuc_var",
      idler: ["yargitay:S10", "korpus:yargitay:7061"],
      uyari: ["filtre_yok_sayildi"],
      metinNotlari: [METIN_ARANMADI_NOTU],
      ipucu: "proceed_with_caveat",
      sogukCagri: 1,
    });
  });

  test("uyarı yanıttaki kararlara bakar: metinle bulunan yanında numarayla bulunan varsa düşer, boyut onu keserse düşmez", async () => {
    await sogukDaire();
    await sicakYaz({ esas_no: "2023/161", karar_no: "2024/999" }); // aynı esas, başka karar numarası
    const g = { metin: IFADE, daire: DAIRE, esas_no: "2023/161" };
    const ikisi = await ara(g);
    expect(ikisi.ozet).toMatchObject({ idler: ["yargitay:S10", "korpus:yargitay:7061"], uyari: ["filtre_yok_sayildi"], metinNotlari: [METIN_ARANMADI_NOTU] });
    // Not, metni aranmayanı `arsiv_skoru` yokluğuyla ayırt ettirir.
    expect(ikisi.zarf.sonuclar.map((s) => "arsiv_skoru" in s)).toEqual([true, false]);
    expect((await ara({ ...g, boyut: 1 })).ozet).toMatchObject({ idler: ["yargitay:S10"], uyari: ["arsiv_kolu_kesildi/boyut"], metinNotlari: [], sogukCagri: 1 });
  });

  test("süzgeçle elenen soğuk karar için uyarı düşmez", async () => {
    await sogukDaire();
    const { ozet } = await ara({ metin: IFADE, daire: DAIRE, esas_no: "2023/161", mahkeme_duzeyi: ["istinaf"] });
    expect(ozet).toMatchObject({ idler: [], metinNotlari: [], sogukCagri: 1 });
    expect(ozet.uyari).not.toContain("filtre_yok_sayildi");
  });

  test("aynı karar canlıda da varsa canlı kopya kalır ve uyarı düşmez: metin canlıda arandı", async () => {
    const k = await sogukKur(65, SOGUK_METIN, { daire: DAIRE, esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03" });
    const { zarf, ozet } = await ara({ metin: IFADE, daire: DAIRE, esas_no: "2024/512" }, [canliKarar("S10CANLI")]);
    expect(ozet).toEqual({ durum: "sonuc_var", idler: ["yargitay:S10CANLI"], uyari: [], metinNotlari: [], ipucu: "auto_proceed", sogukCagri: 1 });
    expect(zarf.sonuclar[0]).toMatchObject({ kaynak_kolu: "canli", es_kimlikler: [`korpus:${k.corpus_id}`] }); // soğuk kopya bulundu ve birleşti
  });

  test("aynı karar sıcakta metinle bulunduysa uyarı düşmez: soğuktan alınmış kayıt arsiv_soguk görünse de metni arandı", async () => {
    const k = await sogukKur(66, SICAK_METIN, { daire: DAIRE });
    await yazBelge(ab, korpusKunyesi(k), SICAK_METIN, { kaynak_kolu: "arsiv_soguk" });
    const { zarf, ozet } = await ara({ metin: IFADE, daire: DAIRE, esas_no: k.esas_no });
    expect(ozet).toEqual({ durum: "sonuc_var", idler: [`korpus:${k.corpus_id}`], uyari: [], metinNotlari: [], ipucu: "auto_proceed", sogukCagri: 1 });
    expect(zarf.sonuclar[0]).toMatchObject({ kaynak_kolu: "arsiv_soguk", arsiv_skoru: expect.any(Number) });
  });
});

// --- S11: mahkeme düzeyi adaylar seçilmeden önce süzülür ---------------------------------------------------------------------

describe("S11: arşivde mahkeme düzeyi adaylar seçilmeden önce süzülür", () => {
  const IFADE = "kira tahliye";
  const HEPSI = { alan: ["hukuk", "ceza", "idare"] as Array<"hukuk" | "ceza" | "idare">, boyut: 20 };
  const ara = (g: KararAraGirdisi) => federasyonAra(baglam(new SahteBekci()), g);
  const suzgecNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("arşiv kolu süzgeçleri"));

  /** 60 AYM kararı: ilk 50 adayı tek başlarına doldurur, çünkü kısa metinleri aranan ifadeyle öbür kararlardan iyi eşleşir. */
  async function aymKalabaligi(): Promise<void> {
    for (let i = 0; i < 60; i++) {
      const k = karar({ kimlik: `aym:K${i}`, kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Birinci Bölüm", esas_no: `2019/${1000 + i}`, karar_no: null, resmi_link: `https://ornek.test/aym/${i}` });
      await yazBelge(ab, k, "Kira tahliye.", { vektorle: false });
    }
  }
  const yaz = (kimlik: string, ozel: Record<string, unknown>) =>
    yazBelge(ab, karar({ kimlik, kaynak: kimlik.split(":")[0], resmi_link: "https://ornek.test/s11", ...ozel }), `Davacı kira sözleşmesine dayanarak tahliye istemiştir. ${"Dosya kapsamındaki sentetik açıklama. ".repeat(8)}`, { vektorle: false });
  /** Her düzeyden adresli bir karar ve adresi üretilemeyen iki karar: dairesi yazılmamış Yargıtay kararı ile emsal. */
  async function kararlar(): Promise<void> {
    await yaz("yargitay:YRG", { esas_no: "2020/1", karar_no: "2021/1" });
    await yaz("bedesten:DAN", { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "5. Daire", esas_no: "2020/2", karar_no: "2021/2" });
    await yaz("bedesten:IST", { tur: "ISTINAFHUKUK", mahkeme: "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", daire: null, esas_no: "2020/3", karar_no: "2021/3" });
    await yaz("bedesten:YRL", { tur: "YERELHUKUK", mahkeme: "İstanbul 1. Sulh Hukuk Mahkemesi", daire: null, esas_no: "2020/4", karar_no: "2021/4" });
    await yaz("bedesten:DAIRESIZ", { tur: "YARGITAYKARARI", daire: null, esas_no: "2020/5", karar_no: "2021/5" });
    await yaz("korpus:emsal:9001", { tur: "EMSAL", mahkeme: "Ankara 3. Asliye Hukuk Mahkemesi", daire: null, esas_no: "2020/6", karar_no: "2021/6" });
  }

  test("varsayılan arama (yalnız yüksek yargı): 60 AYM kararı tek Yargıtay kararını gizlemez; dört düzey birlikte istenince süzgeç yoktur, en iyi eşleşenler gelir", async () => {
    await aymKalabaligi();
    await yaz("yargitay:YRG", { esas_no: "2020/1", karar_no: "2021/1" });
    const varsayilan = await ara({ metin: IFADE });
    expect(idler(varsayilan)).toEqual(["yargitay:YRG"]);
    expect(suzgecNotlari(varsayilan)).toEqual([]); // AYM kararları aday olmadı: elenen yok, not da yok
    const prepare = vi.spyOn(DB, "prepare");
    const dort = idler(await ara({ metin: IFADE, ...HEPSI, mahkeme_duzeyi: ["ilk_derece", "istinaf", "yuksek_yargi", "anayasa"] }));
    expect(prepare.mock.calls.map(([sql]) => sql).filter((sql) => sql.includes("parca_fts MATCH"))).toEqual([FTS_SQL_KARAR]);
    prepare.mockRestore();
    expect(dort).toHaveLength(20);
    expect(dort.every((id) => id.startsWith("aym:"))).toBe(true); // önkoşul: süzülmeyen aramada adayları gerçekten AYM dolduruyor
  });

  test.each<[string, NonNullable<KararAraGirdisi["mahkeme_duzeyi"]>, string[]]>([
    ["yüksek yargı", ["yuksek_yargi"], ["bedesten:DAIRESIZ", "bedesten:DAN", "yargitay:YRG"]],
    ["istinaf", ["istinaf"], ["bedesten:IST", "korpus:emsal:9001"]],
    ["ilk derece", ["ilk_derece"], ["bedesten:YRL", "korpus:emsal:9001"]],
    ["istinaf + yüksek yargı", ["istinaf", "yuksek_yargi"], ["bedesten:DAIRESIZ", "bedesten:DAN", "bedesten:IST", "korpus:emsal:9001", "yargitay:YRG"]],
  ])("%s: 60 AYM kararı varken istenen düzeyin bütün kararları gelir; adresi üretilemeyen karar da kaybolmaz", async (_ad, mahkeme_duzeyi, beklenen) => {
    await aymKalabaligi();
    await kararlar();
    expect(idler(await ara({ metin: IFADE, ...HEPSI, mahkeme_duzeyi })).sort()).toEqual(beklenen);
  });

  test("anayasa: yalnız AYM kararları gelir", async () => {
    await kararlar();
    await aymKalabaligi();
    const gelen = idler(await ara({ metin: IFADE, ...HEPSI, mahkeme_duzeyi: ["anayasa"] }));
    expect(gelen).toHaveLength(20);
    expect(gelen.every((id) => id.startsWith("aym:"))).toBe(true);
  });

  test("öneki mahkemesini söylemeyen karar künyesinden süzülür: elenirse sınırlılık notu düşer; emsal kararı aday olmaz, not düşürmez", async () => {
    await kararlar();
    expect(suzgecNotlari(await ara({ metin: IFADE, ...HEPSI }))).toEqual([]);
    await yaz("bedesten:NUMARASIZ", { tur: "ISTINAFHUKUK", mahkeme: "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", daire: null, esas_no: "2020/7", karar_no: null });
    const z = await ara({ metin: IFADE, ...HEPSI });
    expect(idler(z).sort()).toEqual(["bedesten:DAIRESIZ", "bedesten:DAN", "yargitay:YRG"]);
    expect(suzgecNotlari(z)).toEqual([SUZGEC_SINIRI_NOTU]);
    expect(SUZGEC_SINIRI_NOTU).toContain("kimi kararda mahkeme düzeyi");
  });

  test("uzun emsal kararları varsayılan aramada aday yerlerini doldurmaz; istinaf ve ilk derece istenince gelir", async () => {
    const uzun = Array.from({ length: 30 }, (_, i) => `${i + 1}. Kira tahliye. ${"Dosya kapsamındaki sentetik açıklama metni. ".repeat(60)}`).join("\n\n");
    for (const no of [1, 2]) await yazBelge(ab, karar({ kimlik: `korpus:emsal:${no}`, kaynak: "korpus", tur: "EMSAL", mahkeme: `Ankara ${no}. Asliye Hukuk Mahkemesi`, daire: null, esas_no: `2018/${no}`, karar_no: `2019/${no}`, resmi_link: "https://ornek.test/emsal" }), uzun, { vektorle: false });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM parca").first("n")).toBeGreaterThan(50); // önkoşul: aday yerlerini tek başlarına doldururlar
    await yaz("yargitay:YRG", { esas_no: "2020/1", karar_no: "2021/1" });
    expect(idler(await ara({ metin: IFADE }))).toEqual(["yargitay:YRG"]);
    for (const duzey of ["istinaf", "ilk_derece"] as const) expect(idler(await ara({ metin: IFADE, mahkeme_duzeyi: [duzey] })).sort(), duzey).toEqual(["korpus:emsal:1", "korpus:emsal:2"]);
  });

  test("anlam kolu, adresi üretilemeyen karar: düzeyi istenince gelir", async () => {
    ab.depo.kayitlar.clear();
    // İki kararda da «tahliye» geçmez: yalnız anlam kolu bulabilir.
    await yazBelge(ab, karar({ kimlik: "korpus:emsal:1", kaynak: "korpus", tur: "EMSAL", mahkeme: "Ankara 3. Asliye Hukuk Mahkemesi", daire: null, esas_no: "2018/1", karar_no: "2019/1" }), "Kiralananın boşaltılması istenmiştir.");
    await yazBelge(ab, karar({ kimlik: "bedesten:DAIRESIZ", kaynak: "bedesten", tur: "YARGITAYKARARI", daire: null, esas_no: "2020/5", karar_no: "2021/5" }), "Kiracının evi boşaltması istenmiştir.");
    for (const kimlik of ["korpus:emsal:1", "bedesten:DAIRESIZ"]) expect(await vektorle(ab, kimlik)).toBe("tamam");
    expect(idler(await ara({ metin: "tahliye" }))).toEqual(["bedesten:DAIRESIZ"]);
    for (const duzey of ["istinaf", "ilk_derece"] as const) expect(idler(await ara({ metin: "tahliye", mahkeme_duzeyi: [duzey] })), duzey).toEqual(["korpus:emsal:1"]);
  });

  test("soğuk kol, dairesiz numara araması: aynı esas numaralı 25 emsal kararı Yargıtay kararını gizlemez; her düzey kendi kaynaklarını tarar", async () => {
    const ORTAK = { esas_no: "2023/567", karar_tarihi: "2024-03-15" };
    for (let i = 0; i < 25; i++) await sogukKur(i, SOGUK_METIN, { ...ORTAK, corpus_id: `emsal:${i}`, source: "emsal", daire: `Ankara ${i + 1}. Asliye Hukuk Mahkemesi`, karar_no: `2024/${i + 1}` });
    await sogukKur(30, SOGUK_METIN, { ...ORTAK, corpus_id: "yargitay:30", karar_no: "2024/30" });
    await sogukKur(31, SOGUK_METIN, { ...ORTAK, corpus_id: "aym_bb:31", source: "aym_bb", daire: "Birinci Bölüm", karar_no: null });
    const G = { esas_no: "2023/567", tarih_bas: "2024-01-01", tarih_bit: "2024-12-31", ...HEPSI };
    const varsayilan = await ara(G);
    expect(idler(varsayilan)).toEqual(["korpus:yargitay:30"]);
    expect(varsayilan.uyari).toEqual([]); // `arsiv_kolu_kesildi/soguk` düşmez: başka düzeyin satırları sınırı doldurmadı
    expect(idler(await ara({ ...G, metin: "sentetik" })), "metin ve dairesiz numara").toEqual(["korpus:yargitay:30"]);
    expect(idler(await ara({ ...G, mahkeme_duzeyi: ["anayasa"] }))).toEqual(["korpus:aym_bb:31"]);
    for (const mahkeme_duzeyi of [["istinaf" as const], ["ilk_derece" as const]]) {
      const emsal = idler(await ara({ ...G, mahkeme_duzeyi }));
      expect(emsal, mahkeme_duzeyi[0]).toHaveLength(20);
      expect(emsal.every((id) => id.startsWith("korpus:emsal:")), mahkeme_duzeyi[0]).toBe(true);
    }
  });

  test("dışlamalı sorgu: dışlanan terim arşivde aranmaz, düzey yine adaylardan önce süzülür", async () => {
    await aymKalabaligi();
    await yaz("yargitay:YRG", { esas_no: "2020/1", karar_no: "2021/1" });
    const z = await ara({ metin: "kira tahliye -nafaka" });
    expect(idler(z)).toEqual(["yargitay:YRG"]);
    expect(z.uyari).toContain("filtre_yok_sayildi"); // dışlama arşivde uygulanamaz: bugünkü uyarı
  });
});

// --- yalnız anlam yakınlığıyla bulunan karar (S11 düzeltme 1) ----------------------------------------------------------------

describe("yalnız anlam yakınlığıyla bulunan arşiv kararı bildirilir", () => {
  beforeEach(() => ab.depo.kayitlar.clear());
  const not = (n: number, hangileri = "") => `arşivden gelen ${n} karar yalnız anlam yakınlığıyla bulundu${hangileri}: aranan terimler geçmeyebilir, konu ilgisiz olabilir`;
  const KESILDI = "yalnız anlam yakınlığıyla bulunan daha uzak arşiv sonuçları listeye alınmadı";

  async function ara(g: KararAraGirdisi, canli: Sonuc[] = []) {
    const z = await federasyonAra(baglam(new SahteBekci().yanit("yargitay", "ara", arama(canli))), g);
    return { durum: z.durum, idler: idler(z).sort(), uyari: z.uyari, ipucu: z.agent_action_hint, notlar: z.sorgu_yorumu.notlar.filter((n) => n.includes("anlam yakınlığıyla")) };
  }
  /** Sıcakta, vektörü de yazılmış bir Yargıtay kararı; belge kimliği döner. */
  async function yaz(no: number, metin: string, ozel: Record<string, unknown> = {}): Promise<string> {
    const { kimlik } = await yazBelge(ab, karar({ kimlik: `yargitay:A${no}`, esas_no: `2020/${no}`, karar_no: `2021/${no}`, resmi_link: `https://ornek.test/a${no}`, ...ozel }), metin);
    expect(await vektorle(ab, kimlik)).toBe("tamam");
    return kimlik;
  }
  const yakinlik = (kimlikler: readonly string[]) => vi.spyOn(ab.depo, "query").mockResolvedValue(yakinlikYaniti(kimlikler));
  const TAHLIYE = "Davacı kira sözleşmesine dayanarak tahliye istemiştir: sentetik karar metni.";
  const BOSANMA = "Taraflar boşanmaya ve velayete ilişkin taleplerini yinelemiştir: sentetik karar metni.";

  test("yanıtta başka karar yoksa not düşer, eslesme_belirsiz uyarısı ve ihtiyat ipucu verilir", async () => {
    for (const no of [1, 2, 3]) await yaz(no, TAHLIYE);
    expect(await ara({ metin: "kuantum" })).toEqual({
      durum: "sonuc_var",
      idler: ["yargitay:A1", "yargitay:A2", "yargitay:A3"],
      uyari: ["eslesme_belirsiz"],
      ipucu: "proceed_with_caveat",
      notlar: [not(3)],
    });
  });

  test("canlı karar da varsa yalnız not düşer", async () => {
    for (const no of [1, 2]) await yaz(no, TAHLIYE);
    expect(await ara({ metin: "kuantum" }, [canliKarar("CANLI")])).toEqual({ durum: "sonuc_var", idler: ["yargitay:A1", "yargitay:A2", "yargitay:CANLI"], uyari: [], ipucu: "auto_proceed", notlar: [not(2)] });
  });

  test("arşivden sözcükle bulunan karar da varsa not hangi kararların öyle geldiğini söyler; hepsi sözcükle bulunduysa not düşmez", async () => {
    await yaz(1, TAHLIYE);
    expect(await ara({ metin: "tahliye" })).toMatchObject({ idler: ["yargitay:A1"], uyari: [], notlar: [] });
    for (const no of [2, 3]) await yaz(no, BOSANMA);
    const r = await ara({ metin: "tahliye" });
    expect(r).toMatchObject({ idler: ["yargitay:A1", "yargitay:A2", "yargitay:A3"], uyari: [], ipucu: "auto_proceed" });
    expect([not(2, " (yargitay:A2, yargitay:A3)"), not(2, " (yargitay:A3, yargitay:A2)")]).toContain(r.notlar.join());
  });

  test("terim kararda başka çekimle geçebilir: not terimin geçmediğini kesin söylemez", async () => {
    await yaz(1, "Kira bedelinin artırılması istenmiştir: sentetik karar metni."); // tırnaklı ifade yazıldığı gibi aranır: sözcük araması bulmaz
    expect(await ara({ metin: '"kira bedeli"' })).toMatchObject({ idler: ["yargitay:A1"], uyari: ["eslesme_belirsiz"], notlar: [not(1)] });
  });

  test("sözcük araması yapılamadıysa (okuma kotası dolu) anlamla gelen kararlar yine bildirilir", async () => {
    await yaz(1, TAHLIYE);
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    expect(await ara({ metin: "tahliye" })).toEqual({
      durum: "sonuc_var",
      idler: ["yargitay:A1"],
      uyari: ["arsiv_kolu_atlandi/okuma_kotasi", "eslesme_belirsiz"],
      ipucu: "proceed_with_caveat",
      notlar: [not(1)],
    });
  });

  test("yanıtta kalmayan karar bildirilmez: canlı kopyası kazandı ya da künye süzgeci eledi", async () => {
    await yaz(1, TAHLIYE);
    const canli = karar({ kimlik: "yargitay:CANLI", esas_no: "2020/1", karar_no: "2021/1" });
    expect(await ara({ metin: "kuantum" }, [canli])).toMatchObject({ idler: ["yargitay:CANLI"], uyari: [], ipucu: "auto_proceed", notlar: [] });
    const elenen = await ara({ metin: "kuantum", daire: "9. Hukuk Dairesi" });
    expect(elenen).toMatchObject({ durum: "sonuc_yok", idler: [], notlar: [] });
    expect(elenen.uyari).not.toContain("eslesme_belirsiz");
  });

  test("en yakın 5'i gösterilir: sözcükle de bulunan karar sayılmaz, sıra ve toplam tutar, kesilen karar 2. sayfada gelmez", async () => {
    const sozcukle: string[] = [];
    for (const no of [1, 2, 3]) sozcukle.push(await yaz(no, TAHLIYE));
    const anlamla: string[] = [];
    for (let no = 11; no <= 18; no++) anlamla.push(await yaz(no, BOSANMA));
    yakinlik([anlamla[0]!, sozcukle[1]!, ...anlamla.slice(1)]);
    const sayfayiAra = (sayfa: number) => federasyonAra(baglam(new SahteBekci()), { metin: "tahliye", sayfa });

    const z = await sayfayiAra(1);
    expect(idler(z)).toEqual(["A2", "A1", "A11", "A3", "A12", "A13", "A14", "A15"].map((k) => `yargitay:${k}`));
    expect(z.toplam).toBe(8);
    expect(z.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toMatchObject({ durum: "tamam", toplam: 8 });
    expect(z.sorgu_yorumu.notlar).toContain(arsivToplamNotu(8));
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([not(5, " (yargitay:A11, yargitay:A12, yargitay:A13, yargitay:A14, yargitay:A15)"), KESILDI]));
    expect(await sayfayiAra(2)).toMatchObject({ durum: "sonuc_yok", sonuclar: [], toplam: 0 });
  });

  test("sınırın iki yanı: 5 karar olduğu gibi gelir; 6'ncısı gösterilmez ve not bunu söyler", async () => {
    const kimlikler: string[] = [];
    for (let no = 1; no <= 6; no++) kimlikler.push(await yaz(no, BOSANMA));
    const ILK_BES = ["yargitay:A1", "yargitay:A2", "yargitay:A3", "yargitay:A4", "yargitay:A5"];
    yakinlik(kimlikler.slice(0, 5));
    expect(await ara({ metin: "tahliye" })).toMatchObject({ idler: ILK_BES, uyari: ["eslesme_belirsiz"], notlar: [not(5)] });
    yakinlik(kimlikler);
    expect(await ara({ metin: "tahliye" })).toMatchObject({ idler: ILK_BES, uyari: ["eslesme_belirsiz"], notlar: [not(5), KESILDI] });
    // Sayfa daha küçükse kararları kesen 5 sınırı değil sayfadır: kesme notu düşmez.
    expect(await ara({ metin: "tahliye", boyut: 3 })).toMatchObject({ idler: ILK_BES.slice(0, 3), notlar: [not(3)] });
  });

  test("kesme ayrı nottur: yanıtta kalan sayıyla çelişmez, en yakın 5'in hepsi canlıda da varsa yine düşer", async () => {
    const kimlikler: string[] = [];
    for (let no = 1; no <= 8; no++) kimlikler.push(await yaz(no, BOSANMA));
    yakinlik(kimlikler);
    const canli = (n: number) => Array.from({ length: n }, (_, i) => karar({ kimlik: `yargitay:C${i + 1}`, esas_no: `2020/${i + 1}`, karar_no: `2021/${i + 1}` }));
    expect(await ara({ metin: "tahliye" }, canli(2))).toMatchObject({ idler: ["yargitay:A3", "yargitay:A4", "yargitay:A5", "yargitay:C1", "yargitay:C2"], notlar: [not(3), KESILDI] });
    expect(await ara({ metin: "tahliye" }, canli(5))).toMatchObject({ idler: [1, 2, 3, 4, 5].map((i) => `yargitay:C${i}`), uyari: [], notlar: [KESILDI] });
  });

  test("sözcükle bulunan karar, yer varken yalnız anlamla gelenler yüzünden dışarıda kalmaz", async () => {
    const yazHepsini = async (bas: number, metin: string): Promise<string[]> => {
      const kimlikler: string[] = [];
      for (let no = bas; no < bas + 12; no++) kimlikler.push(await yaz(no, metin));
      return kimlikler;
    };
    await yazHepsini(11, TAHLIYE);
    yakinlik(await yazHepsini(31, BOSANMA));
    const beklenen = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 31, 32, 33, 34, 35];
    expect((await ara({ metin: "tahliye", boyut: 20 })).idler).toEqual(beklenen.map((no) => `yargitay:A${no}`));
  });

  test("künye süzgecinin elediği karar 5'e sayılmaz; gösterilmeyen karar sayfada yer tutmaz", async () => {
    const kimlikler: string[] = [];
    for (let no = 1; no <= 7; no++) kimlikler.push(await yaz(no, BOSANMA, no <= 5 ? { daire: "5. Ceza Dairesi" } : {}));
    yakinlik(kimlikler);
    expect(await ara({ metin: "tahliye", daire: "3. Hukuk Dairesi" })).toMatchObject({ idler: ["yargitay:A6", "yargitay:A7"], notlar: [not(2)] });

    // Aynı esas numaralı 6 yakın karar ve soğuktan numarayla gelen karar: 6'ncının yeri ona kalır.
    const G = { daire: "3. Hukuk Dairesi", esas_no: "2019/7" };
    const ayniEsas: string[] = [];
    for (let no = 11; no <= 16; no++) ayniEsas.push(await yaz(no, BOSANMA, G));
    yakinlik(ayniEsas);
    const { corpus_id } = await sogukKur(90, SOGUK_METIN, { ...G, karar_no: "2022/9" });
    expect((await ara({ ...G, metin: "tahliye", boyut: 6 })).idler).toEqual([`korpus:${corpus_id}`, "yargitay:A11", "yargitay:A12", "yargitay:A13", "yargitay:A14", "yargitay:A15"]);
  });
});

describe("K2 (tur 4): Danıştay'ın arşivdeki iki etiketi karar_ara ve karar_getir'de aynı dairedir", () => {
  const [KISA, UZUN, BASKA] = ["15. Daire", "Danıştay 15. Daire Başkanlığı", "Danıştay 14. Daire Başkanlığı"];
  const METIN = "Tam yargı davası sentetik karar metni";
  const KUNYE = { esas_no: "2017/609", karar_no: "2018/6467", karar_tarihi: "2018-10-16" };
  const danistay = (kimlik: string, daire: string, ozel: Record<string, unknown> = {}) =>
    karar({ kimlik, kaynak: "bedesten", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire, ...KUNYE, resmi_link: `https://o.test/${kimlik}`, tr_uri: kararUri("danistay", daire, KUNYE.esas_no, KUNYE.karar_no), ...ozel });
  const soguk = (no: number, daire: string, ozel: Partial<SogukKunye> = {}) => sogukKur(no, `${METIN} ${no}.`, { corpus_id: `danistay:${no}`, source: "danistay", daire, ...KUNYE, ...ozel });
  const kararlar = (z: Zarf): string[] => z.sonuclar.flatMap((s) => (s.tip === "karar" ? [s.kimlik] : [])).sort();

  test("karar_ara: daire süzgeci sıcakta ve soğukta iki etiketi de tutar, başka daireyi tutmaz", async () => {
    for (const [i, daire] of [KISA, UZUN, BASKA].entries()) {
      await yazBelge(ab, danistay(`bedesten:S${i}`, daire, { karar_no: `2018/${i + 1}`, tr_uri: null }), `${METIN} S${i}.`);
      await soguk(i, daire, { karar_no: `2018/${i + 11}` });
    }
    for (const daire of [KISA, "Danıştay 15. D.", UZUN]) {
      expect(kararlar(await federasyonAra(baglam(new SahteBekci()), { metin: "tam yargı davası", daire })), daire).toEqual(["bedesten:S0", "bedesten:S1"]);
      expect(kararlar(await federasyonAra(baglam(new SahteBekci()), { daire, esas_no: KUNYE.esas_no })), daire).toEqual(["bedesten:S0", "bedesten:S1", "korpus:danistay:0", "korpus:danistay:1"]);
    }
  });

  test("karar_ara: aynı karar canlıda ve arşivde (ya da arşivin iki katmanında) ayrı etiketle duruyorsa yanıtta bir kez görünür; canlı kopya kazanır", async () => {
    const canli = new SahteBekci().yanit("bedesten", "ara", arama([danistay("bedesten:CANLI", KISA)]));
    await yazBelge(ab, danistay("bedesten:SICAK", UZUN), `${METIN}.`);
    await soguk(1, UZUN);
    for (const girdi of [{ metin: "tam yargı davası" }, { daire: KISA, esas_no: KUNYE.esas_no }]) {
      const z = await federasyonAra(baglam(canli), girdi);
      expect(kararlar(z), JSON.stringify(girdi)).toEqual(["bedesten:CANLI"]);
      expect(z.sonuclar[0]).toMatchObject({ kaynak_kolu: "canli", daire: KISA });
    }
    await soguk(2, KISA);
    expect(kararlar(await federasyonAra(baglam(new SahteBekci()), { daire: KISA, esas_no: KUNYE.esas_no }))).toHaveLength(1);
  });

  test("karar_getir: karar öbür etiketle duruyorsa da soğuktan döner; iki etiketle de duruyorsa adresteki etiketin kaydı döner; öbür etiketle iki kayıt varsa belirsizdir", async () => {
    const adres = (daire: string): string => kararUri("danistay", daire, KUNYE.esas_no, KUNYE.karar_no)!;
    const getir = async (daire: string) => {
      const { zarf } = await kararGetir(baglam(new SahteBekci()), { tr_uri: adres(daire) });
      return { kimlik: (zarf.belgeler[0]?.kunye as { kimlik?: string } | undefined)?.kimlik, notlar: zarf.sorgu_yorumu.notlar.join("\n") };
    };
    await soguk(1, UZUN);
    for (const daire of [KISA, UZUN]) expect((await getir(daire)).kimlik, daire).toBe("korpus:danistay:1");
    await soguk(3, UZUN);
    expect(await getir(KISA)).toEqual({ kimlik: undefined, notlar: expect.stringContaining("birden fazla soğuk kayıt var") });
    await soguk(2, KISA);
    expect((await getir(KISA)).kimlik).toBe("korpus:danistay:2");
  });

  describe("I-1, Ö-1 (düzeltme 1): aynı esasın numarası «-» olan iki kararı, tarihleri farklıysa iki ayrı karardır", () => {
    const [ILK, IKINCI] = ["2017-09-25", "2017-11-10"];
    const numarasiz = (kimlik: string, daire: string, karar_tarihi: string) => danistay(kimlik, daire, { karar_no: "-", karar_tarihi, tr_uri: null });
    const esKimlikler = (z: Zarf): string[][] => z.sonuclar.flatMap((s) => (s.tip === "karar" ? [s.es_kimlikler] : []));

    test("karar_ara: arşivdeki ikisi de görünür; canlı kaydın eş kimliklerine öbür karar yazılmaz; aynı tarihli iki etiketli kopya tek kalır", async () => {
      await yazBelge(ab, numarasiz("bedesten:H1", KISA, ILK), `${METIN} birinci.`);
      await yazBelge(ab, numarasiz("bedesten:H2", UZUN, IKINCI), `${METIN} ikinci.`);
      expect(kararlar(await federasyonAra(baglam(new SahteBekci()), { metin: "tam yargı davası" }))).toEqual(["bedesten:H1", "bedesten:H2"]);

      await soguk(7, UZUN, { karar_no: "-", karar_tarihi: IKINCI });
      const ara = (karar_tarihi: string) => federasyonAra(baglam(new SahteBekci().yanit("bedesten", "ara", arama([numarasiz("bedesten:CANLI", KISA, karar_tarihi)]))), { daire: KISA, esas_no: KUNYE.esas_no });
      const [ayri, ayni] = [await ara(ILK), await ara(IKINCI)];
      expect([kararlar(ayri), esKimlikler(ayri)]).toEqual([["bedesten:CANLI", "korpus:danistay:7"], [[], []]]);
      expect([kararlar(ayni), esKimlikler(ayni)]).toEqual([["bedesten:CANLI"], [["korpus:danistay:7"]]]);
    });

    test("karar_getir: art arda arşivlenen iki karar birbirinin üstüne yazılmaz, her kimlik kendi metnini verir", async () => {
      for (const [kimlik, tarih, ek] of [["bedesten:H1", ILK, "birinci"], ["bedesten:H2", IKINCI, "ikinci"]] as const) expect((await yazBelge(ab, numarasiz(kimlik, KISA, tarih), `${METIN} ${ek}.`)).durum, kimlik).toBe("yeni");
      for (const [kimlik, ek] of [["bedesten:H1", "birinci"], ["bedesten:H2", "ikinci"]] as const) {
        const { zarf } = await kararGetir(baglam(new SahteBekci()), { kimlik });
        expect([(zarf.belgeler[0]?.kunye as { kimlik?: string } | undefined)?.kimlik, zarf.belgeler[0]?.metin], kimlik).toEqual([kimlik, `${METIN} ${ek}.`]);
      }
    });
  });
});

void SAAT;
