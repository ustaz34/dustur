// `kaynak_saglik` ve federasyon, gerçek kova bekçisi üzerinden (Task 17) — Workers çalışma zamanında (Miniflare), tamamen yerel.
//
// Kanarya → bekçide saklama → `kaynak_saglik` / `federasyonAra` zinciri uçtan uca sınanır. Kaynaklar sahte kaynak çağırıcısıyla yanıt verir
// (`test/yardimci/bekci-ortami.ts`). Eşzamanlı bekçi çağrılarının SIRASI belirsizdir; sonuçlar kaynak adına göre karşılaştırılır.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kaynakSaglikZarfi } from "../src/araclar/kaynak-saglik";
import { isIziYaz, ZAMANLI_ISLER, type ZamanliIs } from "../src/arsiv/is-izi";
import { ARSIV_PAYDA_NOTU, arsivSagligiOku, IS_DURUMU_ADLARI, KOTA_DOLU_ONEKI, KOTA_UYARI_ONEKI, saglikSayimlariniBosalt, SICAK_PARCA_ATLANDI_NOTU } from "../src/arsiv/saglik";
import { OLU_ILETILER_ADI } from "../src/arsiv/olu-ileti-izi";
import { ICE_AKTARMA_DURUM_ADI } from "../src/arsiv/ice-aktarma/korpus";
import { TOHUM_DURUM_ADI } from "../src/arsiv/ice-aktarma/mevzuat-tohum";
import { GECE_DENEME_ESIGI, GECE_HATALARI_ADI, GECE_IMLECI_ADI } from "../src/arsiv/kuyruk";
import { KOTA_KALEMLERI, kotaAyir, type KotaKalemi } from "../src/arsiv/kota";
import { TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_SON_GUN_ADI, TAKIP_SON_OZET_ADI } from "../src/arsiv/takip";
import { D1_OKUMA_TAVANI_AYLIK, D1_YAZMA_TAVANI_AYLIK, GOMME_PARCA_TAVANI_AYLIK, R2_BAYT_TAVANI, VEKTOR_SORGU_TAVANI_GUNLUK, VEKTOR_TAVANI } from "../src/arsiv/tipler";
import type { Env } from "../src/env";
import { DEPO_ONEKI } from "../src/doktrin/depo-tipi";
import { federasyonAra } from "../src/federasyon";
import { kanaryaCalistir } from "../src/kanarya";
import { ArsivSagligi, BILINEN_UYARI_ONEKLERI, istanbulZamani, type SaglikSonucu } from "../src/tipler";
import { NOBET_ADI } from "../src/uyum/nobet";
import { DOLDURMA_CRONU, GECE_CRONU, zamanlanmisKur } from "../src/zamanlanmis";
import { ajanIpucu } from "../src/zarf";
import { DB, KANUN_METNI, KARAR_METNI, SAAT, baglamEnv, hataliDb, kanun, karar, sahteBaglam, temizle, yazBelge } from "./arsiv/sicak-ortak";
import { ARAMA, basari, bekciAl, butunBekcileriHazirla, hata, ilerle, KAYMA_ARAMASI, ortamiBitir, ortamiKur, SabitSaat, tamamlat, type KaynakOrtami } from "./yardimci/bekci-ortami";
import { ornekArama, ornekOge } from "./yardimci/kunye-ornek";
import testManifestleri from "./manifestler/aktif.json";

let ortam: KaynakOrtami;
let sabit: SabitSaat;

beforeEach(async () => {
  saglikSayimlariniBosalt();
  ortam = await ortamiKur();
  sabit = new SabitSaat();
});
afterEach(() => ortamiBitir(ortam));

const manifestler = testManifestleri as never;
/** Tam liste; alan yazılmadan yalnız sorunlu kaynaklar ve arşiv döner. */
const HEPSI = { kaynak: "hepsi" } as const;
// Arşiv bölümü (Görev 13) ayrı bloklarda sınanır: buradaki mevcut testler kaynak sağlığına odaklanır, arşiv dikişi KAPALIdır (`arsiv: null`).
const baglam = () => ({ env, manifestler, saat: sabit, arsiv: null });
/**
 * Kanarya çalıştırıcısının KENDİ saati (R3 M-5: geçici hatada 60 sn gecikmeli yeniden deneme `saat.bekle` ile yapılır): `SabitSaat.bekle` yalnız iptalle döner (federasyon araç bütçesi buna
 * dayanır), bu yüzden kanaryaya ayrı, beklemesi anında biten ve `sabit` ile aynı anı gösteren bir saat verilir. Federasyon/kaynak_saglik çağrıları `sabit`'i kullanmaya devam eder.
 */
class AnindaSaat extends SabitSaat {
  override bekle(): Promise<void> {
    return Promise.resolve();
  }
}
const kanaryaSaati = (): SabitSaat => new AnindaSaat(sabit.now);
const kanaryalariCalistir = () => tamamlat(ortam, kanaryaCalistir(env, { manifestler, saat: kanaryaSaati() })).then(([s]) => s);
const saglik = async (): Promise<Record<string, string>> => {
  const zarf = await kaynakSaglikZarfi(baglam(), HEPSI);
  return Object.fromEntries(zarf.sonuclar.map((s) => [(s as SaglikSonucu).kaynak, (s as SaglikSonucu).saglik]));
};
const TUMU = ["aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"];

describe("kaynak_saglik", () => {
  test("test_kaynak_saglik_tr_isci_cevrimdisi_donen_kaynaklar_cevrimdisi", async () => {
    ortam.yanitlayici = () => hata("tr_isci_cevrimdisi", "ag"); // eski işçi hattının sebebi (sözleşmede kalır)
    await butunBekcileriHazirla(ortam);
    await kanaryalariCalistir();

    const zarf = await kaynakSaglikZarfi(baglam(), HEPSI);
    expect(zarf.durum).toBe("sonuc_var");
    const sonuclar = Object.fromEntries(zarf.sonuclar.map((s) => [(s as SaglikSonucu).kaynak, s as SaglikSonucu]));
    expect(Object.keys(sonuclar).sort()).toEqual(TUMU);
    for (const kaynak of TUMU) {
      expect(sonuclar[kaynak], kaynak).toMatchObject({ saglik: "tr_isci_cevrimdisi", canli_toplam: null, son_kanarya: { durum: "erisilemedi", sebep: "tr_isci_cevrimdisi" } });
    }
    // Kaynağa ulaşılamaması kaynağı engellemez: devre açılmaz (devre_acik değil).
    expect((await (await bekciAl(ortam, "bedesten")).durum()).devre).toBe("kapali");

    // Kaynak geri gelir ve kanarya yeniden koşar: sağlıklı.
    ortam.yanitlayici = (i) => ARAMA(7, i.kaynak);
    await kanaryalariCalistir();
    expect(await saglik()).toEqual(Object.fromEntries(TUMU.map((k) => [k, "saglikli"])));
    expect(((await kaynakSaglikZarfi(baglam(), HEPSI)).sonuclar[0] as SaglikSonucu).canli_toplam).toBe(7);
  });

  test("kanıt zinciri: kanarya koşmadan kanarya_yok, koştuktan sonra uyarısız, 36 saat sonra kanarya_eski (gerçek bekçi)", async () => {
    ortam.yanitlayici = (i) => ARAMA(5, i.kaynak); // her kaynağın beklenen_en_az'ını (resmi_gazete: 2) aşar
    await butunBekcileriHazirla(ortam);
    const once = await kaynakSaglikZarfi(baglam(), HEPSI);
    expect(once.uyari).toEqual(["kanarya_yok"]);
    expect(once.agent_action_hint).toBe("proceed_with_caveat");

    await kanaryalariCalistir();
    const sonra = await kaynakSaglikZarfi(baglam(), HEPSI);
    expect(sonra.uyari).toEqual([]);
    expect(sonra.agent_action_hint).toBe("auto_proceed");
    expect(await saglik()).toEqual(Object.fromEntries(TUMU.map((k) => [k, "saglikli"])));

    // Kanarya 37 saat önce koşmuş sayılır (kapı saati ilerler): sağlık değeri aynı, ama kanıt eski.
    const eski = await kaynakSaglikZarfi({ env, manifestler, saat: new SabitSaat(sabit.now + 37 * 3_600_000), arsiv: null }, HEPSI);
    expect(eski.uyari).toEqual(["kanarya_eski"]);
    expect(eski.agent_action_hint).toBe("proceed_with_caveat");
    expect(eski.sonuclar.every((s) => (s as SaglikSonucu).saglik === "saglikli")).toBe(true);
  });

  test("çağırıcı tr_isci_cevrimdisi dönerken de manifesti aktif olmayan kaynak aktif_degil kalır (çevrimdışı değil)", async () => {
    ortam.yanitlayici = () => hata("tr_isci_cevrimdisi", "ag");
    const kopya = structuredClone(testManifestleri) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kopya.kaynaklar.yargitay!.durum = "izin_bekliyor";
    await butunBekcileriHazirla(ortam);
    await tamamlat(ortam, kanaryaCalistir(env, { manifestler: kopya as never, saat: kanaryaSaati() }));

    const zarf = await kaynakSaglikZarfi({ env, manifestler: kopya as never, saat: sabit, arsiv: null }, HEPSI);
    const s = Object.fromEntries(zarf.sonuclar.map((r) => [(r as SaglikSonucu).kaynak, (r as SaglikSonucu).saglik]));
    expect(s).toEqual({ aym: "tr_isci_cevrimdisi", bedesten: "tr_isci_cevrimdisi", mevzuat_gov: "tr_isci_cevrimdisi", resmi_gazete: "tr_isci_cevrimdisi", yargitay: "aktif_degil" });
  });

  test("kaynağın engel aldığı kova devre_acik görünür; devre kapanınca son kanarya (erisilemedi) bozuk olarak kalır", async () => {
    ortam.yanitlayici = (istek) => (istek.kaynak === "bedesten" ? hata("http_403", "waf") : ARAMA(3, istek.kaynak));
    await butunBekcileriHazirla(ortam);
    await kanaryalariCalistir();

    expect(await saglik()).toMatchObject({ bedesten: "devre_acik", aym: "saglikli", yargitay: "saglikli" });

    // 121 sn sonra devre kapanır; yeni kanarya yok: son kanarya `erisilemedi/http_403` → bozuk (saglikli değil).
    ilerle(ortam, 121_000);
    expect((await saglik()).bedesten).toBe("bozuk");
  });
});

describe("federasyon", () => {
  const ARAMA_GIRDISI = { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi"], alan: ["hukuk"] } as never;

  test("test_bozuk_kanarya_federasyona_iletilir", async () => {
    // Kaynaklar 0 sonuç döner. Kanarya sağlıklıyken bu dürüst bir "sonuç yok"tur.
    ortam.yanitlayici = (istek) => (istek.islem === "kanarya" ? ARAMA(5, istek.kaynak) : ARAMA(0));
    await butunBekcileriHazirla(ortam);
    await kanaryalariCalistir();
    const [saglikliZarf] = await tamamlat(ortam, federasyonAra({ env, manifestler, saat: sabit }, ARAMA_GIRDISI));
    expect(saglikliZarf.durum).toBe("sonuc_yok");
    expect(saglikliZarf.uyari).not.toContain("ayristirma_kaymasi_olasi");

    // Bedesten kanaryası 0 sonuç döner (biçim kayması şüphesi): bekçi `bozuk` kaydeder, federasyon `durum()` içinden okur.
    ortam.yanitlayici = (istek) => (istek.islem === "kanarya" ? ARAMA(istek.kaynak === "bedesten" ? 0 : 5, istek.kaynak) : ARAMA(0));
    const sonuc = await kanaryalariCalistir();
    expect(sonuc.bedesten).toMatchObject({ durum: "bozuk", toplam: 0 });
    expect((await (await bekciAl(ortam, "bedesten")).durum()).son_kanarya.bedesten).toMatchObject({ durum: "bozuk", toplam: 0 });

    const [zarf] = await tamamlat(ortam, federasyonAra({ env, manifestler, saat: sabit }, ARAMA_GIRDISI));
    // Boş sonuç kayma varken "yok" kanıtı değildir: dürüstçe hata, ve uyarı iletilir.
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("ayristirma_kaymasi");
    expect(zarf.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    const durumlar = Object.fromEntries(zarf.kaynaklar_durumu.map((k) => [k.kaynak, [k.durum, k.sebep]]));
    expect(durumlar.bedesten).toEqual(["erisilemedi", "ayristirma_kaymasi"]);
    expect(durumlar.yargitay).toEqual(["tamam", null]); // sağlıklı kanaryalı kaynak etkilenmez
  });

  // Bedesten `itemType` olayı (2026-12-21): kaynak `toplam` bildirir (3470), adaptör hiçbir öğeyi ayrıştıramaz ve `ayristirma_kaymasi_olasi` yazar. Yalnız `toplam`a bakan ölçüt
  // bu kaynağı canlıda "saglikli" gösterirdi; öğe sayısı ve kayma uyarısı ölçütü `bozuk` yapar, `kaynak_saglik` ve federasyon bunu görür.
  test("test_toplam_dolu_ama_ogeler_ayristirilamadiysa_kanarya_bozuk_kaynak_saglik_bozuk_federasyona_iletilir", async () => {
    ortam.yanitlayici = (istek) => (istek.islem === "kanarya" ? (istek.kaynak === "bedesten" ? KAYMA_ARAMASI(3470) : ARAMA(5, istek.kaynak)) : ARAMA(0));
    await butunBekcileriHazirla(ortam);
    const sonuc = await kanaryalariCalistir();
    expect(sonuc.bedesten).toMatchObject({ durum: "bozuk", toplam: 3470 });
    expect(sonuc.bedesten).not.toHaveProperty("sebep");
    expect((await (await bekciAl(ortam, "bedesten")).durum()).son_kanarya.bedesten).toMatchObject({ durum: "bozuk", toplam: 3470 });
    for (const k of ["aym", "mevzuat_gov", "resmi_gazete", "yargitay"]) expect(sonuc[k], k).toMatchObject({ durum: "saglikli", toplam: 5 });

    expect((await saglik()).bedesten).toBe("bozuk");
    const zarf = await kaynakSaglikZarfi(baglam(), HEPSI);
    expect((zarf.sonuclar.find((s) => (s as SaglikSonucu).kaynak === "bedesten") as SaglikSonucu).canli_toplam).toBe(3470);

    const [federasyonZarfi] = await tamamlat(ortam, federasyonAra({ env, manifestler, saat: sabit }, ARAMA_GIRDISI));
    expect(federasyonZarfi.durum).toBe("kaynak_erisilemedi");
    expect(federasyonZarfi.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(Object.fromEntries(federasyonZarfi.kaynaklar_durumu.map((k) => [k.kaynak, [k.durum, k.sebep]])).bedesten).toEqual(["erisilemedi", "ayristirma_kaymasi"]);
  });

  // Kayma sınıflandırması (inceleme B-I1): kaynak `birimAdi` alanını yeniden adlandırınca öğe sayısı ve `toplam` yerinde kalır, adaptör UYARI YAZMAZ, ama `daire` ve `tr_uri` her
  // öğede boşalır. Beklenen künye alanı denetimi bunu `bozuk` yapar; `kaynak_saglik` ve federasyon aynı zincirle görür.
  test("test_uyarisiz_alan_kaybi_birimAdi_kanarya_bozuk_kaynak_saglik_bozuk_federasyona_iletilir", async () => {
    const alanKaybi = basari({ ...ornekArama("bedesten", 1, 3470), ogeler: [{ ...ornekOge("bedesten", 1), daire: null, tr_uri: null }] });
    ortam.yanitlayici = (istek) => (istek.islem === "kanarya" ? (istek.kaynak === "bedesten" ? alanKaybi : ARAMA(5, istek.kaynak)) : ARAMA(0));
    await butunBekcileriHazirla(ortam);
    const sonuc = await kanaryalariCalistir();
    expect(sonuc.bedesten).toMatchObject({ durum: "bozuk", toplam: 3470 });
    expect(Object.keys(sonuc.bedesten!).sort()).toEqual(["durum", "kaynak", "toplam", "zaman"]); // neden alanı yok (günlükte)
    for (const k of ["aym", "mevzuat_gov", "resmi_gazete", "yargitay"]) expect(sonuc[k], k).toMatchObject({ durum: "saglikli", toplam: 5 });

    expect((await saglik()).bedesten).toBe("bozuk");
    const [federasyonZarfi] = await tamamlat(ortam, federasyonAra({ env, manifestler, saat: sabit }, ARAMA_GIRDISI));
    expect(federasyonZarfi.durum).toBe("kaynak_erisilemedi");
    expect(federasyonZarfi.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(Object.fromEntries(federasyonZarfi.kaynaklar_durumu.map((k) => [k.kaynak, [k.durum, k.sebep]])).bedesten).toEqual(["erisilemedi", "ayristirma_kaymasi"]);
  });
});

// --- arşiv bölümü (Görev 13) -----------------------------------------------------------------------------------------------------------------------------------
// `kaynak_saglik` yalnız İÇ durumu okur: arşiv D1'leri (sıcak, soğuk), `is_durumu` satırları, `kota` sayaçları ve DLQ derinliği. Kaynak sitelere, Hugging Face'e, Workers AI'a ve Vectorize'a
// HİÇ gidilmez (testle korunur). D1 yerel (Miniflare) gerçektir; DLQ ve Vectorize/AI sahtedir. Metinler sentetiktir.

const SOGUK = env.ARSIV_SOGUK;

/** Hiçbir kaynak etkin değil: bekçi çağrısı yok, `kanarya_yok` uyarısı yok; yalnız arşiv öğesi sınanır. */
const kaynaksizManifestler = (): never => {
  const kopya = structuredClone(testManifestleri) as unknown as { kaynaklar: Record<string, { durum: string }> };
  for (const m of Object.values(kopya.kaynaklar)) m.durum = "izin_bekliyor";
  return kopya as never;
};

/** `ARSIV_KUYRUK_OLU` (DLQ üretici bağlaması) benzetimi: `metrics()` verilen değeri döner ya da fırlatır. */
const dlqliEnv = (metrics: (() => Promise<unknown>) | undefined, taban: Env = env as unknown as Env): Env =>
  Object.create(taban, { ARSIV_KUYRUK_OLU: { value: metrics === undefined ? undefined : { metrics }, enumerable: true } }) as Env;

const arsivZarfi = (ab: ReturnType<typeof sahteBaglam> | null, m: never = kaynaksizManifestler()) => kaynakSaglikZarfi({ env, manifestler: m, saat: sabit, arsiv: ab }, HEPSI);
const arsivOgesi = (z: Awaited<ReturnType<typeof arsivZarfi>>): SaglikSonucu | undefined => z.sonuclar.find((s) => (s as SaglikSonucu).kaynak === "arsiv") as SaglikSonucu | undefined;

const sogukKunye = (i: number): unknown[] => [`korpus:yargitay:${i}`, "yargitay", "3. Hukuk Dairesi", "3 hukuk dairesi", `2023/${i}`, `2024/${i}`, "2024-03-15", 100, 0, "korpus/paket.gz", i * 10, 10, "0".repeat(64)];
const SOGUK_EKLE = `INSERT OR IGNORE INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`;

const durumYaz = (ad: string, deger: unknown, guncelleme = "2026-12-21T04:00:00.000+03:00"): Promise<unknown> =>
  DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme")
    .bind(ad, typeof deger === "string" ? deger : JSON.stringify(deger), guncelleme)
    .run();

/** Sınamanın R2'sinde makale deposu yoktur. */
const DEPO_YOK = "Makale deposu henüz toplanmadı.";
/** Uyarısız arşiv: bir kanun, yüklenmiş tohum, dün gece başarmış işler. */
const duzgunArsiv = async (ab: ReturnType<typeof sahteBaglam> = sahteBaglam()): Promise<typeof ab> => {
  await yazBelge(ab, kanun("6098"), KANUN_METNI);
  await durumYaz(TOHUM_DURUM_ADI, { durum: "tamam" });
  await durumYaz(TAKIP_SON_GUN_ADI, { gun: istanbulZamani(ab.saat().getTime() - 24 * 3_600_000).slice(0, 10) });
  for (const ad of Object.keys(ZAMANLI_ISLER) as ZamanliIs[]) await isIziYaz(DB, ad, null, ab.saat().getTime() - 12 * 3_600_000);
  return ab;
};
/** Sayacı istenen değere getirir (belge yazmak da `d1_yazilan_satir`ı artırır). */
const kotaKoy = async (kalem: KotaKalemi, miktar: number, saat = SAAT): Promise<void> => {
  await kotaAyir(DB, kalem, 0, saat);
  await DB.prepare("UPDATE kota SET kullanilan = ?1 WHERE kalem = ?2").bind(miktar, kalem).run();
};
const kotaUyarilari = (z: { uyari: string[] }): string[] => z.uyari.filter((u) => u.startsWith("kota_"));

// Gece işi düştüğünde, geride kaldığında, kota dolduğunda ekran bunu söyler. Satırlar canlı arşivin 27 Aralık 2026 değerleridir (listelerin içeriği sentetik).
describe("kaynak_saglik arşiv uyarıları, canlı hâl", () => {
  const CANLI = new Date("2026-12-27T12:00:00.000Z");
  const ab = (dlq: number, saat = CANLI) => sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: dlq, backlogBytes: 0 })), saat: () => saat });
  const canliyiKur = async (): Promise<void> => {
    await yazBelge(ab(0), kanun("6098"), KANUN_METNI);
    await durumYaz(ICE_AKTARMA_DURUM_ADI, { durum: "beklemede:kota", dosya: "data/yargitay/train-00011-of-00017.parquet", grup: 9, devam: "2027-01-18T00:00:00.000Z" }, "2026-12-22T16:11:35.296+03:00");
    await durumYaz(TOHUM_DURUM_ADI, { durum: "tamam", kaynaklar: "deniz1923", deniz1923_belge: 1097, mvdelibas_belge: 0 });
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-20" });
    await durumYaz(TAKIP_SON_OZET_ADI, { zaman: "2026-12-27T00:30:05.430Z", gun_ilk: "2026-12-16", gun_son: "2026-12-20", istek: 7, guncellenen: 0, bekleyen: 77, uyarilar: { takip_degisen_belge_bulunamadi: 7, "takip_istek_hatasi:zaman_asimi": 2 } });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: Array.from({ length: 77 }, (_, i) => ({ id: `rg:20261218-${i}` })) });
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: {}, atlanan: [], bulunamayan: Array.from({ length: 10 }, (_, i) => ({ id: `rg:20261217-${i}`, gun: "2026-12-17" })), kesilen: [], gunler_yok: [] });
    await durumYaz(GECE_IMLECI_ADI, { rowid: 0 });
    await durumYaz(NOBET_ADI, { surum: 1, kanunlar: Object.fromEntries(["6098", "6102", "6502"].map((no) => [no, { son_okuma: "2026-12-25" }])), degisenler: {} });
    for (const [kalem, miktar] of [["vektor_saklanan", 209_106], ["r2_bayt", 9_094_706_492], ["d1_okunan_satir", 319_897_790], ["gomme_parca_aylik", 260_394], ["vektor_sorgu_gunluk", 51], ["d1_yazilan_satir", 45_344_045]] as const) await kotaKoy(kalem, miktar, CANLI);
  };
  /** Toplu yükleme 45 milyonda bilerek durdu: %96 uyarı değildir. */
  const YAZMA_NOTU = "d1_yazilan_satir %96, olağan: toplu yükleme 45.000.000 satırda bilerek durdurulur; gündelik yazıma 1.655.955 satır kaldı, sayaç 2027-01-18 günü sıfırlanır.";
  beforeEach(temizle);
  afterEach(temizle);

  test("canli_hal: geride kalan takip ve ölü iletiler söylenir; bilerek durdurulan yükleme, kota beklemesi ve haftalık nöbet alarm vermez", async () => {
    await canliyiKur();
    const z = await arsivZarfi(ab(261));
    expect(z.uyari).toEqual(["takip_geride:2026-12-20", "arsiv_olu_ileti:261"]);
    for (const ad of ["arsiv_yukleme_durdu", "nobet_guncel_degil", "arsiv_bos", "arsiv_is_dustu:", "kota_dolu:"]) expect(z.uyari.some((u) => u.startsWith(ad)), ad).toBe(false);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(arsivOgesi(z)).toMatchObject({ saglik: "saglikli", arsiv: { dlq: 261, ice_aktarma: { durum: "beklemede:kota" }, takip: { son_gun: "2026-12-20", bekleyen: 77 } } }); // üst alanın anlamı değişmez: okuma başarılı
    expect(z.sorgu_yorumu.notlar.slice(1)).toEqual([
      "Gece takibi 7 gün geride ama durmadı (son koşu 2026-12-27, 5 gün ilerledi; bu hızla yaklaşık 2 gecede yetişir): 2026-12-20 sonrası için resmi_gazete_ara kullanın.",
      `Koştuğu bilinmeyen iş: ${Object.keys(ZAMANLI_ISLER).join(", ")}.`, // yayından önce hiçbir iş iz bırakmamıştı
      "261 arka plan işi dört denemede bitmedi; belge sonradan tamamlanmış olabilir.",
      DEPO_YOK,
      YAZMA_NOTU,
    ]);
  });

  test("kismen_okunan_gun_ve_dusen_sayfa_yalniz_nottur_geride_uyarisi_vermez", async () => {
    await canliyiKur();
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-26" });
    await durumYaz(TAKIP_HATALAR_ADI, {
      sayac: { "kaynak:2026-12-18/M1": { n: 3, gece: "2026-12-26" } }, atlanan: [], bulunamayan: [], kesilen: [], gunler_yok: [],
      gunler_okunamadi: [{ gun: "2026-12-19", eksik: 1, bilinen: ["rg:20261219-2"], okuma: { n: 1, gece: "2026-12-26" } }],
      eksik_ozet: { sayfa: 4, ilk: "2026-12-01", son: "2026-12-05" },
    });
    const z = await arsivZarfi(ab(0));
    expect(z.uyari).toEqual([]);
    expect(z.sorgu_yorumu.notlar).toContain("Gece takibinde 1 eksik okunan sayı (2026-12-19), 4 izlenmeyen eksik sayı (2026-12-01, 2026-12-05), 1 yanıt vermeyen sayfa (en çok 3 gece).");
  });

  test("takip_yetisince_ve_kuyruk_bosalinca_yalniz_kota_bilgisi_kalir", async () => {
    await canliyiKur();
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-26" });
    for (const ad of Object.keys(ZAMANLI_ISLER) as ZamanliIs[]) await isIziYaz(DB, ad, null, CANLI.getTime() - 12 * 3_600_000);
    const z = await arsivZarfi(ab(0));
    expect(z.uyari).toEqual([]);
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(z.sorgu_yorumu.notlar.slice(1)).toEqual([DEPO_YOK, YAZMA_NOTU]);
  });

  test("makale_deposunun_gunu_ve_eksikleri_nottadir_okunamazsa_oge_bozulmaz", async () => {
    await duzgunArsiv();
    const anahtar = `${DEPO_ONEKI}2027-01.json.gz`;
    try {
      await env.ARSIV_PAKET.put(anahtar, "içeriği okunmaz", { customMetadata: { eksik_dergi: "2" } });
      const gun = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10); // nesnenin yazıldığı gerçek gün
      const o = await arsivSagligiOku(sahteBaglam({ saat: () => new Date() }));
      expect(o.notlar).toContainEqual(expect.stringMatching(new RegExp(`^Makale deposu ${gun} tarihli; 2 derginin son kayıtları yok; OpenAIRE'nin (\\d+)/\\1 yıl dilimi yok ya da eski\\.$`)));
    } finally {
      await env.ARSIV_PAKET.delete(anahtar);
    }
    const kirik = Object.create(env, { ARSIV_PAKET: { value: { list: () => Promise.reject(new Error("r2 kapalı")) }, enumerable: true } }) as Env;
    const dusen = await arsivSagligiOku(sahteBaglam({ env: kirik }));
    expect(dusen).toMatchObject({ saglik: "saglikli", okunamayan: [], uyarilar: [] });
    expect(dusen.notlar).toEqual(["Makale deposu okunamadı."]);
  });

  // Yayından üç hafta sonra kimse bakmamış: her bozulma kendi adıyla görünür.
  test("uc_hafta_sonra_dusen_isler_duran_yukleme_ve_eski_nobet_gorunur", async () => {
    await canliyiKur();
    for (const ad of Object.keys(ZAMANLI_ISLER) as ZamanliIs[]) await isIziYaz(DB, ad, null, CANLI.getTime());
    const sonra = new Date("2027-01-19T12:00:00.000Z");
    await isIziYaz(DB, "takip", "takip_beklenmeyen_hata", sonra.getTime());
    const z = await arsivZarfi(ab(0, sonra));
    expect(z.uyari).toEqual([
      "takip_geride:2026-12-20",
      ...["gece_vektor", "vektor_doldurma", "takip", "nobet", "sinir_gunu", "kanarya", "metin_turu"].map((ad) => `arsiv_is_dustu:${ad}`), // aylık işlerin 35 günü dolmadı
      "arsiv_yukleme_durdu", // 18 Ocak geçti, yükleme sürmedi
      "nobet_guncel_degil",
    ]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar).toContain("takip: son başarı 2026-12-27; son koşu düştü: takip_beklenmeyen_hata.");
  });

  const bosKuyruklu = () => sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })) });

  test("saglikli_sistem_uyari_vermez_ipucu_devamdir", async () => {
    await duzgunArsiv();
    const z = await arsivZarfi(bosKuyruklu());
    expect(z.uyari).toEqual([]);
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(z.sorgu_yorumu.notlar.slice(1)).toEqual([DEPO_YOK]);
  });

  // Uyarı adı caveat listesinde yok: ipucunu yalnız `ihtiyat` değiştirir.
  test("yalniz_eski_nobet_ipucunu_ihtiyata_cevirir", async () => {
    await duzgunArsiv();
    await durumYaz(NOBET_ADI, { surum: 1, kanunlar: { "6098": { son_okuma: "2027-01-01" } }, degisenler: {} });
    const z = await arsivZarfi(bosKuyruklu());
    expect(z.uyari).toEqual(["nobet_guncel_degil"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("is_durumu_okunamayinca_satir_yoklugundan_sonuc_cikarilmaz", async () => {
    await duzgunArsiv();
    const { db } = hataliDb(DB, /FROM is_durumu/);
    const o = await arsivSagligiOku(sahteBaglam({ env: baglamEnv(db) }));
    expect(o).toMatchObject({ saglik: "bozuk", okunamayan: ["is_durumu"], uyarilar: [] });
    expect(o.notlar.join(" ")).not.toMatch(/tohum|Koştuğu bilinmeyen|Hiç bitmeyen|hiç gün okuyamadı/);
  });

  test("uyarinin_okudugu_satir_bozuksa_ipucu_devam_olamaz_satirin_adi_nottadir", async () => {
    await duzgunArsiv();
    for (const [ad, deger] of [[TAKIP_HATALAR_ADI, "bozuk{"], [TAKIP_SON_GUN_ADI, { gun: "20270101" }]] as const) {
      await durumYaz(ad, deger);
      const z = await arsivZarfi(bosKuyruklu());
      expect(z.uyari, ad).toEqual([]);
      expect(z.agent_action_hint, ad).toBe("proceed_with_caveat");
      expect(z.sorgu_yorumu.notlar.find((n) => n.startsWith("arsiv_okunamadi: ")), ad).toContain(`is_durumu:${ad}`);
    }
  });

  test("bir_gundur_yenilenmeyen_calisiyor_satiri_duran_yuklemedir", async () => {
    await duzgunArsiv();
    await durumYaz(ICE_AKTARMA_DURUM_ADI, { durum: "calisiyor", grup: 9, toplam_grup: 200 }, istanbulZamani(SAAT.getTime() - 25 * 3_600_000));
    expect((await arsivZarfi(bosKuyruklu())).uyari).toEqual(["arsiv_yukleme_durdu"]);
    await durumYaz(ICE_AKTARMA_DURUM_ADI, { durum: "calisiyor", grup: 10, toplam_grup: 200 }, istanbulZamani(SAAT.getTime() - 3_600_000));
    expect((await arsivZarfi(bosKuyruklu())).uyari).toEqual([]);
  });

  // Gerçek gece ve doldurma cron'u: kuyruk ölçülemiyor. İzler eskiden «tamam»dı, ekran hiç uyarmazdı.
  test("olculemeyen_kuyruk_kalicisa_bir_uyari_verir_gecici_hatasi_vermez", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await duzgunArsiv();
    let olculur = false;
    const metrics = async () => (olculur ? { backlogCount: 0, backlogBytes: 0 } : Promise.reject(new Error("ölçü yok")));
    const e = Object.create(dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })), { ARSIV_KUYRUK: { value: { metrics, sendBatch: async () => undefined }, enumerable: true } }) as Env;
    const saatte = (saat: number) => new Date(SAAT.getTime() + saat * 3_600_000);
    const doldur = async (saat: number): Promise<void> => {
      const isler: Promise<unknown>[] = [];
      const ctx = { waitUntil: (s: Promise<unknown>) => void isler.push(s), passThroughOnException: () => undefined } as unknown as ExecutionContext;
      const simdi = saatte(saat);
      await zamanlanmisKur({ arsiv: sahteBaglam({ env: e, saat: () => simdi }), saat: { simdi: () => simdi.getTime(), bekle: async () => undefined } })({ cron: DOLDURMA_CRONU, scheduledTime: 0 } as unknown as ScheduledController, e, ctx);
      await Promise.all(isler);
    };
    const dusenler = async (saat: number): Promise<string[]> => (await arsivSagligiOku(sahteBaglam({ env: e, saat: () => saatte(saat) }))).uyarilar.filter((u) => u.includes("vektor_doldurma"));
    olculur = true;
    await doldur(0);
    olculur = false;
    await doldur(1);
    expect(await dusenler(1)).toEqual([]); // bir turluk hata
    for (const saat of [12, 24, 36, 37]) await doldur(saat);
    expect(await dusenler(37)).toEqual(["arsiv_is_dustu:vektor_doldurma"]);
    olculur = true;
    await doldur(38);
    expect(await dusenler(38)).toEqual([]);
  });

  test("anlam_aramasina_girmeyen_belgeler_sayilir_resmi_gazete_kunyeleri_sayilmaz", async () => {
    await duzgunArsiv();
    await yazBelge(sahteBaglam(), karar(), KARAR_METNI);
    await yazBelge(sahteBaglam(), kanun("6102", { ad: "Türk Ticaret Kanunu", kimlik: "mevzuat_gov:kanun.5.6102" }), KANUN_METNI);
    await DB.prepare("UPDATE belge SET indeks_durumu = 'yalniz_fts'").run();
    await DB.prepare("UPDATE belge SET tur = 'rg' WHERE kimlik = 'tr://kanun/6102'").run();
    expect((await arsivSagligiOku(sahteBaglam())).notlar).toContain("2 belge anlam aramasında çıkmaz.");
  });
});

// Sayım parça ve belge tablolarını baştan sona okur (canlıda ≈ 233 bin satır): döngüyle çağıran istemci aylık okuma kotasını bitirebilirdi.
describe("kaynak_saglik sayım önbelleği", () => {
  beforeEach(temizle);
  afterEach(temizle);
  const okunan = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>())?.kullanilan ?? 0;
  const DAKIKA = 60_000;
  const oku = (dakika = 0, db: D1Database = DB) => arsivSagligiOku(sahteBaglam({ env: baglamEnv(db), saat: () => new Date(SAAT.getTime() + dakika * DAKIKA) }));

  test("ardisik_cagri_sayimi_yinelemez_bes_dakika_sonra_yeniler", async () => {
    await duzgunArsiv();
    const ilk = await oku();
    const ilkOkuma = await okunan();
    expect(ilkOkuma).toBeGreaterThan(0);
    for (const dakika of [0, 1, 4.9]) expect((await oku(dakika)).arsiv.sicak_parca).toBe(ilk.arsiv.sicak_parca);
    expect(await okunan()).toBe(ilkOkuma); // üç çağrı: sıfır satır
    await oku(5);
    expect(await okunan()).toBe(2 * ilkOkuma);
  });

  test("yalniz_sayim_tutulur_durum_satirlari_her_cagrida_taze_okunur", async () => {
    await duzgunArsiv();
    expect((await oku()).uyarilar).toEqual([]);
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2027-01-10" });
    await kotaKoy("d1_yazilan_satir", D1_YAZMA_TAVANI_AYLIK);
    expect((await oku(1)).uyarilar).toEqual(["takip_geride:2027-01-10", "kota_dolu:d1_yazilan_satir"]);
  });

  test("hata_bos_arsiv_ve_atlanan_sayim_tutulmaz", async () => {
    let duser = true;
    const db = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare")
          return (sql: string) => {
            if (duser && sql.includes("FROM parca")) throw new Error("sahte_d1_hatasi");
            return hedef.prepare(sql);
          };
        const v = Reflect.get(hedef, ad, hedef) as unknown;
        return typeof v === "function" ? (v.bind(hedef) as unknown) : v;
      },
    });
    expect((await oku(0, db)).arsiv.sicak_parca).toBeNull();
    duser = false;
    expect((await oku(0, db)).uyarilar[0]).toBe("arsiv_bos");
    await duzgunArsiv(); // yükleme bitti: «boş» sözü beş dakika sürmez
    await kotaKoy("d1_okunan_satir", D1_OKUMA_TAVANI_AYLIK);
    expect((await oku(0, db)).notlar).toContain(SICAK_PARCA_ATLANDI_NOTU);
    await kotaKoy("d1_okunan_satir", 0);
    const o = await oku(0, db);
    expect(o.arsiv.sicak_parca).toBeGreaterThan(0);
    expect(o.uyarilar).toEqual([]);
    expect((await oku()).arsiv.sicak_parca).toBe(o.arsiv.sicak_parca); // başka bağlama kendi sayımını yapar
  });
});

describe("kaynak_saglik gece sayımı", () => {
  beforeEach(temizle);
  afterEach(temizle);
  const SAAT_MS = 3_600_000;
  const satirYaz = (n: number, saatOnce: number, yalniz_fts = 3) => durumYaz("saglik_sayimi", { n, yalniz_fts, zaman: new Date(SAAT.getTime() - saatOnce * SAAT_MS).toISOString() });
  /** Sayım SQL'ini ve `is_durumu` okumalarını sayan D1; `asili`: sayım hiç yanıt vermez. */
  const izliDb = (asili = false) => {
    const sqller: string[] = [];
    const deyim: Record<string, unknown> = { all: () => new Promise(() => undefined) };
    const db = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare")
          return (sql: string) => {
            sqller.push(sql);
            return asili && sql.includes("FROM parca)") ? deyim : hedef.prepare(sql);
          };
        const v = Reflect.get(hedef, ad, hedef) as unknown;
        return typeof v === "function" ? (v.bind(hedef) as unknown) : v;
      },
    });
    return { db, sayim: () => sqller.filter((s) => s.includes("FROM parca)")).length, durum: () => sqller.filter((s) => s.includes("FROM is_durumu")).length };
  };
  const oku = (db: D1Database, ms?: number) => arsivSagligiOku(sahteBaglam({ env: baglamEnv(db) }), ms);
  const okunan = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>())?.kullanilan ?? 0;

  test("taze satır varsa tablo okunmaz: sayılar satırdan, zamanı notta, kota harcanmaz, ek sorgu yok", async () => {
    await duzgunArsiv();
    await satirYaz(211_692, 35);
    const { db, sayim, durum } = izliDb(true);
    const basla = Date.now();
    const o = await oku(db, 5_000);
    expect(Date.now() - basla).toBeLessThan(2_000);
    expect([o.arsiv.sicak_parca, sayim(), durum(), await okunan()]).toEqual([211_692, 0, 1, 0]);
    expect(o.notlar).toContain("3 belge anlam aramasında çıkmaz.");
    expect(o.notlar).toContain(`sicak_parca son gece sayımıdır (${istanbulZamani(SAAT.getTime() - 35 * SAAT_MS)}).`);
    expect(o.okunamayan).toEqual([]);
  });

  test.each([
    ["36 saatten eski", () => satirYaz(211_692, 37)],
    ["sıfır yazılmış", () => satirYaz(0, 1)],
    ["biçimi bozuk", () => durumYaz("saglik_sayimi", { n: "çok", yalniz_fts: 0, zaman: SAAT.toISOString() })],
    ["zamanı okunamıyor", () => durumYaz("saglik_sayimi", { n: 5, yalniz_fts: 0, zaman: "dün" })],
  ])("satır %s ise canlı sayılır", async (_ad, yaz) => {
    await duzgunArsiv();
    await yaz();
    const { db, sayim } = izliDb();
    const o = await oku(db);
    expect([sayim(), o.arsiv.sicak_parca! > 0, o.uyarilar]).toEqual([1, true, []]);
    expect(o.notlar.join()).not.toContain("son gece sayımı");
  });

  test("durum satırları süresinde okunamazsa ayrıca sayım beklenmez", async () => {
    await duzgunArsiv();
    const asiliDeyim: Record<string, unknown> = { bind: () => asiliDeyim, all: () => new Promise(() => undefined), first: () => new Promise(() => undefined) };
    const db = { prepare: () => asiliDeyim, batch: () => new Promise(() => undefined) } as unknown as D1Database;
    const o = await oku(db, 200);
    expect([o.arsiv.sicak_parca, o.okunamayan.includes("sicak_parca"), o.sebep]).toEqual([null, true, "zaman_asimi"]);
  });

  test("gece adımı sayımı is_durumu'na yazar", async () => {
    await duzgunArsiv();
    // Vektör bekleyen belge kalırsa gece adımı onu gerçek kuyruğa atar; tüketici sonraki sınamaların kotasına yazardı.
    await DB.prepare("UPDATE belge SET indeks_durumu = 'yalniz_fts'").run();
    const sozler: Promise<unknown>[] = [];
    const bekci = () => ({ cagir: async () => hata("zaman_asimi"), durum: async () => ({ devre: "kapali" as const, son_kanarya: {} }) });
    await zamanlanmisKur({ manifestler: { kaynaklar: {} } as never, bekci: bekci as never, arsiv: sahteBaglam(), saat: sabit })(
      { cron: GECE_CRONU, scheduledTime: SAAT.getTime(), noRetry: () => undefined } as ScheduledController,
      env as unknown as Env,
      { waitUntil: (s: Promise<unknown>) => void sozler.push(s), passThroughOnException: () => undefined } as unknown as ExecutionContext,
    );
    await Promise.all(sozler);
    const satir = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = 'saglik_sayimi'").first<{ deger_json: string }>();
    const parca = await DB.prepare("SELECT COUNT(*) AS n FROM parca").first<{ n: number }>();
    expect(JSON.parse(satir!.deger_json)).toEqual({ n: parca!.n, yalniz_fts: 1, zaman: SAAT.toISOString() });
    expect(await okunan()).toBeGreaterThan(0);
  });
});

describe("kaynak_saglik arşiv bölümü (Görev 13)", () => {
  beforeEach(async () => {
    await temizle();
    await SOGUK.prepare("DELETE FROM kunye").run();
  });
  afterEach(async () => {
    await temizle();
    await SOGUK.prepare("DELETE FROM kunye").run();
  });

  test("arsiv_bolumu_doner: sayılar, iş durumları, kota ve DLQ iç durumdan okunur; ögenin yeri kaynakların ardıdır", async () => {
    const ab = sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 7, backlogBytes: 1234 })) });
    // Sıcak: üç belge (kanun, karar, ikinci kanun); biri vektörlenmiş (`tamam`), ikisi vektör bekliyor.
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    await yazBelge(ab, karar(), KARAR_METNI);
    await yazBelge(ab, kanun("6102", { ad: "Türk Ticaret Kanunu", kimlik: "mevzuat_gov:kanun.5.6102" }), KANUN_METNI);
    await DB.prepare("UPDATE belge SET indeks_durumu = 'tamam' WHERE kimlik = 'tr://kanun/6102'").run();
    const parcaSayisi = (await DB.prepare("SELECT COUNT(*) AS n FROM parca").first<{ n: number }>())!.n;
    expect(parcaSayisi).toBeGreaterThan(3);
    // Soğuk: 5 künye; tekrar eden `corpus_id` (INSERT OR IGNORE) sayıyı artırmaz.
    for (let i = 1; i <= 5; i++) await SOGUK.prepare(SOGUK_EKLE).bind(...sogukKunye(i)).run();
    await SOGUK.prepare(SOGUK_EKLE).bind(...sogukKunye(3)).run();
    // İş durumu satırları (yazıcıların biçimi); izin listesi dışı bir alan ve belge metni SIZMAMALI.
    await durumYaz(ICE_AKTARMA_DURUM_ADI, { durum: "tamam", dosya: 30, grup: 120, satir: 1000, kunye: 900, atlanan_kimliksiz: 1, atlanan_kaynak_uyumsuz: 0, atlanan_metinsiz: 2, atlanan_cok_buyuk: 0, sicak: 22, sicak_atlandi: 0, sicak_hata: 0, metin: "GİZLİ KARAR METNİ", son: "korpus:aym:1" });
    await durumYaz(TOHUM_DURUM_ADI, { durum: "tamam", kaynaklar: "deniz1923", deniz1923_belge: 1140, mvdelibas_belge: 0 }, "2026-12-21T05:00:00.000+03:00");
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-20" });
    await durumYaz(TAKIP_SON_OZET_ADI, { zaman: "2026-12-21T01:00:00.000Z", gun_ilk: "2026-12-20", gun_son: "2026-12-20", istek: 12, guncellenen: 3, tazelenen: 2, bekleyen: 2, uyarilar: { takip_ogen_atlandi: 1, "takip_aday_kesildi:2026-12-19=4": 4 } });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [{ id: "a", ad: "METİN" }, { id: "b" }] });
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { a: { n: 1, gece: "2026-12-20" }, b: { n: 2, gece: "2026-12-20" } }, atlanan: ["x"], bulunamayan: [{ id: "y", gun: "2026-12-19" }], kesilen: [], gunler_yok: ["2026-12-18", "2026-12-17"] });
    await durumYaz(GECE_IMLECI_ADI, { rowid: 42 });
    await durumYaz(GECE_HATALARI_ADI, { sayac: { "tr://kanun/1": 1, "tr://kanun/2": 2, "tr://kanun/3": 3 }, atlanan: ["tr://kanun/3"] });
    // Kota: akış ve stok kalemleri.
    await kotaAyir(DB, "vektor_saklanan", 1000, SAAT);
    await kotaAyir(DB, "d1_yazilan_satir", 5000, SAAT);
    await kotaAyir(DB, "r2_bayt", 2 ** 20, SAAT);

    const istekOncesi = ortam.istekler.length;
    const zarf = await arsivZarfi(ab);
    expect(ortam.istekler.length).toBe(istekOncesi); // kaynak çağrısı yok

    const oge = arsivOgesi(zarf)!;
    expect(oge).toBeDefined();
    expect(zarf.sonuclar.at(-1)).toBe(oge); // kaynakların ardından (manifest sırası bozulmaz)
    expect(oge).toMatchObject({ tip: "saglik", kaynak: "arsiv", saglik: "saglikli", son_kanarya: null, canli_toplam: null, payda_notu: ARSIV_PAYDA_NOTU });
    // `d1_yazilan_satir`ı `belgeYaz`'ın kendi yazımları da artırır: tam değeri sayaç tablosundan oku (kota.ts dışı SQL yalnız TESTTE).
    const d1Yazilan = (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_yazilan_satir'").first<{ kullanilan: number }>())!.kullanilan;
    expect(d1Yazilan).toBeGreaterThanOrEqual(5000);
    // `d1_okunan_satir`: aracın kendi `COUNT(*) FROM parca` okuması bu kalemden ayrılır ve gerçek `rows_read` ile uzlaştırılır (son inceleme R1 I-1); kota bölümü uzlaştırmadan SONRA okunur.
    const d1Okunan = (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>())!.kullanilan;
    expect(d1Okunan).toBeGreaterThanOrEqual(parcaSayisi); // sayım en az parça sayısı kadar satır okur
    expect(d1Okunan).toBeLessThan(300_000); // tahmin (300 bin) kalmadı: gerçek ölçüyle uzlaştırıldı
    expect(oge.arsiv).toEqual({
      sicak_parca: parcaSayisi,
      soguk_kunye: 5,
      vektor_bekleyen: 2,
      dlq: 7,
      gece_vektor: { imlec: 42, hata_sayaci: 3, atlanan: 1 },
      ice_aktarma: { durum: "tamam", dosya: 30, grup: 120, satir: 1000, kunye: 900, atlanan_kimliksiz: 1, atlanan_kaynak_uyumsuz: 0, atlanan_metinsiz: 2, atlanan_cok_buyuk: 0, sicak: 22, sicak_atlandi: 0, sicak_hata: 0, guncelleme: "2026-12-21T04:00:00.000+03:00" },
      tohum: { durum: "tamam", kaynaklar: "deniz1923", deniz1923_belge: 1140, mvdelibas_belge: 0, guncelleme: "2026-12-21T05:00:00.000+03:00" },
      takip: {
        son_gun: "2026-12-20",
        son_ozet: { zaman: "2026-12-21T01:00:00.000Z", gun_ilk: "2026-12-20", gun_son: "2026-12-20", istek: 12, guncellenen: 3, tazelenen: 2, bekleyen: 2, uyarilar: { takip_ogen_atlandi: 1, "takip_aday_kesildi:2026-12-19=4": 4 } },
        bekleyen: 2,
        hatalar: { sayac: 2, atlanan: 1, bulunamayan: 1, kesilen: 0 },
        gunler_yok: ["2026-12-18", "2026-12-17"],
      },
      kota: {
        vektor_saklanan: { kullanilan: 1000, tavan: VEKTOR_TAVANI },
        d1_yazilan_satir: { kullanilan: d1Yazilan, tavan: D1_YAZMA_TAVANI_AYLIK },
        vektor_sorgu_gunluk: { kullanilan: 0, tavan: VEKTOR_SORGU_TAVANI_GUNLUK },
        r2_bayt: { kullanilan: 2 ** 20, tavan: R2_BAYT_TAVANI },
        d1_okunan_satir: { kullanilan: d1Okunan, tavan: D1_OKUMA_TAVANI_AYLIK },
        gomme_parca_aylik: { kullanilan: 0, tavan: GOMME_PARCA_TAVANI_AYLIK }, // son inceleme R1 M-1: gömme çağrısı yok (belgeYaz gömmez)
      },
    });
    expect(ArsivSagligi.safeParse(oge.arsiv).success).toBe(true);
    // Sızıntı yok: izin listesi dışı alan, belge metni ve kimlik listeleri çıktıda geçmez.
    const metin = JSON.stringify(zarf);
    for (const yasak of ["GİZLİ KARAR METNİ", "METİN", "korpus:aym:1", "tr://kanun/3"]) expect(metin, yasak).not.toContain(yasak);

    // Zarf: kaynaklar_durumu'nda arşiv tamam; geride kalan takip ve ölü iletiler uyarıdır; D1 okunan satır kalemi kota bölümünde GÖRÜNÜR (artık "kalem yok" notu düşmez).
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "arsiv")).toEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: null });
    expect(zarf.uyari).toEqual(["takip_geride:2026-12-20", "arsiv_olu_ileti:7"]);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(zarf.toplam).toBe(zarf.sonuclar.length);
    expect(zarf.sorgu_yorumu?.notlar.some((n) => n.startsWith("d1_okunan_satir: kota kalemi yok"))).toBe(false);
    expect(Object.keys(oge.arsiv!.kota!)).toEqual([...KOTA_KALEMLERI]);
    expect(Object.keys(oge.arsiv!.kota!)).toContain("d1_okunan_satir");
  });

  /** Uyarının başladığı miktar: yazma sayacında 45 milyonun üstündeki gündelik payın %80'i, öbürlerinde tavanınki. */
  const esik = (kalem: KotaKalemi, tavan: number): number => (kalem === "d1_yazilan_satir" ? 46_600_000 : Math.ceil((tavan * 80) / 100));

  test("kota_uyarisi: tavanın %80'ine ulaşan kalem kota_yuzde_80, dolan kalem kota_dolu (caveat) alır; sınırın altı uyarı vermez", async () => {
    const yuzde80 = (tavan: number): number => Math.ceil((tavan * 80) / 100);
    await duzgunArsiv();
    await kotaKoy("vektor_saklanan", yuzde80(VEKTOR_TAVANI)); // tam %80 → uyarı
    await kotaKoy("d1_yazilan_satir", esik("d1_yazilan_satir", D1_YAZMA_TAVANI_AYLIK));
    await kotaKoy("vektor_sorgu_gunluk", yuzde80(VEKTOR_SORGU_TAVANI_GUNLUK) - 1); // bir birim altı → uyarı yok
    await kotaKoy("r2_bayt", yuzde80(R2_BAYT_TAVANI) - 1); // bir bayt altı → uyarı yok
    const zarf = await arsivZarfi(sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })) }));

    expect(zarf.uyari).toEqual([`${KOTA_UYARI_ONEKI}vektor_saklanan`, `${KOTA_UYARI_ONEKI}d1_yazilan_satir`]); // KOTA_KALEMLERI sırası
    expect(arsivOgesi(zarf)!.arsiv!.kota).toMatchObject({ vektor_saklanan: { kullanilan: yuzde80(VEKTOR_TAVANI), tavan: VEKTOR_TAVANI }, d1_yazilan_satir: { kullanilan: 46_600_000, tavan: D1_YAZMA_TAVANI_AYLIK } });
    // Kota uyarısı operasyon bilgisidir: sonuçlar doğrudur, caveat DEĞİL (`kaynak_saglik` her çağrıda caveat vermez).
    expect(zarf.agent_action_hint).toBe("auto_proceed");
    expect(ajanIpucu(zarf)).toBe("auto_proceed");
    expect(zarf.sorgu_yorumu?.notlar.some((n) => n.startsWith("kota_yuzde_80:") && n.includes("vektor_saklanan") && n.includes("d1_yazilan_satir") && !n.includes("r2_bayt"))).toBe(true);
    expect(BILINEN_UYARI_ONEKLERI).toEqual(expect.arrayContaining([KOTA_UYARI_ONEKI, KOTA_DOLU_ONEKI]));

    // Dolan kalem ayrı ve caveat'lı uyarıdır: %80 ile aynı ad altında kalsaydı arşivin yazmayı bıraktığı görünmezdi.
    await kotaKoy("d1_yazilan_satir", D1_YAZMA_TAVANI_AYLIK);
    const dolu = await arsivZarfi(sahteBaglam());
    expect(dolu.uyari).toEqual([`${KOTA_UYARI_ONEKI}vektor_saklanan`, `${KOTA_DOLU_ONEKI}d1_yazilan_satir`]);
    expect(dolu.agent_action_hint).toBe("proceed_with_caveat");
    expect(dolu.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["kota_dolu: d1_yazilan_satir: arşive yeni belge girmez, gece takibi ilerlemez; ayın 18'inde yenilenir.", expect.stringMatching(/^kota_yuzde_80: vektor_saklanan %80 \(kalan [\d.]+, sıfırlanmaz\)$/)]));
    expect(dolu.sorgu_yorumu.notlar.join()).not.toContain("olağan");

    // Her kalem tek tek: tam eşik uyarır, bir altı uyarmaz.
    // `d1_okunan_satir`: aracın kendi sayım okuması da bu kalemi artırır (gerçek `rows_read`); "bir altı" için sayımın payı kadar (1 000 satır) boşluk bırakılır.
    for (const [kalem, tavan] of [["vektor_saklanan", VEKTOR_TAVANI], ["d1_yazilan_satir", D1_YAZMA_TAVANI_AYLIK], ["vektor_sorgu_gunluk", VEKTOR_SORGU_TAVANI_GUNLUK], ["r2_bayt", R2_BAYT_TAVANI], ["d1_okunan_satir", D1_OKUMA_TAVANI_AYLIK], ["gomme_parca_aylik", GOMME_PARCA_TAVANI_AYLIK]] as [KotaKalemi, number][]) {
      const altinda = kalem === "d1_okunan_satir" ? 1_000 : 1;
      for (const [miktar, beklenen] of [[esik(kalem, tavan) - altinda, false], [esik(kalem, tavan), true]] as const) {
        await temizle();
        await kotaAyir(DB, kalem, miktar, SAAT);
        const z = await arsivZarfi(sahteBaglam());
        expect(z.uyari.includes(`${KOTA_UYARI_ONEKI}${kalem}`), `${kalem} ${miktar}`).toBe(beklenen);
      }
    }
  });

  test("aylık D1 yazma tavanı 47 milyon görünür; uyarı toplu yüklemenin 45 milyonluk alt tavanından sonraki payın %80'inde (46,6 milyon) başlar, arada yalnız not vardır", async () => {
    for (const [kullanilan, uyari, olagan] of [[37_600_000, false, false], [44_999_999, false, false], [45_000_000, false, true], [46_599_999, false, true], [46_600_000, true, false]] as const) {
      await temizle();
      await kotaAyir(DB, "d1_yazilan_satir", kullanilan, SAAT);
      const z = await arsivZarfi(sahteBaglam());
      expect(arsivOgesi(z)!.arsiv!.kota!.d1_yazilan_satir, String(kullanilan)).toEqual({ kullanilan, tavan: 47_000_000 });
      expect(z.uyari.includes(`${KOTA_UYARI_ONEKI}d1_yazilan_satir`), String(kullanilan)).toBe(uyari);
      expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("d1_yazilan_satir %") && n.includes("bilerek durdurulur")), String(kullanilan)).toBe(olagan);
      expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("kota_yuzde_80: d1_yazilan_satir gündelik payı %80 (kalan 400.000, ")), String(kullanilan)).toBe(uyari);
    }
  });

  test("hepsi_saglikliysa: alan yazılmadan yalnız arşiv ögesi ve not döner; etkin olmayan kaynaklar sayılmaz", async () => {
    ortam.yanitlayici = (i) => ARAMA(5, i.kaynak);
    await butunBekcileriHazirla(ortam);
    await kanaryalariCalistir();
    const zarf = await kaynakSaglikZarfi({ env, manifestler, saat: sabit, arsiv: await duzgunArsiv() }, {});
    expect(zarf).toMatchObject({ durum: "sonuc_var", kaynak: "arsiv", toplam: 1, uyari: [], agent_action_hint: "auto_proceed" });
    expect(zarf.sonuclar.map((s) => (s as SaglikSonucu).kaynak)).toEqual(["arsiv"]);
    expect(zarf.sorgu_yorumu.notlar).toContain('5 etkin kaynağın 5 tanesi sağlıklı; hepsi için kaynak="hepsi"');

    const taslaklar = await kaynakSaglikZarfi({ env, manifestler: kaynaksizManifestler(), saat: sabit, arsiv: sahteBaglam() }, {});
    expect(taslaklar.sonuclar.map((s) => (s as SaglikSonucu).kaynak)).toEqual(["arsiv"]);
    expect(taslaklar.sorgu_yorumu.notlar).toContain("etkin olmayan kaynak: 5 (sorunlu sayılmaz)");
  });

  test("tek_kaynak: bir kaynak sorulunca arşiv hiç okunmaz (sicak_parca sayımı kota harcar); kaynak=\"arsiv\" yalnız arşiv ögesini verir ve bekçiye sormaz", async () => {
    await duzgunArsiv();
    const sqller: string[] = [];
    const izlenen = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (sqller.push(sql), hedef.prepare(sql));
        const v = Reflect.get(hedef, ad, hedef) as unknown;
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(hedef) : v;
      },
    });
    const ab = sahteBaglam({ env: Object.create(env, { ARSIV_SICAK: { value: izlenen, enumerable: true } }) as Env });
    const durumSorulan: string[] = [];
    const bekci = (kova: string) => ({ cagir: () => Promise.reject(new Error("çağrılmamalı")), durum: async () => (durumSorulan.push(kova), { devre: "kapali" as const, son_kanarya: {} }) });

    const aym = await kaynakSaglikZarfi({ env, manifestler, saat: sabit, arsiv: ab, bekci }, { kaynak: "aym" });
    expect(aym.sonuclar.map((s) => (s as SaglikSonucu).kaynak)).toEqual(["aym"]);
    expect(sqller).toEqual([]);
    expect(durumSorulan).toEqual(["aym"]);

    const arsiv = await kaynakSaglikZarfi({ env, manifestler, saat: sabit, arsiv: ab, bekci }, { kaynak: "arsiv" });
    expect(arsiv).toMatchObject({ durum: "sonuc_var", kaynak: "arsiv", toplam: 1, sorgu: { kaynak: "arsiv" }, uyari: [] });
    await kotaKoy("d1_okunan_satir", 0); // ilk okumanın harcaması ikincisinde görünmesin
    saglikSayimlariniBosalt();
    expect(arsiv.sonuclar[0]).toEqual(arsivOgesi(await arsivZarfi(ab)));
    expect(sqller.some((m) => /FROM parca\b/.test(m))).toBe(true);
    expect(durumSorulan).toEqual(["aym"]);

    await expect(kaynakSaglikZarfi({ env, manifestler, saat: sabit, arsiv: ab, bekci }, { kaynak: "yok" })).rejects.toThrow("geçerli değerler: hepsi, arsiv, aym, bedesten,");
  });

  test("arsiv_kapaliyken_bolum_yok: arşiv dikişi null ya da D1 bağlaması yoksa ne öge, ne uyarı, ne not, ne kaynaklar_durumu girdisi", async () => {
    const kapali = await arsivZarfi(null);
    expect(arsivOgesi(kapali)).toBeUndefined();
    expect(kapali.kaynaklar_durumu.some((k) => k.kaynak === "arsiv")).toBe(false);
    expect(kapali.uyari).toEqual([]);
    expect(JSON.stringify(kapali)).not.toContain('"arsiv"');
    expect(kapali.sonuclar.every((s) => (s as SaglikSonucu).arsiv === undefined)).toBe(true);

    // Dikiş verilmedi ve `env`de ARSIV_SICAK yok: arşiv kapalı sayılır (`arsivAl`).
    const bagsiz = Object.create(env, { ARSIV_SICAK: { value: undefined, enumerable: true } }) as typeof env;
    const z2 = await kaynakSaglikZarfi({ env: bagsiz, manifestler: kaynaksizManifestler(), saat: sabit }, HEPSI);
    expect(arsivOgesi(z2)).toBeUndefined();
    expect(z2.kaynaklar_durumu.some((k) => k.kaynak === "arsiv")).toBe(false);
  });

  test("kaynak_istegi_yapilmaz: arşiv açıkken kaynağa, Hugging Face'e, gömmeye ve Vectorize'a hiç gidilmez (yalnız iç durum okunur)", async () => {
    await butunBekcileriHazirla(ortam); // bekçiler kurulu ve ETKİN: kaynak çağrısı olsaydı `ortam.istekler`e düşerdi
    const ab = sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 1, backlogBytes: 1 })) });
    let hfCagrisi = 0;
    ab.hf = async () => {
      hfCagrisi++;
      throw new Error("testte_ag_yok");
    };
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    const gomulen = ab.gomulenler.length;
    const upsert = ab.depo.upsertBoyutlari.length;

    const zarf = await arsivZarfi(ab, manifestler);
    expect(arsivOgesi(zarf)).toBeDefined();
    expect(zarf.sonuclar.length).toBe(6); // 5 kaynak + arşiv
    expect(ortam.istekler).toEqual([]); // kaynak adaptörü / işçi hiç çağrılmadı (ortamiBitir ayrıca global fetch'i denetler)
    expect(hfCagrisi).toBe(0);
    expect(ab.gomulenler.length).toBe(gomulen);
    expect(ab.depo.sorgular).toEqual([]);
    expect(ab.depo.upsertBoyutlari.length).toBe(upsert);
    expect(ab.depo.silinenler).toEqual([]);
  });

  test("dlq: bağlama yok, metrics hatası ve geçersiz yanıt null + not olur (uydurma 0 yok); gerçek 0 ise 0'dır", async () => {
    const dlqOku = async (e: Env) => {
      const z = await arsivZarfi(sahteBaglam({ env: e }));
      return { dlq: arsivOgesi(z)!.arsiv!.dlq, notlar: z.sorgu_yorumu!.notlar, saglik: arsivOgesi(z)!.saglik, hint: z.agent_action_hint };
    };
    const yok = await dlqOku(dlqliEnv(undefined));
    expect(yok.dlq).toBeNull();
    expect(yok.notlar).toContain("dlq_sayisi_okunamadi: baglama_yok");
    expect(yok.saglik).toBe("saglikli"); // DLQ sayısı yardımcı bilgidir: okunamaması arşivi "bozuk" yapmaz
    // Bağlama `null` (yanlış yapılandırma) ya da `metrics` işlevi yok: araç düşmez.
    for (const bozukBaglama of [null, {}, { metrics: 5 }]) {
      const g = await dlqOku(Object.create(env, { ARSIV_KUYRUK_OLU: { value: bozukBaglama, enumerable: true } }) as Env);
      expect(g.dlq, JSON.stringify(bozukBaglama)).toBeNull();
      expect(g.notlar.some((n) => n.startsWith("dlq_sayisi_okunamadi: ")), JSON.stringify(bozukBaglama)).toBe(true);
    }

    const hatali = await dlqOku(dlqliEnv(async () => Promise.reject(new Error("kuyruk_api_hatasi"))));
    expect(hatali.dlq).toBeNull();
    expect(hatali.notlar).toContain("dlq_sayisi_okunamadi: okunamadi");
    expect(JSON.stringify(hatali.notlar)).not.toContain("kuyruk_api_hatasi"); // hata iletisi yazılmaz

    for (const bozuk of [undefined, null, {}, { backlogCount: -1 }, { backlogCount: 1.5 }, { backlogCount: "7" }, { backlogCount: Number.NaN }]) {
      const g = await dlqOku(dlqliEnv(async () => bozuk));
      expect(g.dlq, JSON.stringify(bozuk)).toBeNull();
      expect(g.notlar, JSON.stringify(bozuk)).toContain("dlq_sayisi_okunamadi: gecersiz_yanit");
    }

    const sifir = await dlqOku(dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })));
    expect(sifir.dlq).toBe(0);
    expect(sifir.notlar.some((n) => n.startsWith("dlq_sayisi_okunamadi"))).toBe(false);
  });

  test("D1 okuması düşerse: öge bozuk, düşen alan null + not, kalan alanlar okunur; arsiv_kolu_hata/beklenmeyen caveat ve kaynaklar_durumu erisilemedi", async () => {
    await yazBelge(sahteBaglam(), kanun("6098"), KANUN_METNI);
    const { db, vurulan } = hataliDb(DB, /FROM parca/);
    const zarf = await arsivZarfi(sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 2, backlogBytes: 0 }), baglamEnv(db)) }));
    expect(vurulan.sayi).toBeGreaterThan(0);

    const oge = arsivOgesi(zarf)!;
    expect(oge.saglik).toBe("bozuk");
    expect(oge.arsiv).toMatchObject({ sicak_parca: null, vektor_bekleyen: 1, dlq: 2, soguk_kunye: 0 });
    expect(oge.arsiv!.kota).not.toBeNull();
    expect(zarf.sorgu_yorumu!.notlar).toContain("arsiv_okunamadi: sicak_parca");
    expect(zarf.uyari).toContain("arsiv_kolu_hata/beklenmeyen");
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "arsiv")).toEqual({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi", toplam: null });
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(JSON.stringify(zarf)).not.toContain("sahte_d1_hatasi"); // hata iletisi yazılmaz

    // Her okuma düşse bile araç düşmez: kota, is_durumu, soğuk sayım ve parça hepsi null.
    const { db: tum } = hataliDb(DB, /FROM (parca|belge|kota|is_durumu)/);
    const { db: sogukHatali } = hataliDb(SOGUK, /FROM kunye/);
    const z2 = await arsivZarfi(sahteBaglam({ env: dlqliEnv(undefined, Object.create(baglamEnv(tum), { ARSIV_SOGUK: { value: sogukHatali, enumerable: true } }) as Env) }));
    expect(arsivOgesi(z2)!.saglik).toBe("bozuk");
    expect(arsivOgesi(z2)!.arsiv).toEqual({ sicak_parca: null, soguk_kunye: null, vektor_bekleyen: null, dlq: null, gece_vektor: null, ice_aktarma: null, tohum: null, takip: null, kota: null });
    expect(z2.sorgu_yorumu!.notlar).toContain("arsiv_okunamadi: sicak_parca, soguk_kunye, vektor_bekleyen, is_durumu, kota");
  });

  test("bozuk ya da beklenmedik is_durumu satırları: o alan null olur, araç düşmez, izin listesi dışı değerler (iç içe nesne, uzun metin) atılır", async () => {
    await durumYaz(ICE_AKTARMA_DURUM_ADI, "{bozuk json");
    await durumYaz(TOHUM_DURUM_ADI, { durum: "calisiyor", kaynak: "deniz1923", parti: 3, toplam_parti: 10, ic: { x: 1 }, uzun: "u".repeat(5000), bilinmeyen: 5 });
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "dün" });
    await durumYaz(TAKIP_SON_OZET_ADI, { zaman: 5, istek: -1, uyarilar: { iyi: 2, kotu: "x", negatif: -3 } });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: "değil" });
    await durumYaz(TAKIP_HATALAR_ADI, [1, 2]);
    await durumYaz(GECE_IMLECI_ADI, { rowid: "x" });
    await durumYaz(GECE_HATALARI_ADI, "null");
    const zarf = await arsivZarfi(sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })) }));
    const a = arsivOgesi(zarf)!.arsiv!;
    expect(zarf.durum).toBe("sonuc_var");
    expect(a.ice_aktarma).toBeNull();
    expect(a.tohum).toEqual({ durum: "calisiyor", kaynak: "deniz1923", parti: 3, toplam_parti: 10, guncelleme: "2026-12-21T04:00:00.000+03:00" });
    expect(a.takip).toEqual({
      son_gun: null,
      son_ozet: { zaman: null, gun_ilk: null, gun_son: null, istek: null, guncellenen: null, tazelenen: null, bekleyen: null, uyarilar: { iyi: 2 } },
      bekleyen: null,
      hatalar: null,
      gunler_yok: [],
    });
    expect(a.gece_vektor).toEqual({ imlec: null, hata_sayaci: 0, atlanan: 0 });
    expect(ArsivSagligi.safeParse(a).success).toBe(true);
    // "Satır var ama bozuk" ile "kayıt yok" ayrılır: bozuk satırlar nota düşer (alan adı = is_durumu satır adı; sırasının anlamı yok), kayıt yokluğu düşmez.
    // `takip:hatalar` bir dizi, `gece_vektor_hatalari` JSON `null`: nesne olmayan değer de bozuk satırdır. Geçerli satır (tohum) nota girmez; günü biçimsiz `takip:son_gun` girer: takibin geride olup olmadığı ondan okunur.
    const okunamadi = zarf.sorgu_yorumu!.notlar.filter((n) => n.startsWith("arsiv_okunamadi: ")).map((n) => n.slice("arsiv_okunamadi: ".length).split(", ").sort());
    expect(okunamadi).toEqual([["is_durumu:gece_vektor_hatalari", "is_durumu:korpus_ice_aktarma", "is_durumu:takip:hatalar", "is_durumu:takip:son_gun"]]);
    expect(arsivOgesi(zarf)!.saglik).toBe("saglikli"); // okuma başarılı, bozulma veridedir: öge bozuk olmaz, nota düşer
  });

  // M-3 (Task 13 incelemesi): kota API'si negatif/kesirli/metin değer ÜRETEMEZ; yalnız elle SQL ya da bozulma. Yine de bir kalem bozuksa bütün araç (kaynakların sağlığı dahil) düşmemelidir.
  test("bozuk kota satırı aracı düşürmez: yalnız o kalem null + not; diğer kalemler, kaynakların sağlık sonuçları ve ögenin sağlığı aynen döner", async () => {
    await butunBekcileriHazirla(ortam);
    const ab = () => sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })) });
    await kotaAyir(DB, "vektor_saklanan", 1000, SAAT);
    await kotaAyir(DB, "d1_yazilan_satir", D1_YAZMA_TAVANI_AYLIK, SAAT); // sağlam kalem, dolu → uyarı
    await kotaAyir(DB, "vektor_sorgu_gunluk", 1, SAAT);
    await kotaAyir(DB, "r2_bayt", 1, SAAT);
    const temiz = await arsivZarfi(ab(), manifestler);
    expect(arsivOgesi(temiz)!.arsiv!.kota).toEqual({
      vektor_saklanan: { kullanilan: 1000, tavan: VEKTOR_TAVANI },
      d1_yazilan_satir: { kullanilan: D1_YAZMA_TAVANI_AYLIK, tavan: D1_YAZMA_TAVANI_AYLIK },
      vektor_sorgu_gunluk: { kullanilan: 1, tavan: VEKTOR_SORGU_TAVANI_GUNLUK },
      r2_bayt: { kullanilan: 1, tavan: R2_BAYT_TAVANI },
      d1_okunan_satir: { kullanilan: expect.any(Number), tavan: D1_OKUMA_TAVANI_AYLIK },
      gomme_parca_aylik: { kullanilan: 0, tavan: GOMME_PARCA_TAVANI_AYLIK },
    });
    const kaynaklar = temiz.sonuclar.slice(0, -1);
    expect(kaynaklar.map((s) => (s as SaglikSonucu).kaynak).sort()).toEqual(TUMU);

    for (const bozukDeger of [-5, 1.5, "abc"]) {
      await DB.prepare("UPDATE kota SET kullanilan = ?1 WHERE kalem IN ('vektor_sorgu_gunluk', 'r2_bayt')").bind(bozukDeger).run();
      const zarf = await arsivZarfi(ab(), manifestler); // fırlatmamalı
      const etiket = String(bozukDeger);
      const oge = arsivOgesi(zarf)!;
      expect(zarf.durum, etiket).toBe("sonuc_var");
      expect(zarf.sonuclar.slice(0, -1), etiket).toEqual(kaynaklar); // kaynakların sağlık sonuçları aynen döner
      expect(oge.arsiv!.kota, etiket).toEqual({
        vektor_saklanan: { kullanilan: 1000, tavan: VEKTOR_TAVANI },
        d1_yazilan_satir: { kullanilan: D1_YAZMA_TAVANI_AYLIK, tavan: D1_YAZMA_TAVANI_AYLIK },
        vektor_sorgu_gunluk: null,
        r2_bayt: null,
        d1_okunan_satir: { kullanilan: expect.any(Number), tavan: D1_OKUMA_TAVANI_AYLIK },
        gomme_parca_aylik: { kullanilan: 0, tavan: GOMME_PARCA_TAVANI_AYLIK },
      });
      expect(ArsivSagligi.safeParse(oge.arsiv).success, etiket).toBe(true);
      expect(zarf.sorgu_yorumu!.notlar.filter((n) => n.startsWith("arsiv_okunamadi")), etiket).toEqual(["arsiv_okunamadi: kota:vektor_sorgu_gunluk, kota:r2_bayt"]);
      expect(oge.saglik, etiket).toBe("saglikli"); // okuma başarılı, bozulma veridedir
      expect(zarf.uyari, etiket).toEqual(temiz.uyari); // sağlam kalemin uyarısı aynen kalır (kanarya_yok dahil); bozuk kalemler uyarı üretmez
      expect(kotaUyarilari(zarf), etiket).toEqual([`${KOTA_DOLU_ONEKI}d1_yazilan_satir`]);
      // Sağlam alanlar etkilenmez.
      expect(oge.arsiv).toMatchObject({ sicak_parca: 0, soguk_kunye: 0, vektor_bekleyen: 0, dlq: 0 });
    }
  });

  // Son inceleme R1 I-1: `COUNT(*) FROM parca` sıcak parça sayısı kadar satır okur; bu okuma `d1_okunan_satir` kotasından AYRILIR. Sayaç doluysa sayım YAPILMAZ: alan null, nedeni notta; araç düşmez,
  // öge bozuk olmaz (D1 okuması düşmedi; kota dolu), kota bölümü yine görünür.
  test("okuma kotası doluysa sicak_parca sayımı atlanır: alan null + not, öge bozuk değil, sayım SQL'i hiç gönderilmez, kota bölümü görünür", async () => {
    await yazBelge(sahteBaglam(), kanun("6098"), KANUN_METNI);
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind("2027-01-18T00:00:00.000Z", D1_OKUMA_TAVANI_AYLIK).run();
    const sqller: string[] = [];
    const izli = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare")
          return (m: string) => {
            sqller.push(m);
            return hedef.prepare(m);
          };
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const zarf = await arsivZarfi(sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 }), baglamEnv(izli)) }));
    const oge = arsivOgesi(zarf)!;
    expect(oge.arsiv!.sicak_parca).toBeNull();
    expect(oge.arsiv).toMatchObject({ vektor_bekleyen: 1, dlq: 0 }); // diğer alanlar okunur
    expect(oge.saglik).toBe("saglikli");
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "arsiv")).toEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: null });
    expect(zarf.sorgu_yorumu!.notlar).toContain(SICAK_PARCA_ATLANDI_NOTU);
    expect(zarf.sorgu_yorumu!.notlar.filter((n) => n.startsWith("arsiv_okunamadi"))).toEqual([]); // okuma düşmedi: "okunamadı" değil
    expect(sqller.some((m) => /FROM parca\b/.test(m) && /COUNT/.test(m))).toBe(false);
    expect(oge.arsiv!.kota!.d1_okunan_satir).toEqual({ kullanilan: D1_OKUMA_TAVANI_AYLIK, tavan: D1_OKUMA_TAVANI_AYLIK });
    expect(zarf.uyari).toEqual([`${KOTA_DOLU_ONEKI}d1_okunan_satir`]); // sayılamayan arşive «boş» denmez
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(ArsivSagligi.safeParse(oge.arsiv).success).toBe(true);
  });

  test("her sicak_parca sayımı gerçek rows_read kadar kota harcar; ardışık sayımlar birikir ve tahmin (300 bin) birikmez", async () => {
    await yazBelge(sahteBaglam(), kanun("6098"), KANUN_METNI);
    const okunan = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<{ kullanilan: number }>())?.kullanilan ?? 0;
    expect(await okunan()).toBe(0);
    await arsivSagligiOku(sahteBaglam());
    const bir = await okunan();
    expect(bir).toBeGreaterThan(0);
    saglikSayimlariniBosalt();
    await arsivSagligiOku(sahteBaglam());
    expect(await okunan()).toBe(2 * bir);
    expect(2 * bir).toBeLessThan(300_000);
  });

  test("hiç iş durumu satırı yoksa takip, gece, ice_aktarma ve tohum null'dır (kayıt yok); sayaçlar 0'dır", async () => {
    const zarf = await arsivZarfi(sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })) }));
    expect(arsivOgesi(zarf)!.arsiv).toEqual({
      sicak_parca: 0,
      soguk_kunye: 0,
      vektor_bekleyen: 0,
      dlq: 0,
      gece_vektor: null,
      ice_aktarma: null,
      tohum: null,
      takip: null,
      kota: {
        vektor_saklanan: { kullanilan: 0, tavan: VEKTOR_TAVANI },
        d1_yazilan_satir: { kullanilan: 0, tavan: D1_YAZMA_TAVANI_AYLIK },
        vektor_sorgu_gunluk: { kullanilan: 0, tavan: VEKTOR_SORGU_TAVANI_GUNLUK },
        r2_bayt: { kullanilan: 0, tavan: R2_BAYT_TAVANI },
        d1_okunan_satir: { kullanilan: expect.any(Number), tavan: D1_OKUMA_TAVANI_AYLIK }, // boş tablonun sayımı da (birkaç) satır okur
        gomme_parca_aylik: { kullanilan: 0, tavan: GOMME_PARCA_TAVANI_AYLIK },
      },
    });
    expect(zarf.sorgu_yorumu!.notlar.filter((n) => n.startsWith("arsiv_okunamadi"))).toEqual([]); // kayıt yokluğu okuma hatası değildir
  });

  test("asılı okuma zaman aşımına uğrar: alan null, öge bozuk, sebep zaman_asimi; asılı DLQ çağrısı not olur (araç asılmaz)", async () => {
    const asili = new Promise<never>(() => {});
    // Sınır yalnız asılı çağrıyı kesmeli: 30 ms, yüklü makinede gerçek D1 okumalarını da kesip öğeyi `bozuk` yapıyordu.
    const SINIR_MS = 1_000;
    // DLQ `metrics()` hiç dönmez.
    const dlqAsili = await arsivSagligiOku(sahteBaglam({ env: dlqliEnv(() => asili) }), SINIR_MS);
    expect(dlqAsili.arsiv.dlq).toBeNull();
    expect(dlqAsili.notlar).toContain("dlq_sayisi_okunamadi: zaman_asimi");
    expect(dlqAsili.saglik).toBe("saglikli"); // yardımcı bilgi: öğeyi bozuk yapmaz

    // Sıcak D1'deki parça sayımı hiç dönmez: yalnız o alan düşer; sebep zaman_asimi (bağlantı hatası değil).
    const gercek = DB;
    const asiliDb = new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "prepare") {
          return (metin: string) => {
            const deyim = hedef.prepare(metin);
            return /FROM parca/.test(metin) ? ({ all: () => asili } as unknown as D1PreparedStatement) : deyim;
          };
        }
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const okuma = await arsivSagligiOku(sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 1, backlogBytes: 0 }), baglamEnv(asiliDb)) }), SINIR_MS);
    expect(okuma.saglik).toBe("bozuk");
    expect(okuma.okunamayan).toEqual(["sicak_parca"]);
    expect(okuma.sebep).toBe("zaman_asimi");
    expect(okuma.arsiv.sicak_parca).toBeNull();
    expect(okuma.arsiv.dlq).toBe(1);
    expect(okuma.notlar).toContain("arsiv_okunamadi: sicak_parca");
  });

  test("ad sabitleri yazıcılarla aynıdır; kota kalemleri şemayla aynıdır", () => {
    expect(IS_DURUMU_ADLARI).toEqual({
      ice_aktarma: ICE_AKTARMA_DURUM_ADI,
      tohum: TOHUM_DURUM_ADI,
      takip_son_gun: TAKIP_SON_GUN_ADI,
      takip_son_ozet: TAKIP_SON_OZET_ADI,
      takip_bekleyen: TAKIP_BEKLEYEN_ADI,
      takip_hatalar: TAKIP_HATALAR_ADI,
      gece_imleci: GECE_IMLECI_ADI,
      gece_hatalari: GECE_HATALARI_ADI,
      olu_iletiler: OLU_ILETILER_ADI,
      nobet: NOBET_ADI,
      sayim: "saglik_sayimi",
    });
    const kotaSemasi = ArsivSagligi.shape.kota.unwrap().shape;
    expect(Object.keys(kotaSemasi)).toEqual([...KOTA_KALEMLERI]);
  });

  // M-1 (Task 13 incelemesi): `soguk_kunye` 11 milyon satırlık tabloda `COUNT(*)` ile sayılsaydı her çağrı bütün tabloyu okurdu (≈ D1 dahil okuma kotasının 2.270'te biri). `MAX(rowid)` bir satır okur;
  // ama yalnız tablo YALNIZ `INSERT OR IGNORE` ile büyüdüğü sürece satır sayısına eşittir. Aşağıdaki iki test maliyeti ve bu varsayımı sabitler (varsayımın kaynak tarafı: dagitim-yapilandirma.test.ts).
  /** `prepare`a gelen SQL metinlerini kaydeder, geri kalan her şeyi gerçek D1'e iletir. */
  const sqlKaydiTut = (gercek: D1Database): { db: D1Database; sqller: string[] } => {
    const sqller: string[] = [];
    const db = new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "prepare") {
          return (metin: string) => {
            sqller.push(metin);
            return hedef.prepare(metin);
          };
        }
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    return { db, sqller };
  };
  const sogukBaglamli = (db: D1Database) => sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 }), Object.create(env, { ARSIV_SOGUK: { value: db, enumerable: true } }) as Env) });

  test("soguk_kunye MAX(rowid) ile sayılır, COUNT(*) ile değil: kunye'ye giden SQL ve D1 rows_read maliyeti sabitlenir", async () => {
    for (let i = 1; i <= 40; i++) await SOGUK.prepare(SOGUK_EKLE).bind(...sogukKunye(i)).run();
    const { db, sqller } = sqlKaydiTut(SOGUK);
    const okuma = await arsivSagligiOku(sogukBaglamli(db));
    expect(okuma.arsiv.soguk_kunye).toBe(40);

    const kunyeSql = sqller.filter((s) => /\bkunye\b/i.test(s));
    expect(kunyeSql).toHaveLength(1); // soğuk D1'e tek okuma
    expect(kunyeSql[0]).toMatch(/\bMAX\(rowid\)/i);
    expect(kunyeSql[0]).not.toMatch(/\bCOUNT\b/i);
    // Gönderilen SQL'in gerçek maliyeti: bir satır (tablo büyüse de değişmez). Karşılaştırma ölçümü: COUNT(*) tabloyu okur (ölçüm geçerli: rows_read tabloyla ölçeklenir).
    const olcum = await SOGUK.prepare(kunyeSql[0]!).all<{ n: number }>();
    expect(olcum.results[0]!.n).toBe(40);
    expect(olcum.meta.rows_read).toBeLessThanOrEqual(1);
    const sayim = await SOGUK.prepare("SELECT COUNT(*) AS n FROM kunye").all<{ n: number }>();
    expect(sayim.meta.rows_read).toBeGreaterThanOrEqual(40);
  });

  test("MAX(rowid) varsayımı: tekrar eden INSERT OR IGNORE rowid tüketmez (MAX = COUNT); OR REPLACE sayıyı şişirir, silme üst sınıra çevirir (bu yüzden kunye'ye yalnız OR IGNORE yazılabilir)", async () => {
    const olc = async () => (await SOGUK.prepare("SELECT MAX(rowid) AS en_buyuk, COUNT(*) AS satir FROM kunye").first<{ en_buyuk: number; satir: number }>())!;
    const sogukSayisi = async () => (await arsivSagligiOku(sogukBaglamli(SOGUK))).arsiv.soguk_kunye;
    for (let i = 1; i <= 5; i++) await SOGUK.prepare(SOGUK_EKLE).bind(...sogukKunye(i)).run();
    for (const i of [3, 3, 5, 1]) await SOGUK.prepare(SOGUK_EKLE).bind(...sogukKunye(i)).run(); // yok sayılan tekrarlar
    expect(await olc()).toEqual({ en_buyuk: 5, satir: 5 });
    expect(await sogukSayisi()).toBe(5);

    // Varsayımın bozulduğu iki durum: aracın sayısı doğrudan sapar (kod bunları yazmaz; kaynak taraması dagitim-yapilandirma.test.ts'te).
    await SOGUK.prepare(SOGUK_EKLE.replace("OR IGNORE", "OR REPLACE")).bind(...sogukKunye(2)).run();
    expect(await olc()).toEqual({ en_buyuk: 6, satir: 5 });
    expect(await sogukSayisi()).toBe(6); // fazla sayar
    await SOGUK.prepare("DELETE FROM kunye WHERE corpus_id = ?1").bind(sogukKunye(1)[0]).run();
    expect(await olc()).toEqual({ en_buyuk: 6, satir: 4 });
    expect(await sogukSayisi()).toBe(6); // üst sınır
  });

  test("K3 (tur 4): soğuk künye sayımı ilk okumada düşerse (uyuyan D1: hata ya da zaman aşımı) bir kez yinelenir; ikincisi de düşerse öge bozuktur", async () => {
    for (let i = 1; i <= 3; i++) await SOGUK.prepare(SOGUK_EKLE).bind(...sogukKunye(i)).run();
    const dusuk = [
      ["baglanti_kesildi", () => Promise.reject(new Error("sahte_d1_hatasi"))],
      ["zaman_asimi", () => new Promise<never>(() => undefined)],
    ] as const;
    for (const [sebep, dus] of dusuk) {
      for (const kac of [1, 2]) {
        let okuma = 0;
        const db = new Proxy(SOGUK, {
          get(hedef, ad) {
            if (ad === "prepare") return (m: string) => (/FROM kunye/.test(m) && ++okuma <= kac ? { first: dus } : hedef.prepare(m));
            const v = Reflect.get(hedef, ad, hedef);
            return typeof v === "function" ? v.bind(hedef) : v;
          },
        });
        const gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
        const o = await arsivSagligiOku(sogukBaglamli(db), 1_000);
        const dususler = gunluk.mock.calls.map(([satir]) => JSON.parse(String(satir)) as Record<string, unknown>).filter((s) => s.olay === "arsiv_saglik_yineleme");
        gunluk.mockRestore();
        expect(dususler, `${sebep} ${kac}`).toEqual([{ olay: "arsiv_saglik_yineleme", alan: "soguk_kunye", sebep: sebep === "zaman_asimi" ? "zaman_asimi" : "hata" }]); // ilk düşüş görünmez kalmasın
        expect([o.saglik, o.arsiv.soguk_kunye, o.okunamayan, o.sebep], `${sebep} ${kac}`).toEqual(kac === 1 ? ["saglikli", 3, [], null] : ["bozuk", null, ["soguk_kunye"], sebep]);
        expect(okuma).toBe(2);
      }
    }
  });

  // M-8: ajana dönen metinlerde dahili süreç adı olmaz; DLQ sayısının sınırı söylenir; `guncelleme` de diğer metinler gibi uzunluk sınırlıdır.
  test("ajana dönen notlar: dahili süreç adı yok; payda notu DLQ saklama süresini söyler; çok uzun guncelleme atılır", async () => {
    expect(SICAK_PARCA_ATLANDI_NOTU).not.toMatch(/Görev/);
    expect(ARSIV_PAYDA_NOTU).not.toMatch(/Görev/);
    expect(ARSIV_PAYDA_NOTU).toContain("d1_okunan_satir"); // kalemin neyi saydığı söylenir
    expect(ARSIV_PAYDA_NOTU).toMatch(/saklama süresi/); // DLQ iletileri süre dolunca düşer: `dlq: 0` geçmişte hata olmadığı anlamına gelmez
    expect(ARSIV_PAYDA_NOTU).not.toMatch(/kalıcı iz|günlük olayı|arsiv_kuyruk_olu_mektup/); // günlük satırı kalıcı değildir: iz D1'dedir, nedenleri notta
    expect(ARSIV_PAYDA_NOTU).toContain("gece_vektor.hata_sayaci hata sayısı değildir"); // K3 (tur 4): sayaç kuyruğa verilince artar, biten belge sonraki turda düşer
    expect(ARSIV_PAYDA_NOTU).toContain(`${GECE_DENEME_ESIGI} gece`);
    const sinir = "2026-12-21T04:00:00.000+03:00" + "0".repeat(120 - 29);
    expect(sinir).toHaveLength(120);
    await durumYaz(ICE_AKTARMA_DURUM_ADI, { durum: "tamam" }, sinir);
    await durumYaz(TOHUM_DURUM_ADI, { durum: "tamam" }, sinir + "0");
    const a = arsivOgesi(await arsivZarfi(sahteBaglam({ env: dlqliEnv(async () => ({ backlogCount: 0, backlogBytes: 0 })) })))!.arsiv!;
    expect(a.ice_aktarma).toEqual({ durum: "tamam", guncelleme: sinir }); // 120 karakter: kalır
    expect(a.tohum).toEqual({ durum: "tamam", guncelleme: null }); // 121 karakter: atılır
  });
});
