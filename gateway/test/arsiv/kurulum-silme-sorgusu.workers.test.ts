// docs/kurulum.md §D.7, 1. adım: silinecek ham kopyaların klasörlerini bulduran D1 sorgusu BELGEDEN okunur ve gerçek göçlerle kurulan yerel D1'de koşar (son inceleme 3, S3-M3).
//
// Neden: eski sorgu yalnız birincil anahtara (`tr://…`) bakıyordu. Bedesten kimliğiyle 0 satır dönüyor, aynı kararın ikinci kimliği altındaki MASKESİZ kopya kovada kalıyordu.
// Sorgunun kopyası burada TUTULMAZ: belge yeniden bozulursa test düşer. Satırları ve nesneleri üretim kodu yazar (canlı okuma: `hamYazVeKuyrukla` → `arsivKuyruguIsle`; yedek metin:
// `mevzuatGetirZarfi`; içe aktarma: `sogukSicagaAl`, tohum künyesi). D1 ve R2 yerel (Miniflare) sürümleridir; metinler sentetiktir, ağa gidilmez.

/// <reference types="vite/client" />

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import kurulumBelgesi from "../../../docs/kurulum.md?raw";
import { govYedekKoordinati, mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { BEDESTEN_KAYNAGI, BEDESTEN_KIMLIK_ONEKI, DENIZ_KAYNAK_ADI, mevzuatKunyesi } from "../../src/arsiv/ice-aktarma/mevzuat-tohum";
import { sogukSicagaAl } from "../../src/arsiv/karar-kolu";
import { arsivKuyruguIsle, hamYazVeKuyrukla } from "../../src/arsiv/kuyruk";
import type { ArsivMesaji, Tamlik } from "../../src/arsiv/tipler";
import type { Env } from "../../src/env";
import type { FederasyonBaglami } from "../../src/federasyon";
import { sha256Hex } from "../../src/ozet";
import type { Belge, CagriSonucu, Kunye, MevzuatKunye, Sonuc } from "../../src/tipler";
import aktifManifest from "../manifestler/aktif.json";
import { DB, KANUN_METNI, SAAT, kanun, karar, sahteBaglam, temizle, yazBelge, type SahteBaglam } from "./sicak-ortak";

const BOLUM = kurulumBelgesi.slice(kurulumBelgesi.indexOf("### D.7 "), kurulumBelgesi.indexOf("### D.8 "));
const BIRINCI_ADIM = BOLUM.slice(BOLUM.indexOf("**1. "), BOLUM.indexOf("**2. "));

type Satir = { kimlik: string; kaynak: string; kaynak_kolu: string; kunye_kimlik: string; es_kimlikler_json: string; ham_sha256: string };

/** 1. adımın SQL'ini belgeden alır, yer tutucunun (`<…>`) geçtiği HER yere aynı kimliği yazar (işletmecinin yaptığı gibi) ve koşar. */
async function belgeninSorgusu(kimlik: string): Promise<Satir[]> {
  const komutlar = [...BIRINCI_ADIM.matchAll(/wrangler d1 execute arsiv-sicak .*--command "([^"\n]+)"/g)].map((m) => m[1]!);
  expect(komutlar).toHaveLength(1);
  const sql = komutlar[0]!.replace(/<[\p{L}_-]+>/gu, () => kimlik);
  expect(sql).toContain(`'${kimlik}'`);
  return (await DB.prepare(sql).all<Satir>()).results;
}

const KARAR_HTML = "<p>Davacı kira alacağının tahsilini istemiştir. Mahkeme davayı kısmen kabul etmiştir.</p>";
const TR_ADRESI = "tr://yargitay/3-hukuk-dairesi/2020-100/2021-200";
const bedestenKarari = (kimlik: string, ozel: Record<string, unknown> = {}): Kunye => karar({ kaynak: "bedesten", kimlik, ...ozel });

const klasor = (kimlik: string): string => `ham/bedesten/${encodeURIComponent(kimlik)}/`;
const kovadakiler = async (onek = ""): Promise<string[]> => (await env.HAM.list({ prefix: onek })).objects.map((o) => o.key);
const ozeti = (anahtar: string): string => anahtar.slice(anahtar.lastIndexOf("/") + 1);

let ab: SahteBaglam;

async function hamBelge(html: string): Promise<Belge> {
  const bayt = new TextEncoder().encode(html);
  return { kunye: null, mime: "text/html", metin: html.replace(/<[^>]+>/g, " "), ham_sha256: await sha256Hex(bayt), ham_b64: btoa(String.fromCharCode(...bayt)), uyarilar: [] };
}

/** `is`in kuyruğa verdiği tek iletiyi üretimdeki kuyruk tüketicisine işletir (D1 satırını o yazar). */
async function kuyrukla<T>(is: (kuyruk: Queue<ArsivMesaji>) => Promise<T>): Promise<T> {
  const iletiler: ArsivMesaji[] = [];
  const sonuc = await is({ send: async (m: ArsivMesaji) => void iletiler.push(m) } as unknown as Queue<ArsivMesaji>);
  expect(iletiler).toHaveLength(1);
  const ileti = { id: "1", timestamp: SAAT, attempts: 1, body: iletiler[0], ack: vi.fn(), retry: vi.fn() };
  await arsivKuyruguIsle({ queue: "arsiv", messages: [ileti] } as unknown as MessageBatch<ArsivMesaji>, env as unknown as Env, ab);
  expect(ileti.ack).toHaveBeenCalledOnce();
  return sonuc;
}

/** Canlı okumanın üretimdeki yolu: ham kopya R2'ye, ileti kuyruğa, kuyruk tüketicisi D1'e. Ham nesnenin anahtarını döner. */
async function canliOku(kunye: Kunye | MevzuatKunye, html: string, tamlik: Tamlik = "tam"): Promise<string> {
  const belge = await hamBelge(html);
  const anahtar = await kuyrukla((ARSIV_KUYRUK) => hamYazVeKuyrukla(Object.create(env, { ARSIV_KUYRUK: { value: ARSIV_KUYRUK } }) as Env, "bedesten", kunye.kimlik, belge, { kunye, tamlik }));
  return anahtar!;
}

/** `mevzuat_getir`in yedek yolu: Bedesten künyeyi bulur ama metin vermez (404), metin mevzuat.gov.tr'den gelir. Kaynak yanıtları sahtedir; kimliği, anahtarı ve satırı üretim kodu kurar. */
async function yedektenOku(kunye: MevzuatKunye, trAdresi: string, html: string): Promise<void> {
  const koordinat = govYedekKoordinati(kunye.tur, kunye.tertip, kunye.mevzuat_no) as { kimlik: string };
  const arama = (o: Sonuc): CagriSonucu => ({ tamam: true, veri: { ogeler: [o], toplam: 1, uyarilar: [] } });
  const yanitlar: Record<string, CagriSonucu> = {
    "bedesten/mevzuat_ara": arama(kunye),
    "bedesten/mevzuat_metni": { tamam: false, sebep: "http_404" },
    "mevzuat_gov/ara": arama({ ...kunye, kaynak: "mevzuat_gov", kimlik: koordinat.kimlik }),
    "mevzuat_gov/metin": { tamam: true, veri: await hamBelge(html) },
  };
  await kuyrukla(async (ARSIV_KUYRUK) => {
    const isler: Promise<unknown>[] = [];
    const ctx: FederasyonBaglami = {
      env: { KUNYE_KV: env.KUNYE_KV, HAM: env.HAM, ARSIV_KUYRUK },
      manifestler: aktifManifest as never,
      bekci: () => ({ cagir: async (i) => yanitlar[`${i.kaynak}/${i.islem}`]!, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
      arkaPlan: (is) => void isler.push(is),
    };
    expect((await mevzuatGetirZarfi(ctx, { tr_uri: trAdresi, depth: "full" })).durum).toBe("sonuc_var");
    await Promise.all(isler);
  });
}

beforeEach(async () => {
  await temizle();
  for (const anahtar of await kovadakiler()) await env.HAM.delete(anahtar);
  ab = sahteBaglam();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("docs/kurulum.md §D.7, 1. adım: belgedeki D1 sorgusu", () => {
  test("ayni_karar_uc_kimligin_her_biriyle_bulunur_olmayan_kimlik_0_satir", async () => {
    const ilk = await canliOku(bedestenKarari("bedesten:123"), KARAR_HTML);
    await canliOku(bedestenKarari("bedesten:456"), KARAR_HTML);
    await canliOku(bedestenKarari("bedesten:789", { esas_no: "2020/101" }), KARAR_HTML); // başka karar, tek kimlikli

    const beklenen = {
      [TR_ADRESI]: 1, // D1 anahtarı
      "bedesten:123": 1, // künyedeki kimlik
      "bedesten:456": 1, // yalnız eş listesindeki kimlik
      "bedesten:789": 1, // eş listesi boş (`[]`): yalnız künye koşulu bulur
      "bedesten:12": 0,
      "bedesten:4567": 0,
      "tr://yargitay/3-hukuk-dairesi/2020-100/2021-201": 0,
    };
    const satirSayisi: Record<string, number> = {};
    for (const kimlik of Object.keys(beklenen)) satirSayisi[kimlik] = (await belgeninSorgusu(kimlik)).length;
    expect(satirSayisi).toEqual(beklenen);

    const satir: Satir = { kimlik: TR_ADRESI, kaynak: "bedesten", kaynak_kolu: "canli", kunye_kimlik: "bedesten:123", es_kimlikler_json: '["bedesten:123","bedesten:456"]', ham_sha256: ozeti(ilk) };
    for (const kimlik of [TR_ADRESI, "bedesten:123", "bedesten:456"]) expect(await belgeninSorgusu(kimlik), kimlik).toEqual([satir]);
  });

  test("satirdaki_butun_kimliklerin_klasorleri_silinince_kovada_kopya_kalmaz", async () => {
    await canliOku(bedestenKarari("bedesten:123"), KARAR_HTML);
    await canliOku(bedestenKarari("bedesten:123"), `${KARAR_HTML}<p>Düzeltilmiş sürüm.</p>`); // eski sürüm de kovada kalır
    await canliOku(bedestenKarari("bedesten:456"), KARAR_HTML);
    const baskaKarar = await canliOku(bedestenKarari("bedesten:789", { esas_no: "2020/101" }), KARAR_HTML);
    expect(await kovadakiler()).toHaveLength(4);

    const [satir] = await belgeninSorgusu("bedesten:456");
    const kimlikler = new Set([satir!.kunye_kimlik, ...(JSON.parse(satir!.es_kimlikler_json) as string[])]);
    for (const kimlik of kimlikler) for (const anahtar of await kovadakiler(klasor(kimlik))) await env.HAM.delete(anahtar);
    expect(await kovadakiler()).toEqual([baskaKarar]);
  });

  test("ice_aktarilan_satirin_ozetiyle_nesne_yoktur_ham_kopya_canli_kimligin_klasorundedir", async () => {
    // Korpus kararı (`arsiv_soguk`): künye kimliği `korpus:…`dur, canlı kimlik yalnız eş listesindedir.
    const korpusMetni = "Davacı kira alacağının tahsilini istemiştir. Mahkeme davayı kısmen kabul etmiştir. Korpustaki metin daha uzundur ve kayıtlı kalır.";
    await sogukSicagaAl(ab)(
      { corpus_id: "yargitay:900", source: "yargitay", daire: "3. Hukuk Dairesi", esas_no: "2020/100", karar_no: "2021/200", karar_tarihi: "2021-03-04", metin_uzunlugu: korpusMetni.length, maskeli_sayisi: 0, paket: "-", ofset: 0, uzunluk: 0, raw_sha256: await sha256Hex(korpusMetni) },
      korpusMetni,
    );
    const kararKopyasi = await canliOku(bedestenKarari("bedesten:123"), KARAR_HTML);
    const [kararSatiri] = await belgeninSorgusu("bedesten:123");
    expect(kararSatiri).toMatchObject({ kimlik: TR_ADRESI, kaynak_kolu: "arsiv_soguk", kunye_kimlik: "korpus:yargitay:900", es_kimlikler_json: '["korpus:yargitay:900","bedesten:123"]' });
    expect(kararKopyasi).toBe(`${klasor("bedesten:123")}${ozeti(kararKopyasi)}`);

    // Mevzuat tohumu (`arsiv_tohum`): künye canlı Bedesten kimliğini taşır. Tek madde okuması ham kopya bırakır ama tam kanunun satırına dokunmaz: eş listesi boş kalır.
    const kanunKimligi = `${BEDESTEN_KIMLIK_ONEKI}:104383`;
    const tohumKunyesi = mevzuatKunyesi({ kaynak: BEDESTEN_KAYNAGI, kimlik: kanunKimligi, no: "6698", ad: "Kişisel Verilerin Korunması Kanunu", tur: "Kanun", tertip: 5, resmiLink: "https://ornek.test/kanun" });
    await yazBelge(ab, tohumKunyesi, KANUN_METNI, { kaynak: DENIZ_KAYNAK_ADI, kaynak_kolu: "arsiv_tohum" });
    const maddeKopyasi = await canliOku(tohumKunyesi, "<p>MADDE 1- (1) Sentetik birinci madde.</p>", "kismi");
    const [kanunSatiri] = await belgeninSorgusu("tr://kanun/6698");
    expect(kanunSatiri).toMatchObject({ kaynak: "deniz1923", kaynak_kolu: "arsiv_tohum", kunye_kimlik: kanunKimligi, es_kimlikler_json: "[]" });
    expect(maddeKopyasi).toBe(`${klasor(kanunKimligi)}${ozeti(maddeKopyasi)}`);

    const ozetler = (await kovadakiler()).map(ozeti);
    expect(ozetler).toHaveLength(2);
    for (const satir of [kararSatiri!, kanunSatiri!]) expect(ozetler).not.toContain(satir.ham_sha256);
  });

  test("mevzuat_gov_yedek_kopyasi_belgede_yazan_klasordedir_ve_o_kimlikle_aranamaz", async () => {
    // Klasör BELGEDEKİ örnektir: madde silinirse ya da bileşenlerin sırası bozulursa test düşer.
    const ornekler = [...BIRINCI_ADIM.matchAll(/`(ham\/mevzuat_gov\/[^`<>]+\/)`/g)].map((m) => m[1]!);
    expect(ornekler).toHaveLength(1);
    const klasoru = ornekler[0]!;
    const kvkk = kanun("6698", { kaynak: "bedesten", kimlik: "bedesten_mevzuat:104383" });
    await yedektenOku(kvkk, "tr://kanun/6698", "<p>MADDE 1- (1) Yedek yoldan gelen sentetik madde.</p>");

    const [satir] = await belgeninSorgusu("tr://kanun/6698");
    expect(satir).toMatchObject({ kaynak: "mevzuat_gov", kaynak_kolu: "canli", kunye_kimlik: "bedesten_mevzuat:104383", es_kimlikler_json: "[]" });
    expect(await kovadakiler()).toEqual([`${klasoru}${satir!.ham_sha256}`]);
    expect(await belgeninSorgusu(decodeURIComponent(klasoru.split("/")[2]!))).toEqual([]); // `mevzuat_gov:1.5.6698` D1'de tutulmaz

    // Bedesten dönünce satır `bedesten` olur; eski yedek kopya yerinde kalır.
    await canliOku(kvkk, "<p>MADDE 1- (1) Bedesten'den gelen sentetik madde.</p>");
    expect(await belgeninSorgusu("tr://kanun/6698")).toMatchObject([{ kaynak: "bedesten" }]);
    expect(await kovadakiler(klasoru)).toHaveLength(1);

    // Kanun dışı türün D1 anahtarı `tr://…` değil künyedeki kimliktir.
    const teblig = kanun("200915478", { kaynak: "bedesten", kimlik: "bedesten_mevzuat:9", tur: "TEBLIGLER" });
    await yedektenOku(teblig, "tr://teblig/200915478", `<p>${teblig.ad}</p><p>MADDE 1- (1) Sentetik tebliğ maddesi.</p>`); // adını taşımayan sayfa arşive girmez (Tur 26)
    expect(await belgeninSorgusu("tr://teblig/200915478")).toEqual([]);
    expect(await belgeninSorgusu("bedesten_mevzuat:9")).toMatchObject([{ kimlik: "bedesten_mevzuat:9", kaynak: "mevzuat_gov" }]);
    expect(await kovadakiler("ham/mevzuat_gov/mevzuat_gov%3A9.5.200915478/")).toHaveLength(1);
  });

  test("adim_butun_klasorleri_sildirir_ve_kaynak_kolu_degerlerini_dogru_adlandirir", () => {
    expect(BIRINCI_ADIM).toMatch(/bütün kimliklerin klasörlerini/i);
    expect(BIRINCI_ADIM).toContain("aynı ya da öbür kaynaklardaki");
    expect(BIRINCI_ADIM).toMatch(/0 satır/);
    // `belgeYaz` çağıranların yazdığı üç değer. `arsiv_sicak` yalnız sunum değeridir (`karar-kolu.ts` `sunumKolu`), D1'e yazılmaz: işletmeci onu aramasın.
    for (const deger of ["`canli`", "`arsiv_soguk`", "`arsiv_tohum`"]) expect(BIRINCI_ADIM, deger).toContain(deger);
    expect(BIRINCI_ADIM).not.toContain("arsiv_sicak");
  });
});
