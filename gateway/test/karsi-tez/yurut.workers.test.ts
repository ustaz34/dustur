// `karsi_tez_tara` yürütücüsü (tur 8, Görev 8): src/karsi-tez/yurut.ts. Yerel D1 (sıcak, soğuk) ve R2 gerçektir; bekçi, gömme ve Vectorize sahtedir; ağ yoktur. Metinler, künyeler ve makaleler sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { KarsiTezGirdisi } from "../../src/araclar/karsi-tez";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { donemBasi } from "../../src/arsiv/kota";
import { KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../../src/arsiv/normal";
import { PaketYazici } from "../../src/arsiv/paket";
import type { KararKaydi } from "../../src/arsiv/sayim/karar-kaydi";
import { sayimOnbelleginiBosalt } from "../../src/arsiv/sayim/oku";
import { kovaAdi, kovaNo } from "../../src/arsiv/sayim/surum";
import { KAPSAM_SINIRLARI } from "../../src/arsiv/sayim/toplama";
import { belgeKimligi } from "../../src/arsiv/sicak-depo";
import { daireNormal } from "../../src/arsiv/soguk";
import { D1_OKUMA_TAVANI_AYLIK, type SogukKunye } from "../../src/arsiv/tipler";
import { vektorle } from "../../src/arsiv/vektor";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import { arsivDaireAnahtari } from "../../src/daire-normal";
import { doktrinOnbelleginiBosalt } from "../../src/doktrin/ara";
import { DEPO_ONEKI, type DepoKaydi } from "../../src/doktrin/depo-tipi";
import { ekDepoAnahtari, OPENAIRE_DILIMLERI } from "../../src/doktrin/openaire";
import type { Env } from "../../src/env";
import { ARAC_BUTCESI_MS, BOYUT_AZAMI, type FederasyonBaglami } from "../../src/federasyon";
import { GirdiHatasi } from "../../src/girdi-hatasi";
import { KARSI_TEZ_SURE_MS, karsiTezTara, YANIT_AZAMI_BAYT } from "../../src/karsi-tez/yurut";
import { sha256Hex } from "../../src/ozet";
import type { Saat } from "../../src/saat";
import { AramaSonucu, BILINEN_UYARI_ONEKLERI, BILINEN_UYARILAR, KarsiTezSonucu, SONUC_TURLERI, type CagriSonucu, type Kunye, type SonucTuru } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { BUTUN_KAYNAKLAR, surumYaz } from "../arsiv/sayim/surum-ornek";
import { DB, hataliDb, kanun, karar, sahteBaglam, temizle, yakinlikYaniti, yazBelge, type SahteBaglam } from "../arsiv/sicak-ortak";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const SOGUK = env.ARSIV_SOGUK;
const R2 = env.ARSIV_PAKET;
const gercekZamanlayici = globalThis.setTimeout;
const gercekBekle = (ms: number): Promise<void> => new Promise((coz) => gercekZamanlayici(coz, ms));

let gun = 0;
let kayma = 0; // `Date.now()`a eklenir
let ab: SahteBaglam;
let gunlukler: string[];
let paketSirasi = 0;

/** Soğuk arşivin son tarihi isolate belleğinde bir saat kalır: her test kendi gününde çalışır. */
const simdi = (): number => Date.now() + kayma;
const saat: Saat = { simdi, bekle: (ms, iptal) => new Promise((coz) => { const z = setTimeout(coz, ms); iptal?.addEventListener("abort", () => (clearTimeout(z), coz()), { once: true }); }) };

beforeEach(async () => {
  kayma = Date.parse("2027-03-01T09:00:00.000Z") + ++gun * 86_400_000 - Date.now();
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  for (const o of (await R2.list()).objects) await R2.delete(o.key);
  for (const k of (await env.KUNYE_KV.list()).keys) await env.KUNYE_KV.delete(k.name);
  doktrinOnbelleginiBosalt();
  ab = sahteBaglam({ saat: () => new Date(simdi()) });
  gunlukler = [];
  for (const yontem of ["log", "error", "warn", "info"] as const) vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void gunlukler.push(a.map(String).join(" ")));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  vi.useRealTimers();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

// --- kurucular ---------------------------------------------------------------------------------------------------

const ANLATI = "Kiracının verdiği tahliye taahhüdü geçerlidir.";
/** Kararın iskeleti: mahkemenin gerekçesi (anlatı), hüküm, künyedeki günle biten kapanış. */
function metin(hukum: string, tarih: string, anlati = ANLATI): string {
  const [y, a, g] = tarih.split("-");
  return `MAHKEMESİ : Örnek Mahkemesi\nTARİHİ : 01/02/2015\n\nDosya incelendi, gereği düşünüldü:\n${anlati}\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${hukum}, ${g}.${a}.${y} tarihinde oybirliğiyle karar verildi.`;
}
const ONAMA = "usul ve kanuna uygun olan hükmün ONANMASINA";
const BOZMA = "temyiz olunan hükmün davacı yararına BOZULMASINA";
const RET = "temyiz isteminin süre yönünden REDDİNE";

type SogukKarar = { hukum?: string; tarih?: string; anlati?: string; ham?: string; kunye?: Partial<SogukKunye> };
/** Kararları tek pakete ve soğuk dizine yazar. */
async function sogukKur(kararlar: readonly SogukKarar[], bas = 0): Promise<SogukKunye[]> {
  const paket = `t8g8-${paketSirasi++}`;
  const yazici = new PaketYazici();
  const kunyeler: SogukKunye[] = [];
  for (const [i, k] of kararlar.entries()) {
    const tarih = k.tarih ?? "2027-01-15";
    const m = k.ham ?? metin(k.hukum ?? ONAMA, tarih, k.anlati);
    const { ofset, uzunluk } = await yazici.ekle(m);
    const no = bas + i;
    kunyeler.push({
      corpus_id: `yargitay:${7000 + no}`, source: "yargitay", daire: "3. Hukuk Dairesi", esas_no: `2019/${100 + no}`, karar_no: `2020/${200 + no}`, karar_tarihi: tarih,
      metin_uzunlugu: [...m].length, maskeli_sayisi: 0, paket, ofset, uzunluk, raw_sha256: await sha256Hex(m), ...k.kunye,
    });
  }
  await R2.put(paket, yazici.bitir());
  if (kunyeler.length > 0)
    await SOGUK.batch(
      kunyeler.map((k) =>
        SOGUK.prepare(
          `INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
        ).bind(k.corpus_id, k.source, k.daire, daireNormal(k.daire), k.esas_no, k.karar_no, k.karar_tarihi, k.metin_uzunlugu, k.maskeli_sayisi, k.paket, k.ofset, k.uzunluk, k.raw_sha256),
      ),
    );
  return kunyeler;
}

/** Soğuktaki kararın canlı künyesi. */
const canliEsi = (k: SogukKunye, ozel: Record<string, unknown> = {}): Kunye => {
  const id = k.corpus_id.replace(":", "");
  return karar({
    kaynak: "bedesten", kimlik: `bedesten:${id}`, tur: k.source === "danistay" ? "DANISTAYKARAR" : "YARGITAYKARARI", mahkeme: k.source === "danistay" ? "Danıştay" : "Yargıtay",
    daire: k.daire, esas_no: k.esas_no, karar_no: k.karar_no, karar_tarihi: k.karar_tarihi, resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${id}`, ...ozel,
  });
};
/** Arşivde olmayan canlı künye. */
const yeniKunye = (i: number, ozel: Record<string, unknown> = {}): Kunye =>
  karar({ kaynak: "bedesten", kimlik: `bedesten:9${i}`, tur: "YARGITAYKARARI", esas_no: `2026/${900 + i}`, karar_no: `2027/${900 + i}`, karar_tarihi: "2027-02-10", resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/9${i}`, ...ozel });

const arama = (ogeler: Kunye[], toplam = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: AramaSonucu.parse({ ogeler, toplam, uyarilar }) });
const belge = (m: string): CagriSonucu => ({ tamam: true, veri: { kunye: null, mime: "text/html", metin: m, ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] } });
const HATA: CagriSonucu = { tamam: false, sebep: "http_503" };
type Yanit = (istek: CagriIstegi, aramaSirasi: number) => CagriSonucu | Promise<CagriSonucu>;
/** Bütün aramalara aynı yanıtı, `getir`e hatayı verir. */
const hepsine = (sonuc: CagriSonucu): Yanit => (i) => (i.islem === "ara" ? sonuc : HATA);
/** Aramaya dönemine göre yanıt verir: arşivin dönemi 2027'den önce, yeni kararlar bugün biter. */
const arsivDonemi = (i: CagriIstegi): boolean => i.islem === "ara" && String(govde(i)["tarih_bit"]) < "2027";
const yanitla = (yeni: CagriSonucu, arsiv: CagriSonucu, getir: CagriSonucu = belge(metin(RET, "2027-02-10"))): Yanit => (i) => (i.islem === "getir" ? getir : arsivDonemi(i) ? arsiv : yeni);

const envKur = (degisen: Partial<Record<keyof Env, unknown>>): Env => Object.create(env, Object.fromEntries(Object.entries(degisen).map(([ad, value]) => [ad, { value, enumerable: true }]))) as Env;

type Ek = { arsiv?: ArsivBaglami | null; env?: Env; durum?: () => Promise<BekciDurumu>; saat?: Saat; arkaPlan?: Promise<unknown>[] };
async function calistir(g: Record<string, unknown>, yanit: Yanit = hepsine(arama([])), ek: Ek = {}) {
  const istekler: CagriIstegi[] = [];
  let aramaSirasi = 0;
  const isler = ek.arkaPlan ?? [];
  const ctx: FederasyonBaglami = {
    env: ek.env ?? env,
    manifestler: aktifJson,
    bekci: () => ({
      cagir: async (istek) => {
        istekler.push(istek);
        return yanit(istek, istek.islem === "ara" ? aramaSirasi++ : -1);
      },
      durum: ek.durum ?? (async () => ({ devre: "kapali", son_kanarya: {} }) as BekciDurumu),
    }),
    saat: ek.saat ?? saat,
    arsiv: ek.arsiv === undefined ? ab : ek.arsiv,
    arkaPlan: (is) => void isler.push(is),
  };
  const zarf = await karsiTezTara(ctx, KarsiTezGirdisi.parse(g));
  expect(Zarf.parse(zarf)).toEqual(zarf);
  expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  for (const u of zarf.uyari) expect((BILINEN_UYARILAR as readonly string[]).includes(u) || BILINEN_UYARI_ONEKLERI.some((o) => u.startsWith(o)), u).toBe(true);
  const [s] = zarf.sonuclar;
  return { zarf, istekler, s: (s ?? null) as KarsiTezSonucu, isler };
}
const govde = (i: CagriIstegi): Record<string, unknown> => i.govde as Record<string, unknown>;
const grupOzeti = (s: KarsiTezSonucu): Record<string, number> => Object.fromEntries((s.sonuc_gruplari.veri?.gruplar ?? []).map((g) => [g.tur, g.karar_sayisi]));
const gosterilenler = (s: KarsiTezSonucu) => [...(s.sonuc_gruplari.veri?.gruplar ?? []).flatMap((g) => g.kararlar), ...(s.ust_kararlar.veri?.kararlar ?? [])];
const BOLUMLER = ["sonuc_gruplari", "ust_kararlar", "dagilim", "istisnalar", "canli", "doktrin"] as const;
const durumlar = (s: KarsiTezSonucu): Record<string, string> => Object.fromEntries(BOLUMLER.map((b) => [b, s[b].durum]));

const sicakYaz = (kunye: Kunye, m: string, ozel: Parameters<typeof yazBelge>[3] = {}) => yazBelge(ab, kunye, m, { vektorle: false, ...ozel });
const sicakKunye = (i: number, ozel: Record<string, unknown> = {}): Kunye => karar({ kimlik: `yargitay:S${i}`, esas_no: `2014/${i}`, karar_no: `2015/${i}`, karar_tarihi: "2015-03-04", ...ozel });

const TBK = [
  "Madde 351 – Kiralananı edinen, dava açabilir.",
  "Madde 352 – (Değişik: 4/7/2025-7550/1 md.) Kiracı yazılı olarak boşaltmayı üstlenmişse kiraya veren icraya başvurabilir. Ancak, bu hüküm aile konutunda uygulanmaz.",
  "Madde 353 – Kiraya veren bildirimde bulunabilir.",
  "Madde 649 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.",
].join("\n");
const tbkYaz = () => yazBelge(ab, kanun("6098"), TBK, { vektorle: false });

const makale = (baslik: string, i: number): DepoKaydi => ({ baslik, yazarlar: ["Deneme1 Yazar1"], dergi: "Deneme Hukuk Dergisi", yil: 2015 + i, cilt: "1", sayi: "2", doi: `10.99999/deneme.${i}`, link: `https://doi.org/10.99999/deneme.${i}`, lisans: null, kaynak: "crossref", kok: kokMetin(normalMetin(baslik)) });
async function depoYaz(eksik_dergiler: string[] = [], toplanma_tarihi = "2027-03-01"): Promise<void> {
  const d = { surum: 1, ay: "2027-03", toplanma_tarihi, kokleyici_surumu: KOKLEYICI_SURUMU, eksik_dergiler, kayitlar: ["Tahliye Taahhüdünün Geçerliliği", "Marka Hakkına Tecavüz", "Kişisel Verilerin Korunması"].map(makale) };
  const akis = new Blob([JSON.stringify(d)]).stream().pipeThrough(new CompressionStream("gzip"));
  await R2.put(`${DEPO_ONEKI}2027-03.json.gz`, await new Response(akis).arrayBuffer());
  // Yıl dilimleri de yerindedir (boş): eksik dilim bölümü «kısmi» yapar.
  const dilim = new Blob([JSON.stringify({ surum: 1, ay: "2027-03", toplanma_tarihi, kokleyici_surumu: KOKLEYICI_SURUMU, kayitlar: [] })]).stream().pipeThrough(new CompressionStream("gzip"));
  const bayt = await new Response(dilim).arrayBuffer();
  await Promise.all(OPENAIRE_DILIMLERI.map((d) => R2.put(ekDepoAnahtari(d), bayt)));
}

const TAHLIYE = { konu: "tahliye taahhüdü" };
const HEPSI = { ...TAHLIYE, maddeler: [{ kanun_no: "6098", madde: "352" }] };

/** Dört kolun dördü de dolu: sıcakta 1 bozma ve 1 genel kurul, soğukta 5 karar (3 onama, 2 ret), canlıda ayrıca arşivde olmayan 1 karar. */
async function doluSahne(): Promise<{ soguklar: SogukKunye[]; yanit: Yanit }> {
  await tbkYaz();
  await depoYaz();
  await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04"));
  await sicakYaz(sicakKunye(2, { daire: "Hukuk Genel Kurulu" }), metin("direnme kararının BOZULMASINA", "2015-03-04"));
  const soguklar = await sogukKur([ONAMA, ONAMA, ONAMA, RET, RET].map((hukum) => ({ hukum })));
  const yeni = yeniKunye(1);
  const yanit: Yanit = (i) => (i.islem === "ara" ? arama([yeni, ...soguklar.map((k) => canliEsi(k))], 85) : belge(metin(BOZMA, "2027-02-10")));
  return { soguklar, yanit };
}

const kayit = (ek: Partial<KararKaydi>): KararKaydi => ({
  tur: "onama", tarih: "2020-03-04", mahkeme: "yargitay", daire: "3-hukuk-dairesi", karsi_oy: false, maddeler: [], usul: [], degistiren: [], suc: [], eski_kanun_olabilir: [], karsi_oy_maddeler: [], acilmayan_aralik: 0,
  eski_kanun_atildi: 0, kabul_yili_denetlenmedi: 0, baglanamayan_madde: 0, yeri_bulunamayan: 0, atif_kesildi: false, ...ek,
});
/** Maddeleri anan `adet` sentetik karar, yayımlanmış sayımla. `cesit`: ayrı yıl × daire × tür hücresi sayısı. */
async function sayimYaz(maddeler: readonly string[], adet: number, cesit = adet, ek: Partial<KararKaydi> = {}, sayilan: readonly string[] = BUTUN_KAYNAKLAR): Promise<void> {
  const kararlar = Array.from({ length: adet }, (_, i): readonly [string, KararKaydi] => {
    const h = i % cesit;
    return [`yargitay:${i + 1}`, kayit({ tur: SONUC_TURLERI[h % SONUC_TURLERI.length]!, tarih: `${2000 + (h % 25)}-03-04`, daire: `${1 + (h % 23)}-hukuk-dairesi`, maddeler: [...maddeler], ...ek })];
  });
  await surumYaz(ab, { surum: "2027-01", kararlar, sayilan });
  sayimOnbelleginiBosalt();
}
type ListeKarari = SogukKarar & { tur?: SonucTuru; maddeler?: string[]; usul?: string[] };
/** Kararları anan sayımı yayımlar; varsayılan madde 6098 m.352'dir. */
async function sayimaYaz(kunyeler: readonly SogukKunye[], kararlar: readonly ListeKarari[], sayilan: readonly string[] = BUTUN_KAYNAKLAR): Promise<void> {
  const mahkeme = (k: SogukKunye) => (k.source === "aym_bb" ? "aym_bireysel" : k.source) as KararKaydi["mahkeme"];
  await surumYaz(ab, {
    surum: "2027-01",
    sayilan,
    kararlar: kunyeler.map((k, i) => [k.corpus_id, kayit({ tur: kararlar[i]!.tur ?? "onama", tarih: k.karar_tarihi, mahkeme: mahkeme(k), daire: arsivDaireAnahtari(k.daire), maddeler: kararlar[i]!.maddeler ?? ["6098/352"], usul: kararlar[i]!.usul ?? [] })]),
  });
  sayimOnbelleginiBosalt();
}
/** Kararları soğuğa yazar ve sayımını yayımlar. Metinleri maddeyi anmaz: aday yalnız listeden gelebilir. */
async function listeKur(kararlar: readonly ListeKarari[], bas = 500): Promise<SogukKunye[]> {
  const kunyeler = await sogukKur(kararlar, bas);
  await sayimaYaz(kunyeler, kararlar);
  return kunyeler;
}
const korpusKimligi = (k: SogukKunye): string => `korpus:${k.corpus_id}`;
const gosterilenKimlikler = (s: KarsiTezSonucu): string[] => gosterilenler(s).map((k) => k.kunye.kimlik).sort();

/** `sayim/` nesnelerinin okunması `engel`e takılan R2. */
const sayimEngelli = (engel: () => Promise<unknown>): ArsivBaglami => ({
  ...ab,
  env: envKur({ ARSIV_PAKET: { get: async (a: string, o?: R2GetOptions) => (a.startsWith("sayim/") ? engel() : R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) } }),
});
const satirToplami = (s: KarsiTezSonucu): number[] => (s.dagilim.veri ?? []).map((d) => d.satirlar.reduce((n, x) => n + x.sayi, 0));

// --- plandaki testler --------------------------------------------------------------------------------------------

describe("karsiTezTara", () => {
  test("dort_kolun_urunu_tek_sonuctur", async () => {
    const { yanit } = await doluSahne();
    const { zarf, s, istekler } = await calistir(HEPSI, yanit);
    expect(zarf).toMatchObject({ durum: "sonuc_var", toplam: 1 });
    expect(zarf.kaynaklar_durumu.map((k) => [k.kaynak, k.durum, k.toplam])).toEqual([["arsiv", "tamam", 7], ["bedesten", "tamam", 85], ["doktrin", "tamam", 1]]);
    expect(grupOzeti(s)).toEqual({ onama: 3, bozma: 1, istemin_reddi: 2 });
    expect(s.sonuc_gruplari.veri).toMatchObject({ okunan: 7, okunamayan: 0, ilk_derece: 0 });
    expect(s.ust_kararlar.veri!.kararlar.map((k) => [k.kunye.kimlik, k.tur])).toEqual([["yargitay:S2", "bozma"]]);
    expect(s.istisnalar).toMatchObject({ durum: "tamam", veri: [{ kanun_no: "6098", madde: "352", alinti: "Ancak, bu hüküm aile konutunda uygulanmaz." }] });
    expect(s.canli).toMatchObject({ durum: "tamam", veri: { toplam: 85, istek_sayisi: 2 } });
    expect(s.doktrin).toMatchObject({ durum: "tamam", veri: { makaleler: [{ baslik: "Tahliye Taahhüdünün Geçerliliği" }], depo_tarihi: "2027-03-01" } });
    expect(s.doktrin.veri!.arama_sayfalari).toHaveLength(2);
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "ara"]); // arşivden 7 karar okundu: `getir` için jeton harcanmaz
    expect(s.kapsam).toContain("Sayılan 7 karar: Yargıtay 7.");
    expect(durumlar(s)).toEqual({ sonuc_gruplari: "tamam", ust_kararlar: "tamam", dagilim: "yapilamadi", istisnalar: "tamam", canli: "tamam", doktrin: "tamam" });
    // Metni soğuktan okunan kararda belge linki kalır, arşiv kimliği eklenir.
    const onama = s.sonuc_gruplari.veri!.gruplar.find((g) => g.tur === "onama")!.kararlar[0]!;
    expect(onama.kunye).toMatchObject({ resmi_link_turu: "belge", es_kimlikler: [expect.stringMatching(/^korpus:/)] });
  });

  test("uzun_ya_da_hatali_konu_kapsam_ve_oneri_verir", async () => {
    // Sıcakta ilgisiz kararlar vardır: sözcükleri VEYA ile arandığı için gelirler, konuyu taşımadıkları için sayılmazlar.
    for (let i = 1; i <= 3; i++) await sicakYaz(sicakKunye(i), metin(BOZMA, "2015-03-04", "Kira sözleşmesi uyarınca kiralananın tahliyesi istenmiştir."));
    for (const konu of ["kira sözleşmesiyle aynı gün alınan tahliye taahhüdü geçersizdir ve kiracıyı bağlamaz", "tahliye tahhüdü"]) {
      const { zarf, s } = await calistir({ konu }, hepsine(arama([], 0)));
      expect(zarf.durum, konu).toBe("sonuc_var");
      expect(s.sonuc_gruplari, konu).toMatchObject({ durum: "bos", veri: { gruplar: [], okunan: 0 } });
      expect(s.sonuc_gruplari.neden, konu).toMatch(/okunan 3 kararın hiçbiri sayılmadı \(metinde konunun bütün sözcükleri bir arada geçmiyor\).*kapsam/);
      expect(s.ust_kararlar, konu).toMatchObject({ durum: "bos", neden: expect.stringContaining("okunan 3 karar sayılmadı") });
      // Gelen, elenen ve öneri birbiriyle çelişmez.
      expect(s.kapsam.join(" "), konu).toMatch(/Metni okunan 3 kararın hiçbiri sayılmadı: metinde konunun bütün sözcükleri bir arada geçmiyor\. .*(?:2–4 sözcükle|başka sözcükle).*3 aday karar geldi, 3 tanesi sayılmadı\./);
      expect(s.kapsam.join(" "), konu).not.toMatch(/Aday karar çıkmadı|0 aday/);
      expect(s.soylenemeyen.join(" "), konu).toContain("olmadığını göstermez");
      expect(JSON.stringify(zarf), konu).not.toMatch(/karşı karar yok/i);
    }
  });

  test("canli_dusunce_obur_bolumler_doner", async () => {
    const { soguklar } = await doluSahne();
    expect(soguklar).toHaveLength(5);
    const { zarf, s, istekler } = await calistir(HEPSI, () => HATA);
    expect(durumlar(s)).toMatchObject({ canli: "yapilamadi", istisnalar: "tamam", doktrin: "tamam", ust_kararlar: "kismi" });
    expect(s.canli.neden).toContain("(kaynak HTTP 503 hatası verdi)");
    expect(s.canli.veri).toMatchObject({ toplam: null, kunyeler: [], istek_sayisi: 2 });
    expect(grupOzeti(s)).toEqual({ bozma: 1 });
    // Bakılmayan kol yanıtı eksiltir: bölüm «tamam» demez.
    expect(s.sonuc_gruplari).toMatchObject({ durum: "kismi" });
    expect(s.sonuc_gruplari.neden).toContain("canlı");
    // Soğuk arşive künyesiz bakılamaz: «0 karar» denmez.
    expect(s.kapsam.join(" ")).toContain("soğuk arşive bakılamadı");
    expect(s.kapsam.join(" ")).not.toContain("bu soruda 0 karar");
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "bedesten", durum: "erisilemedi", sebep: "http_503", toplam: null });
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "ara"]); // düşen kaynağa `getir` gitmez
  });

  describe("her_kol_tek_tek_duserse_oburleri_doner", () => {
    const asil = (): SahteBaglam => ab;
    const kova = (dusen: (anahtar: string) => boolean) => ({
      get: (a: string, o?: R2GetOptions) => (dusen(a) ? Promise.reject(new Error("sahte_r2")) : R2.get(a, o as R2GetOptions)),
      head: (a: string) => R2.head(a),
      list: (o: R2ListOptions) => (dusen(o.prefix ?? "") ? Promise.reject(new Error("sahte_r2")) : R2.list(o)),
    });
    const kollar: [string, () => ArsivBaglami, Record<string, string>, (s: KarsiTezSonucu, zarf: Zarf) => void][] = [
      [
        "sicak",
        () => ({ ...asil(), env: envKur({ ARSIV_SICAK: hataliDb(DB, /parca_fts/).db }), embed: () => Promise.reject(new Error("sahte_embed")) }),
        { sonuc_gruplari: "kismi", ust_kararlar: "bos", canli: "tamam", istisnalar: "tamam", doktrin: "tamam" },
        (s, zarf) => {
          expect(grupOzeti(s)).toEqual({ onama: 3, istemin_reddi: 2 });
          expect(s.kapsam.join(" ")).toContain("Sıcak arşivde arama yapılamadı");
          expect(zarf.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi" }));
          expect(zarf.uyari).toContain("arsiv_kolu_hata/embed"); // arşiv kolunun uyarıları kaybolmaz
        },
      ],
      [
        "soguk eşleme",
        () => ({ ...asil(), env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /kunye_daire_esas/).db }) }),
        { sonuc_gruplari: "kismi", ust_kararlar: "kismi", canli: "tamam", istisnalar: "tamam", doktrin: "tamam" },
        (s, zarf) => {
          expect(grupOzeti(s)).toEqual({ bozma: 2 }); // sıcak + canlıdan okunan
          expect(s.kapsam.join(" ")).toContain("künye eşlemesi yapılamadı");
          expect(s.canli.veri!.kunyeler).toHaveLength(5);
          expect(zarf.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi" }));
        },
      ],
      [
        "metinler",
        () => ({ ...asil(), env: envKur({ ARSIV_PAKET: kova((a) => a.startsWith("t8g8-")) }) }),
        { sonuc_gruplari: "kismi", ust_kararlar: "kismi", canli: "tamam", istisnalar: "tamam", doktrin: "tamam" },
        (s) => {
          expect(grupOzeti(s)).toEqual({ bozma: 2 });
          expect(s.kapsam.join(" ")).toContain("5 aday kararın metni okunamadı");
        },
      ],
      [
        "istisna",
        () => ({ ...asil(), env: envKur({ ARSIV_SICAK: hataliDb(DB, /MATERIALIZED/).db }) }),
        { sonuc_gruplari: "tamam", ust_kararlar: "tamam", canli: "tamam", istisnalar: "yapilamadi", doktrin: "tamam" },
        (s, zarf) => {
          expect(s.istisnalar.neden).toContain("okunamadı");
          expect(zarf.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi" }));
        },
      ],
      [
        "doktrin",
        () => ({ ...asil(), env: envKur({ ARSIV_PAKET: kova((a) => a.startsWith("doktrin/")) }) }),
        { sonuc_gruplari: "tamam", ust_kararlar: "tamam", canli: "tamam", istisnalar: "tamam", doktrin: "yapilamadi" },
        (s) => expect(s.doktrin.veri!.arama_sayfalari).toHaveLength(2), // sayfalar depoya bağlı değildir
      ],
      [
        "arşivin son tarihi",
        () => ({ ...asil(), env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db }) }),
        { sonuc_gruplari: "kismi", ust_kararlar: "kismi", canli: "kismi", istisnalar: "tamam", doktrin: "tamam" },
        (s) => {
          expect(grupOzeti(s)).toEqual({ onama: 3, bozma: 1, istemin_reddi: 2 }); // yalnız son altı ay arandı, onun künyeleri yine okundu
          expect(s.kapsam.join(" ")).toContain("Soğuk arşivin kapsadığı dönem için canlı arama yapılamadı (arşivin son karar tarihi okunamadı)");
          expect(s.kapsam.join(" ")).toMatch(/Yargıtay kararının tarihi okunamadı \(bağlantı kesildi\).*Danıştay kararının tarihi okunamadı/);
        },
      ],
    ];
    test.each(kollar)("%s", async (_ad, arsiv, beklenen, denetle) => {
      const { yanit } = await doluSahne();
      const { zarf, s } = await calistir(HEPSI, yanit, { arsiv: arsiv() });
      expect(zarf.durum).toBe("sonuc_var");
      expect(durumlar(s)).toEqual({ dagilim: "yapilamadi", ...beklenen });
      denetle(s, zarf);
    });
  });

  test("hepsi_duserse_kaynak_erisilemedi", async () => {
    await doluSahne();
    const dus = (): Promise<never> => Promise.reject(new Error("sahte"));
    const deyim: Record<string, unknown> = { all: dus, first: dus, run: dus, raw: dus };
    deyim["bind"] = () => deyim;
    const db = { prepare: () => deyim, batch: dus };
    const bozuk = { ...ab, embed: dus, env: envKur({ ARSIV_SICAK: db, ARSIV_SOGUK: db, ARSIV_PAKET: { get: dus, head: dus, list: dus } }) };
    const { zarf } = await calistir(HEPSI, () => HATA, { arsiv: bozuk });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sonuclar: [], toplam: null });
    expect(zarf.kaynaklar_durumu.map((k) => [k.kaynak, k.durum])).toEqual([["arsiv", "erisilemedi"], ["bedesten", "erisilemedi"], ["doktrin", "erisilemedi"]]);
    // Sonuç yazılamayan zarfta neye bakılamadığı notlarda kalır.
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("göstermez");

    // Arşiv kapalıyken de «yok» denmez.
    expect((await calistir(HEPSI, () => HATA, { arsiv: null })).zarf.durum).toBe("kaynak_erisilemedi");
  });

  test("yalniz_istenen_bolum_calisir", async () => {
    const { yanit } = await doluSahne();
    const doktrin = await calistir({ ...HEPSI, bolumler: ["doktrin"] }, yanit);
    expect(doktrin.istekler).toEqual([]);
    expect(durumlar(doktrin.s)).toEqual({ sonuc_gruplari: "istenmedi", ust_kararlar: "istenmedi", dagilim: "istenmedi", istisnalar: "istenmedi", canli: "istenmedi", doktrin: "tamam" });
    expect(doktrin.zarf.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["doktrin"]);
    expect(doktrin.s.kapsam.join(" ")).toContain("Karar araması istenmedi");
    expect(doktrin.s.soylenemeyen.join(" ")).toMatch(/Karar aranmadığı için.*görüş/s);

    const istisna = await calistir({ ...HEPSI, bolumler: ["istisna"] }, yanit);
    expect(istisna.istekler).toEqual([]);
    expect(durumlar(istisna.s)).toMatchObject({ istisnalar: "tamam", doktrin: "istenmedi", canli: "istenmedi" });
    expect(istisna.s.soylenemeyen.join(" ")).toContain("burada yazmayan istisna olabilir");

    const kararlar = await calistir({ ...HEPSI, bolumler: ["kararlar"] }, yanit);
    expect(durumlar(kararlar.s)).toEqual({ sonuc_gruplari: "tamam", ust_kararlar: "tamam", dagilim: "istenmedi", istisnalar: "istenmedi", canli: "tamam", doktrin: "istenmedi" });
    for (const { s } of [doktrin, istisna, kararlar]) for (const b of BOLUMLER) if (s[b].durum === "istenmedi") expect(s[b].neden).toContain("bolumler");
  });

  test("dagilim_null_ve_nedenli", async () => {
    // Yalnız dağılım istense de kaynak düşmüş sayılmaz: sayım henüz yoktur.
    for (const g of [TAHLIYE, { ...HEPSI, bolumler: ["dagilim"] }]) {
      const { zarf, s } = await calistir(g);
      expect(zarf.durum).toBe("sonuc_var");
      expect(s.dagilim).toMatchObject({ durum: "yapilamadi", veri: null });
      expect(s.dagilim.neden).toMatch(/sayım.*henüz yapılmadı/);
      expect(s.kapsam.length * s.soylenemeyen.length).toBeGreaterThan(0);
    }
  });
});

// --- dağılım -------------------------------------------------------------------------------------------------------

describe("dağılım", () => {
  test("konuyla_birlikte_de_dolar", async () => {
    const { yanit } = await doluSahne();
    const once = await calistir(HEPSI, yanit);
    await sayimYaz(["6098/352"], 30, 3);
    const { zarf, s } = await calistir(HEPSI, yanit);
    expect(durumlar(s)).toEqual({ sonuc_gruplari: "tamam", ust_kararlar: "tamam", dagilim: "tamam", istisnalar: "tamam", canli: "tamam", doktrin: "tamam" });
    expect(s.dagilim.veri).toMatchObject([{ kanun_no: "6098", madde: "352", payda: 30, sayim_tarihi: "2027-01-20", surum: "2027-01" }]);
    expect(satirToplami(s)).toEqual([30]);
    // Sınırlar ve söylenemeyen birer kez eklenir; öbür bölümler ve cümleler aynen durur.
    for (const sinir of KAPSAM_SINIRLARI) expect(JSON.stringify(s).split(sinir)).toHaveLength(2);
    expect(s.kapsam.filter((c) => !c.startsWith("Dağılım sayımının sınırları: "))).toEqual(once.s.kapsam);
    expect(s.soylenemeyen.filter((c) => !once.s.soylenemeyen.includes(c))).toEqual(["Dağılım, arşivde maddeyi anan kararları sayar; kararın o maddeye göre verildiğini ve bir davanın nasıl sonuçlanacağını göstermez."]);
    for (const b of BOLUMLER) if (b !== "dagilim") expect(s[b], b).toEqual(once.s[b]);
    expect(zarf.kaynaklar_durumu).toEqual(once.zarf.kaynaklar_durumu);
    expect(zarf.uyari).toEqual(once.zarf.uyari);
  });

  test("yalniz_dagilim_istenince_karar_aranmaz", async () => {
    await sayimYaz(["6098/352", "6098/53"], 4);
    const { zarf, s, istekler } = await calistir({ maddeler: [{ kanun_no: "06098", madde: "352" }, { kanun_no: "6098", madde: "53" }, { kanun_no: "6098", madde: "352" }], bolumler: ["dagilim"] });
    expect(istekler).toEqual([]);
    expect(zarf.kaynaklar_durumu.map((k) => [k.kaynak, k.durum])).toEqual([["arsiv", "tamam"]]);
    expect(s.dagilim.veri!.map((d) => [d.madde, d.payda])).toEqual([["352", 4], ["53", 4]]); // aynı madde bir kez
    // Yalnız konu verildi, sayım yayında: ne yazılacağı söylenir.
    const konulu = await calistir({ ...TAHLIYE, bolumler: ["dagilim"] });
    expect(konulu.s.dagilim).toEqual({ durum: "yapilamadi", neden: "madde verilmedi: dağılım yalnız kanun maddesi için sayıldı, maddeler alanına yazın", veri: null });
    expect(konulu.zarf.durum).toBe("sonuc_var");
  });

  test("mahkeme_daire_ve_yil_sayima_da_uygulanir", async () => {
    await sayimYaz(["6098/352"], 50);
    const oku = async (g: Record<string, unknown>) => (await calistir({ maddeler: HEPSI.maddeler, bolumler: ["dagilim"], ...g })).s.dagilim;
    const yargitay = await oku({ daire: "Yargıtay" });
    expect(yargitay.veri![0]!.payda).toBe(50);
    expect(yargitay.veri![0]!.kapsam).toContain("Süzgeç: yalnız Yargıtay kararları; süzgeçsiz toplam 50 karar.");
    // Mahkeme adı tanınmayan daire sayılmaz: o mahkemeden kararın olmadığı yazılır.
    const danistay = await oku({ daire: "danıştay" });
    expect(danistay).toMatchObject({ durum: "bos", neden: "sayılan kararlar arasında maddeyi anan ve süzgece uyan yok; bu, karar olmadığını göstermez", veri: [{ payda: 0 }] });
    expect((await oku({ daire: "3. HD", yil_bas: 2002, yil_bit: 2002 })).veri![0]!.kapsam).toContain("Süzgeç: «3. Hukuk Dairesi», 2002 yılı; süzgeçsiz toplam 50 karar.");
    expect(await oku({ daire: "Olmayan Kurul" })).toMatchObject({ durum: "yapilamadi", neden: expect.stringMatching(/^daire adı tanınmadı/) });
    // Anayasa Mahkemesi de mahkeme adıdır; bölümü yalnız kendi kararlarıyla sayılır.
    expect(await oku({ daire: "AYM" })).toMatchObject({ durum: "bos", veri: [{ payda: 0 }] });
    await sayimYaz(["6098/352"], 30, 30, { mahkeme: "aym_bireysel", daire: "ikinci-bolum" });
    for (const daire of ["Anayasa Mahkemesi", "AYM", "İkinci Bölüm"]) expect((await oku({ daire })).veri![0]!.payda, daire).toBe(30);
    expect((await oku({ daire: "AYM" })).veri![0]!.kapsam).toContain("Süzgeç: yalnız Anayasa Mahkemesi kararları (norm denetimi ve bireysel başvuru);");
  });

  test("sayim_okunamazsa_obur_bolumler_doner", async () => {
    const { yanit } = await doluSahne();
    await sayimYaz(["6098/352"], 3);
    const dusuk = sayimEngelli(() => Promise.reject(new Error("sahte_r2 6098/352")));
    const { zarf, s } = await calistir(HEPSI, yanit, { arsiv: dusuk });
    expect(durumlar(s)).toEqual({ sonuc_gruplari: "tamam", ust_kararlar: "tamam", dagilim: "yapilamadi", istisnalar: "tamam", canli: "tamam", doktrin: "tamam" });
    expect(s.dagilim).toEqual({ durum: "yapilamadi", neden: "sayım okunamadı (bağlantı kesildi); bu, karar olmadığını göstermez", veri: null });
    expect(grupOzeti(s)).toEqual({ onama: 3, bozma: 1, istemin_reddi: 2 });
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi", toplam: null });
    expect(gunlukler.filter((g) => g.includes("karsi_tez_adim_hatasi"))).toEqual([JSON.stringify({ olay: "karsi_tez_adim_hatasi", adim: "dagilim" })]);
    // Sayımın kendi hatası adıyla yazılır; başka hiçbir ileti yazılmaz (yukarıda R2 hatasının iletisinde madde vardır).
    for (const [ileti, neden] of [["sayim_bicimi_taninmiyor", "sayim_bicimi_taninmiyor"], ["sayim_bozuk 6098/352", undefined], ["x sayim_bozuk", undefined], ["sayim_bozuk\n6098", undefined]] as const) {
      gunlukler.length = 0;
      await calistir(HEPSI, yanit, { arsiv: sayimEngelli(() => Promise.reject(new Error(ileti))) });
      expect(gunlukler.filter((g) => g.includes("karsi_tez_adim_hatasi")), ileti).toEqual([JSON.stringify({ olay: "karsi_tez_adim_hatasi", adim: "dagilim", ...(neden === undefined ? {} : { neden }) })]);
    }
    // Madde sorulmadıysa sayımın düşmesi arşivi düşmüş saymaz.
    const konulu = await calistir(TAHLIYE, yanit, { arsiv: dusuk });
    expect(konulu.s.dagilim.neden).toMatch(/^madde verilmedi/);
    expect(konulu.zarf.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "arsiv", durum: "tamam" }));
    // Yalnız dağılım istendi ve okunamadı: kaynak düşmüştür.
    const yalniz = await calistir({ ...HEPSI, bolumler: ["dagilim"] }, yanit, { arsiv: dusuk });
    expect(yalniz.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "baglanti_kesildi" });
    expect(yalniz.zarf.sorgu_yorumu.notlar.join(" ")).toContain("sayım okunamadı");
  });
});

const MADDE = { maddeler: [{ kanun_no: "6098", madde: "352" }] };
const TBK_352 = "6098 sayılı Türk Borçlar Kanununun 352. maddesi uygulanmıştır.";

describe("madde listesi", () => {
  /** Yalnız madde sorulan soruda bugünkü yolun üç kolu: sıcakta 1, canlıdan bulunan soğuk kararlar 3 (biri maddeyi anmaz), arşivde olmayan 1. Saat sabittir: cümlelerdeki günler değişmez. */
  async function aramaSahnesi(): Promise<Yanit> {
    kayma = Date.parse("2028-06-15T09:00:00.000Z") - Date.now();
    await tbkYaz();
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04", TBK_352));
    const soguklar = await sogukKur([{ tarih: "2021-11-02", anlati: TBK_352 }, { tarih: "2021-10-01", hukum: BOZMA, anlati: TBK_352 }, { tarih: "2021-09-01" }], 500);
    return yanitla(arama([yeniKunye(1, { karar_tarihi: "2028-05-10" })], 1), arama(soguklar.map((k) => canliEsi(k)), 3), belge(metin(RET, "2028-05-10", TBK_352)));
  }

  test("sayim_yoksa_bugunku_yol_ayni", async () => {
    const yanit = await aramaSahnesi();
    const { zarf, s, istekler } = await calistir(MADDE, yanit);
    // Listeden önceki sürümün yanıtı, cümle cümle.
    expect(istekler.map((i) => [i.islem, govde(i)["tarih_bas"], govde(i)["tarih_bit"]])).toEqual([["ara", undefined, "2021-11-02"], ["ara", "2027-12-15", "2028-06-15"]]);
    expect(istekler[0]!.baslama_siniri_ms).toBeGreaterThan(27_000);
    expect(istekler[1]!.baslama_siniri_ms).toBe(4_000);
    expect(grupOzeti(s)).toEqual({ onama: 1, bozma: 2 });
    expect(gosterilenler(s).map((k) => k.kunye.kimlik)).toEqual(["bedesten:yargitay7500", "bedesten:yargitay7501", "yargitay:S1"]);
    expect(s.sonuc_gruplari.neden).toBe("okunan 1 karar sayılmadı (istenen madde metinde kendi kanunuyla birlikte okunamadı)");
    expect(s.canli).toMatchObject({ durum: "tamam", neden: null, veri: { toplam: 1, tarih_bas: "2027-12-15", tarih_bit: "2028-06-15", kunyeler: [{ kimlik: "bedesten:91" }], istek_sayisi: 2 } });
    expect(s.kapsam).toEqual([
      "Sayılan 3 karar: Yargıtay 3.",
      "Danıştay künyesi gelmedi: 3 Kasım 2021 – 14 Aralık 2027 dönemi aranmadı.",
      "Metni okunan 1 karar sayılmadı: istenen madde metinde kendi kanunuyla birlikte okunamadı.",
      "Konu verilmediği için kanunun adı ve madde numarası konu gibi arandı; maddeyi başka yazımla anan kararlar gelmemiş olabilir.",
      "Arşivin metni aranabilen küçük bölümünden (sıcak arşiv) 1 aday karar geldi.",
      "Soğuk arşivin metninde arama yapılmaz: oradan yalnız canlı aramada künyesi çıkan kararlar okunur (bu soruda 3 karar).",
      "Soğuk arşivde en yeni Yargıtay kararı 2 Kasım 2021 tarihlidir, yüklü Danıştay kararı yok; daha yeni kararın metni yalnız sıcak arşivden ya da tek bir canlı istekle okunabilir.",
      "Canlı kaynak son altı ay (15 Aralık 2027 – 15 Haziran 2028) için 1 karar bildirdi; bu, kaynağın kendi toplamıdır, okunan karar sayısı değildir.",
      "Soğuk arşivin kapsadığı dönem canlı kaynakta ayrıca arandı (Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar). Kaynak 3 karar bildirdi, 3 künye alındı (en eskisi 1 Eylül 2021). 3 Kasım 2021 – 14 Aralık 2027 dönemi aranmadı: yil_bas ve yil_bit ile sorun.",
      "Son iki ayın kararları kaynakta eksik yayımlanmış olabilir.",
      "Canlı arama yalnız Yargıtay ve Danıştay kararlarını kapsar; Anayasa Mahkemesi kararları yalnız sıcak arşivden gelir.",
      "Gösterilen kararların andığı maddeler (dayanak_durumu): Karardan sonraki tarihi taşıyan değişiklik notu olan madde var: kapsam «parca» ise maddenin yalnız bir bölümü değişmiştir; bu bölümün kararda uygulanan bölüm olup olmadığına bakılmadı.",
    ]);
    expect(s.soylenemeyen).toEqual([
      "Bu kararların aynı hukuki soruyu çözdüğü doğrulanmadı; sonuç farkı olay farkından doğmuş olabilir.",
      "Sayılar yalnız metni okunan kararlar içindir: bütün kararların oranı değildir, bir davanın nasıl sonuçlanacağını göstermez.",
      "Maddenin istisnaları yalnız belirli sözlerle («ancak», «şu kadar ki», «saklıdır», «uygulanmaz», «hariç», «dışında») aranır ve madde başına en çok 3 cümle yazılır; burada yazmayan istisna olabilir, maddenin tam metnini okuyun.",
    ]);
    expect(zarf.sorgu_yorumu.notlar).toEqual([]);
    expect(zarf.uyari).toEqual(["underlying_norm_amended"]);
    expect(zarf.kaynaklar_durumu.map((k) => [k.kaynak, k.durum, k.toplam])).toEqual([["arsiv", "tamam", 4], ["bedesten", "tamam", 1]]);
  });

  /** On bir karar: 7 onama, 2 bozma, 1 genel kurul, 1 süre reddi. Türlerin en yenileri alınınca iki onama dışarıda kalır. */
  const ON_BIR: ListeKarari[] = [
    ...Array.from({ length: 7 }, (_, i) => ({ tarih: `2020-01-0${i + 1}` })),
    { tur: "bozma", hukum: BOZMA, tarih: "2019-05-02" }, { tur: "bozma", hukum: BOZMA, tarih: "2012-05-02" },
    { tur: "bozma", hukum: "direnme kararının BOZULMASINA", tarih: "2018-05-02", kunye: { daire: "Hukuk Genel Kurulu" } },
    { tur: "istemin_reddi", hukum: RET, tarih: "2011-05-02" },
  ];
  const PAY_SOZU = "Madde listesindeki kararlar her sonuç türünden en yeniler alınarak seçildi: gruplardaki karar sayıları türlerin payını göstermez; sayılar için dagilim bölümüne bakın.";
  const YALNIZ_ARAMA = "Madde listesinden karar gelmedi: bu yanıttaki kararlar yalnız aramalardan geldi.";

  test("yalniz_maddede_adaylar_listeden_gelir", async () => {
    const k = await listeKur(ON_BIR);
    const { zarf, s, istekler } = await calistir({ ...MADDE, boyut: 5 });
    expect(grupOzeti(s)).toEqual({ onama: 5, bozma: 2, istemin_reddi: 1 });
    expect(s.sonuc_gruplari).toMatchObject({ durum: "tamam", veri: { okunan: 9, okunamayan: 0 } });
    expect(gosterilenKimlikler(s)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => korpusKimligi(k[i]!)).sort());
    expect(s.ust_kararlar.veri!.kararlar.map((x) => x.kunye.kimlik)).toEqual([korpusKimligi(k[9]!)]);
    expect(gosterilenler(s).every((x) => x.kunye.kaynak_kolu === "arsiv_soguk" && x.kunye.tamlik === "tam")).toBe(true);
    expect(istekler.map((i) => i.islem)).toEqual(["ara"]);
    expect(s.dagilim.veri![0]!.payda).toBe(11);
    expect(s.kapsam).toContain("Arşivde bu maddeyi anan 11 karar sayılmış; her sonuç türünün en yenilerini bulmak için 11 tanesine bakıldı, her türden en çok 5 karar, ayrıca en çok 3 kurul kararı okundu (bu soruda 9 karar).");
    // Aramaya özgü çekince yalnız aramalar için söylenir; soğuk arşivden okunanlar yok sayılmaz.
    expect(s.kapsam).toContain("Konu verilmediği için canlı aramada ve sıcak arşivde kanunun adı ve madde numarası konu gibi arandı; maddeyi başka yazımla anan kararlar bu aramalardan gelmemiş olabilir.");
    expect(s.kapsam.join(" ")).not.toMatch(/Aday karar çıkmadı|soğuk arşive bakılamadı|yapılmaz: oradan yalnız/);
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: 9 });
  });

  test("turden_secilen_kararlarin_sayisi_pay_degildir", async () => {
    await listeKur(ON_BIR);
    const { s } = await calistir(MADDE);
    expect(s.soylenemeyen).toContain(PAY_SOZU);
    expect(s.dagilim.veri![0]!.tur_toplamlari).toMatchObject({ onama: 7, bozma: 3, istemin_reddi: 1 }); // gruptaki 5 onama, sayılan 7'nin yerine geçmez
    expect((await calistir({ ...MADDE, ...TAHLIYE })).s.soylenemeyen).not.toContain(PAY_SOZU);
  });

  test("konu_varsa_liste_kullanilmaz", async () => {
    const soru = { ...MADDE, ...TAHLIYE };
    const kunyeler = await sogukKur(ON_BIR, 500);
    const once = await calistir(soru);
    await sayimaYaz(kunyeler, ON_BIR);
    const { s, istekler } = await calistir(soru);
    expect(s.dagilim.veri![0]!.payda).toBe(11);
    expect(istekler).toHaveLength(2);
    for (const b of BOLUMLER) if (b !== "dagilim") expect(s[b], b).toEqual(once.s[b]);
    expect(s.kapsam.filter((c) => !c.startsWith("Dağılım sayımının sınırları: "))).toEqual(once.s.kapsam);
  });

  test("liste_yeterliyse_ikinci_canli_arama_yok", async () => {
    await listeKur(ON_BIR.slice(0, 5));
    const donemler = async (g: Record<string, unknown> = {}) => {
      const r = await calistir({ ...MADDE, ...g });
      return { ...r, donem: r.istekler.map((i) => [govde(i)["tarih_bas"], govde(i)["tarih_bit"], (i.baslama_siniri_ms ?? 0) > 4_000]) };
    };
    const [ALTI_AY_ONCE, BUGUN] = [expect.stringMatching(/^2026-/), expect.stringMatching(/^2027-/)];
    const yeterli = await donemler();
    expect(yeterli.donem).toEqual([[ALTI_AY_ONCE, BUGUN, false]]);
    // Arşivin bittiği günle son altı ay arasına kimse bakmadı: yolu yazar.
    expect(yeterli.s.kapsam.join(" ")).toMatch(/Arşivin kapsadığı dönem canlı kaynakta ayrıca aranmadı, arşivdeki madde listesi kullanıldı\. 6 Ocak 2020 – \d+ \S+ 2026 dönemi canlı kaynakta aranmadı: yil_bas ve yil_bit ile sorun\./);
    expect(yeterli.s.soylenemeyen.join(" ")).toMatch(/Canlı kaynakta 6 Ocak 2020 – \d+ \S+ 2026 dönemi aranmadığı için bu yanıt, o dönemde karar olmadığını göstermez\./);
    expect(yeterli.s.sonuc_gruplari).toMatchObject({ durum: "tamam", neden: null });
    // Yıl verildi: tek arama arşivden sonrasınındır ve jetonunu bekler; ikisinin arası boş kalmaz.
    const yilli = await donemler({ yil_bas: 2020 });
    expect(yilli.donem).toEqual([["2020-01-06", BUGUN, true]]);
    expect(yilli.s.kapsam).toContain("Arşivin kapsadığı dönem canlı kaynakta ayrıca aranmadı, arşivdeki madde listesi kullanıldı.");
    expect(yilli.s.soylenemeyen.join(" ")).not.toContain("aranmadığı için");
    // Dört aday yetmez: arşivin dönemi de aranır, liste yine okunur.
    await SOGUK.prepare("DELETE FROM kunye").run();
    await listeKur(ON_BIR.slice(0, 4));
    const az = await donemler();
    expect(az.donem).toEqual([[undefined, expect.stringMatching(/^2020-01-0/), true], [ALTI_AY_ONCE, BUGUN, false]]);
    expect(az.s.sonuc_gruplari.veri!.okunan).toBe(4);
    expect(az.s.kapsam.join(" ")).not.toContain("ayrıca aranmadı");
  });

  test("liste_arsivin_seyrek_kuyrugunu_da_gorur", async () => {
    // Sınırdan yeni beş kararın beşi de maddeyi anar: listeden okunurlar, arşive eksik bakılmış olmaz.
    await sogukKur(Array.from({ length: BOYUT_AZAMI }, () => ({ tarih: "2019-10-01" })));
    await listeKur(ON_BIR.slice(0, 5));
    const { s, istekler } = await calistir({ ...MADDE, daire: "Yargıtay" });
    expect(istekler.filter((i) => i.islem === "ara")).toHaveLength(1);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(5);
    expect(s.kapsam.join(" ")).toContain("Yargıtay arşivinde 1 Ekim 2019 tarihinden sonra yalnız 5 karar vardır");
    expect(s.kapsam.join(" ")).toContain("2 Ekim 2019 – ");
    expect(s.soylenemeyen.join(" ")).not.toContain("Arşive eksik bakıldığı için");
  });

  test("listeden_ve_canlidan_gelen_karar_bir_kez_okunur_linki_canlidan", async () => {
    const k = await listeKur(ON_BIR.slice(0, 5));
    // İlki canlıda, ikincisi sıcakta da var.
    await sicakYaz(sicakKunye(9, { daire: k[1]!.daire, esas_no: k[1]!.esas_no, karar_no: k[1]!.karar_no, karar_tarihi: k[1]!.karar_tarihi }), metin(ONAMA, k[1]!.karar_tarihi!, TBK_352));
    let metinOkuma = 0;
    const kova = { get: (a: string, o?: R2GetOptions) => (a.startsWith("t8g8-") && metinOkuma++, R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const { s } = await calistir({ ...MADDE, boyut: 5 }, hepsine(arama([canliEsi(k[0]!)])), { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(s.sonuc_gruplari.veri!.okunan).toBe(5);
    expect(grupOzeti(s)).toEqual({ onama: 5 });
    expect(metinOkuma).toBe(4); // sıcaktaki soğuktan okunmaz
    const canlidan = gosterilenler(s).find((x) => x.kunye.kimlik === "bedesten:yargitay7500")!;
    expect(canlidan.kunye).toMatchObject({ resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/yargitay7500", resmi_link_turu: "belge", es_kimlikler: [korpusKimligi(k[0]!)] });
    const sicaktan = gosterilenler(s).find((x) => x.kunye.kimlik === "yargitay:S9")!;
    expect(sicaktan.kunye.es_kimlikler).toEqual([korpusKimligi(k[1]!)]);
    expect(sicaktan.kunye.kaynak_kolu).not.toBe("canli");
    expect(s.kapsam.join(" ")).toContain("okundu (bu soruda 5 karar)");
    // Canlıda da çıkan liste kararı «listedekiler dışında» sayılmaz.
    expect(s.kapsam.join(" ")).toContain("madde listesindekiler dışında oradan yalnız canlı aramada künyesi çıkan kararlar okunur (bu soruda 0 karar).");
    expect(s.canli.veri!.kunyeler).toEqual([]);
  });

  test("aralikla_anilan_madde_elenmez", async () => {
    const ARALIK = "6098 sayılı Türk Borçlar Kanununun 350 ila 355. maddeleri uygulanmıştır.";
    const [k] = await listeKur([{ anlati: ARALIK }]);
    const { s } = await calistir(MADDE, hepsine(arama([canliEsi(k!)])));
    expect(s.sonuc_gruplari.veri!.okunan).toBe(1);
    expect(s.kapsam.join(" ")).not.toContain("sayılmadı");
    // Aynı metin yalnız aramadan gelince de elenmez: süzgeç aralığın içini tanır.
    await R2.delete("sayim/guncel.json");
    sayimOnbelleginiBosalt();
    const aramadan = (await calistir(MADDE, hepsine(arama([canliEsi(k!)])))).s;
    expect(aramadan.sonuc_gruplari.veri!.okunan).toBe(1);
    expect(aramadan.kapsam.join(" ")).not.toContain("sayılmadı");
  });

  test("usul_maddesinde_eski_yol", async () => {
    const usul = { maddeler: [{ kanun_no: "6100", madde: "353" }] };
    const kararlar = ON_BIR.map((x) => ({ ...x, maddeler: [], usul: ["6100/353"] }));
    const kunyeler = await sogukKur(kararlar, 500);
    const once = await calistir(usul);
    await sayimaYaz(kunyeler, kararlar);
    const { s, istekler } = await calistir(usul);
    expect(s.dagilim.veri![0]!.payda).toBe(11);
    expect(istekler).toHaveLength(2);
    for (const b of BOLUMLER) if (b !== "dagilim") expect(s[b], b).toEqual(once.s[b]);
    expect(s.kapsam.filter((c) => !c.startsWith("Dağılım sayımının sınırları: "))).toEqual(once.s.kapsam);
  });

  const HMK_353 = "6100 sayılı Hukuk Muhakemeleri Kanununun 353. maddesi uygulanmıştır.";
  const USUL_SOZU = "Usul maddesini anan kararların listesi tutulmaz (6100 m.353): onlar için yalnız aramalara bakıldı.";
  /** Sekiz bozma usul maddesini, altı onama 6098 m.352'yi anar: kararın türü hangi maddeden geldiğini gösterir. Canlı kaynak arşivin döneminde yalnız ilk maddenin kararlarını bildirir. */
  async function karisikSahne() {
    const usuller: ListeKarari[] = Array.from({ length: 8 }, (_, i) => ({ tur: "bozma", hukum: BOZMA, tarih: `2019-03-0${i + 1}`, anlati: HMK_353, maddeler: [], usul: ["6100/353"] }));
    const k = await listeKur([...usuller, ...Array.from({ length: 6 }, (_, i) => ({ tarih: `2020-01-0${i + 1}`, anlati: TBK_352 }))]);
    return { k, yanit: yanitla(arama([]), arama(k.slice(0, 8).map((x) => canliEsi(x)))) };
  }

  test("usul_maddesi_basta_ise_yanindaki_maddenin_listesi_aramasinin_yerine_gecmez", async () => {
    const { k, yanit } = await karisikSahne();
    const [USUL, M352] = [{ kanun_no: "6100", madde: "353" }, MADDE.maddeler[0]!];
    const { s, istekler } = await calistir({ maddeler: [USUL, M352], boyut: 5 }, yanit);
    // Canlıda aranan ilk maddenin listesi yoktur: arşivin dönemi onun için aranır.
    expect(istekler.map((i) => [i.islem, arsivDonemi(i)])).toEqual([["ara", true], ["ara", false]]);
    expect(grupOzeti(s)).toEqual({ onama: 5, bozma: 8 });
    const onamalar = s.sonuc_gruplari.veri!.gruplar.find((g) => g.tur === "onama")!.kararlar.map((x) => x.kunye.kimlik);
    expect(onamalar.sort()).toEqual([9, 10, 11, 12, 13].map((i) => korpusKimligi(k[i]!)).sort());
    expect(s.kapsam).toEqual(expect.arrayContaining([USUL_SOZU, expect.stringMatching(/^Arşivde 6098 m\.352 maddesini anan 6 karar sayılmış;.*\(bu soruda 5 karar\)\.$/)]));
    expect(s.kapsam.join(" ")).toContain("Soğuk arşivin kapsadığı dönem canlı kaynakta ayrıca arandı");
    expect(s.kapsam.join(" ")).not.toMatch(/ayrıca aranmadı|farklı sonuç bulunamadı/);
    // Listesi yeten madde başta: arama onun içindi, gerekmez; usul maddesinin listesiz olduğu yine yazar.
    const ters = await calistir({ maddeler: [M352, USUL], boyut: 5 }, yanit);
    expect(ters.istekler).toHaveLength(1);
    expect(grupOzeti(ters.s)).toEqual({ onama: 5 });
    expect(ters.s.kapsam).toEqual(expect.arrayContaining([USUL_SOZU, expect.stringContaining("ayrıca aranmadı, arşivdeki madde listesi kullanıldı.")]));
    // Usul maddesinin sayılan bozmaları görülmüştür, dağılım istenmese de.
    expect((await calistir({ maddeler: [M352, USUL], bolumler: ["kararlar"] }, yanit)).s.kapsam[0]).toBe(
      "Sonucu okunan 5 kararın hepsi aynı türde (sonucu okunamayan karar: 0); bu yalnız okunan kararlar içindir. Arşiv sayımında başka sonuç türleri de var: görmek için bolumler alanına dagilim ekleyin.",
    );
  });

  test("ilk_maddenin_kendi_listesi_yetmezse_arsivin_donemi_aranir", async () => {
    const [M352, M353] = [MADDE.maddeler[0]!, { kanun_no: "6098", madde: "353" }];
    const sor = async (maddeler: unknown[], arsiv: ArsivBaglami = ab) => {
      sayimOnbelleginiBosalt();
      const r = await calistir({ maddeler }, undefined, { arsiv });
      return { ...r, arandi: r.istekler.map(arsivDonemi), kapsam: r.s.kapsam.join("\n") };
    };
    const dusenKova = (anahtar: string): ArsivBaglami => ({
      ...ab,
      env: envKur({ ARSIV_PAKET: { get: (a: string, o?: R2GetOptions) => (a.endsWith(kovaAdi(kovaNo(anahtar), "json.gz")) ? Promise.reject(new Error("sahte_r2")) : R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) } }),
    });
    // İlk madde sayılan kararlarda anılmıyor.
    const kunyeler = await listeKur(Array.from({ length: 6 }, () => ({ tarih: "2020-01-05", maddeler: ["6098/353"] })));
    const sifir = await sor([M352, M353]);
    expect(sifir.arandi).toEqual([true, false]);
    expect(sifir.kapsam).toContain("Arşivde 6098 m.353 maddesini anan 6 karar sayılmış;");
    expect(sifir.kapsam).toContain("Sayılan arşiv kararları arasında 6098 m.352 maddesini anan karar bulunamadı; bu, karar olmadığını göstermez.");
    expect((await sor([M353, M352])).arandi).toEqual([false]);
    // İlk maddenin sayımı okunamıyor; ikincinin listesi yeter ama arama ilk maddenindir.
    const dusen = await sor([M352, M353], dusenKova("6098/352"));
    expect(dusen.arandi).toEqual([true, false]);
    expect(dusen.kapsam).toContain("Karar listesi okunamadı (bağlantı kesildi): 6098 m.352 maddesini anan arşiv kararları eksik olabilir.");
    expect(dusen.kapsam).not.toContain("Sayılan arşiv kararları arasında"); // okunamadı: anılmıyor denmez
    expect(dusen.s.sonuc_gruplari).toMatchObject({ durum: "kismi", veri: { okunan: 5 } });
    // İlk maddenin yalnız dört kararı var.
    await sayimaYaz(kunyeler, kunyeler.map((_, i) => ({ maddeler: i < 4 ? ["6098/352", "6098/353"] : ["6098/353"] })));
    expect((await sor([M352, M353])).arandi).toEqual([true, false]);
    await sayimaYaz(kunyeler, kunyeler.map((_, i) => ({ maddeler: i < 5 ? ["6098/352", "6098/353"] : ["6098/353"] })));
    expect((await sor([M352, M353])).arandi).toEqual([false]);
    // Yalnız usul maddesi okunabildi: öbürünün düştüğü adıyla yazar. Usul maddesinin sayımı düşerse liste düşmüş sayılmaz.
    expect(kovaNo("6100/353")).not.toBe(kovaNo("6098/352"));
    const USUL = { kanun_no: "6100", madde: "353" };
    const yalnizUsul = await sor([M352, USUL], dusenKova("6098/352"));
    expect(yalnizUsul.kapsam).toContain("Karar listesi okunamadı (bağlantı kesildi): 6098 m.352 maddesini anan");
    const usulDustu = await sor([M352, USUL], dusenKova("6100/353"));
    expect([usulDustu.arandi, usulDustu.s.dagilim.durum, usulDustu.s.sonuc_gruplari.durum]).toEqual([[false], "kismi", "tamam"]);
    expect(usulDustu.kapsam).not.toContain("Karar listesi okunamadı");
    // Yalnız usul maddesi sorulduysa sayımın düşmesi listenin düşmesi değildir.
    expect((await sor([USUL], sayimEngelli(() => Promise.reject(new Error("sahte_r2"))))).kapsam).not.toContain("Karar listesi okunamadı");
  });

  test("ilk_madde_dagilimda_baska_yazimla_sayilsa_da_taninir", async () => {
    // Kanunun metni arşivde yoktur: `muvakkat 1`, `geçici 1` adıyla sayılır.
    const [MUVAKKAT, GECICI, M353] = [{ kanun_no: "6098", madde: "muvakkat 1" }, { kanun_no: "6098", madde: "geçici 1" }, { kanun_no: "6098", madde: "353" }];
    await listeKur(Array.from({ length: 6 }, () => ({ tarih: "2020-01-05", maddeler: ["6098/geçici 1", "6098/353"] })));
    const sor = async (maddeler: unknown[], arsiv: ArsivBaglami = ab) => (sayimOnbelleginiBosalt(), await calistir({ maddeler }, undefined, { arsiv }));
    expect((await sor([MUVAKKAT, M353])).istekler).toHaveLength(1);
    // İki yazım birlikte istendiyse çevrilmez: sayılan, öbür yazımın kararlarıdır.
    const ikisi = await sor([MUVAKKAT, GECICI]);
    expect(ikisi.istekler).toHaveLength(2);
    expect(ikisi.s.kapsam.join(" ")).toContain("Sayılan arşiv kararları arasında 6098 m.muvakkat 1 maddesini anan karar bulunamadı;");
    // Sayımı okunamadıysa öbür yazımın listesi onun yerine geçmez.
    expect(kovaNo("6098/muvakkat 1")).not.toBe(kovaNo("6098/geçici 1"));
    const kova = { get: (a: string, o?: R2GetOptions) => (a.endsWith(kovaAdi(kovaNo("6098/muvakkat 1"), "json.gz")) ? Promise.reject(new Error("sahte_r2")) : R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const dusen = await sor([MUVAKKAT, GECICI], { ...ab, env: envKur({ ARSIV_PAKET: kova }) });
    expect(dusen.istekler).toHaveLength(2);
    expect(dusen.s.kapsam.join(" ")).toContain("Karar listesi okunamadı (bağlantı kesildi): 6098 m.muvakkat 1 maddesini anan");
  });

  test("sicaktan_da_karar_gelirse_yalniz_listeden_denmez", async () => {
    await listeKur(ON_BIR.slice(0, 5));
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04", TBK_352));
    const { s, istekler } = await calistir(MADDE);
    expect(istekler).toHaveLength(1);
    expect(grupOzeti(s)).toEqual({ onama: 5, bozma: 1 });
    expect([...s.kapsam, ...s.soylenemeyen].join(" ")).not.toMatch(/yalnız arşivdeki madde listesinden|Arşiv kararları her sonuç türünden/);
    expect(s.soylenemeyen).toContain(PAY_SOZU);
  });

  test("sinirin_disinda_kalan_turler_yazar", async () => {
    const turler = SONUC_TURLERI.filter((t) => t !== "okunamadi");
    const maddeler = ["1", "2", "3"].map((madde) => ({ kanun_no: "6098", madde }));
    await listeKur(maddeler.flatMap(({ madde }) => turler.map((tur) => ({ tur, tarih: "2020-01-05", maddeler: [`6098/${madde}`] }))));
    const { s } = await calistir({ maddeler });
    expect(s.kapsam).toContainEqual(expect.stringMatching(new RegExp(`^Arşivde 6098 m\\.1, .*listeden en çok 30 karar alınır\\)\\. Bu sınır yüzünden hiç kararı alınmayan türler: ${turler.slice(10).join(", ")}\\.$`)));
  });

  test("hicbirinin_sonucu_okunamadiysa_nedeni_yazar", async () => {
    await listeKur(Array.from({ length: 6 }, () => ({ tur: "okunamadi" as const, tarih: "2020-01-05" })));
    const { s, istekler } = await calistir(MADDE);
    expect(istekler).toHaveLength(2);
    expect(s.kapsam).toEqual(expect.arrayContaining(["Arşivde bu maddeyi anan 6 karar sayılmış; hiçbirinin sonucu okunamadığı için listeden karar alınmadı.", YALNIZ_ARAMA]));
    // Yanındaki maddenin kararları listelendi: sonuçsuz kalan adıyla yazar.
    await SOGUK.prepare("DELETE FROM kunye").run();
    await listeKur(Array.from({ length: 12 }, (_, i) => ({ tarih: "2020-01-05", ...(i < 6 ? { tur: "okunamadi" as const } : { maddeler: ["6098/353"] }) })));
    const ikili = (await calistir({ maddeler: [...MADDE.maddeler, { kanun_no: "6098", madde: "353" }] })).s;
    expect(ikili.sonuc_gruplari.veri!.okunan).toBe(5);
    expect(ikili.kapsam).toContain("Hiçbirinin sonucu okunamadığı için 6098 m.352 maddesini anan kararlar listeden alınmadı.");
  });

  test("dagilim_istenmese_de_sayilan_baska_tur_varken_farkli_sonuc_bulunamadi_denmez", async () => {
    // Sayımda 3 onama, 4 bozma; listenin künyeleri okunamıyor, arama yalnız onamaları getiriyor.
    const kunyeler = await listeKur([...Array.from({ length: 3 }, () => ({ tarih: "2020-01-05", anlati: TBK_352 })), ...Array.from({ length: 4 }, () => ({ tur: "bozma" as const, hukum: BOZMA, tarih: "2019-01-05" }))]);
    const arsiv = { ...ab, env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /corpus_id = j\.value/).db }) };
    const ilk = async (g: Record<string, unknown>) => (await calistir({ ...MADDE, ...g }, hepsine(arama(kunyeler.slice(0, 3).map((k) => canliEsi(k)))), { arsiv })).s.kapsam[0];
    const BAS = "Sonucu okunan 3 kararın hepsi aynı türde (sonucu okunamayan karar: 0); bu yalnız okunan kararlar içindir";
    expect(await ilk({ bolumler: ["kararlar"] })).toBe(`${BAS}. Arşiv sayımında başka sonuç türleri de var: görmek için bolumler alanına dagilim ekleyin.`);
    expect(await ilk({})).toBe(`${BAS}, dağılımda başka sonuç türleri de sayıldı.`);
  });

  test("birden_cok_maddenin_listesi_karisir_ve_toplam_oldugu_yazar", async () => {
    await listeKur(ON_BIR.map((x, i) => ({ ...x, maddeler: i % 2 === 0 ? ["6098/352"] : i === 1 ? ["6098/352", "6098/353"] : ["6098/353"] })));
    const { s, istekler } = await calistir({ maddeler: [...MADDE.maddeler, { kanun_no: "6098", madde: "353" }] });
    expect(s.dagilim.veri!.map((d) => d.payda)).toEqual([7, 5]);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(11); // ikisini de anan karar bir kez
    expect(istekler).toHaveLength(1);
    expect(s.kapsam.join(" ")).toContain("Arşivde 6098 m.352 ve 6098 m.353 maddelerini anan kararlar ayrı ayrı sayılmış, toplamları 12 (birden çoğunu anan karar her birinde sayılır); her sonuç türünün en yenilerini bulmak için 12 tanesine bakıldı, her maddede her türden en çok 5 karar, ayrıca en çok 3 kurul kararı okundu (bu soruda 11 karar).");
  });

  test("daire_ve_yil_listeye_uygulanir", async () => {
    const k = await listeKur([
      { tarih: "2019-02-02" },
      { tarih: "2019-03-02" },
      { tarih: "2021-03-02", kunye: { daire: "12. Hukuk Dairesi" } },
      { tarih: "2020-03-02", kunye: { corpus_id: "danistay:1", source: "danistay", daire: "6. Daire" } },
      { tur: "ihlal", tarih: "2018-03-02", hukum: "mülkiyet hakkının İHLAL EDİLDİĞİNE", kunye: { corpus_id: "aym_bb:1", source: "aym_bb", daire: "İkinci Bölüm", esas_no: "2015/77", karar_no: "" } },
    ]);
    const beklenen: [Record<string, unknown>, number[]][] = [
      [{}, [0, 1, 2, 3, 4]],
      [{ daire: "3. HD" }, [0, 1]],
      [{ daire: "Yargıtay" }, [0, 1, 2]],
      [{ daire: "Danıştay" }, [3]],
      [{ daire: "Danıştay 6. Daire" }, [3]],
      [{ daire: "AYM" }, [4]],
      [{ daire: "AYM 2. Bölüm" }, [4]],
      [{ yil_bas: 2020 }, [2, 3]],
      [{ yil_bit: 2018 }, [4]],
      [{ daire: "3. HD", yil_bas: 2020 }, []],
    ];
    for (const [g, sira] of beklenen) {
      const ad = JSON.stringify(g);
      const { s } = await calistir({ ...MADDE, ...g, boyut: 5 });
      expect(gosterilenKimlikler(s), ad).toEqual(sira.map((i) => korpusKimligi(k[i]!)).sort());
      // Liste ile dağılım aynı kararları seçer.
      expect(s.dagilim.veri![0]!.payda, ad).toBe(sira.length);
      const suzgec = Object.keys(g).length === 0 ? "" : " ve süzgece uyan";
      expect(s.kapsam.join(" "), ad).toContain(sira.length === 0 ? "Sayılan arşiv kararları arasında bu maddeyi anan ve süzgece uyan karar bulunamadı; bu, karar olmadığını göstermez." : `Arşivde bu maddeyi anan${suzgec} ${sira.length} karar sayılmış;`);
    }
    // Yalnız Anayasa Mahkemesi sorulduysa öbür iki mahkemenin yokluğu eksiklik gibi yazılmaz.
    const aym = (await calistir({ ...MADDE, daire: "AYM" })).s.kapsam;
    expect(aym).toContain("Sayılan 1 karar: Anayasa Mahkemesi 1.");
    expect(aym.join(" ")).not.toContain("Yargıtay ve Danıştay kararı sayılamadı");
  });

  test("dagilim_istenmese_de_liste_calisir_maddenin_adi_dagilimdaki_addir", async () => {
    // `geçici 1` kanunda `muvakkat 1` diye yazılıysa ikisi de aynı kararları seçer.
    await listeKur(ON_BIR.map((x) => ({ ...x, maddeler: ["6098/geçici 1"] })));
    const { s } = await calistir({ maddeler: [{ kanun_no: "6098", madde: "muvakkat 1" }], bolumler: ["kararlar"] });
    expect(s.dagilim.durum).toBe("istenmedi");
    // İstenmemiş bölüme yollanmaz.
    expect(s.soylenemeyen.join(" ")).toContain("sayılar için bolumler alanına dagilim ekleyin.");
    expect(s.soylenemeyen).not.toContain(PAY_SOZU);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(9);
    expect(s.kapsam.join(" ")).not.toContain("Dağılım sayımının sınırları");
  });

  test("liste_dusunce_obur_kollar_doner_ve_soylenir", async () => {
    const yanit = await aramaSahnesi();
    const once = await calistir(MADDE, yanit);
    const kunyeler = await sogukKur(ON_BIR, 800);
    await sayimaYaz(kunyeler, ON_BIR);
    const SOZ = "Karar listesi okunamadı (bağlantı kesildi): bu maddeyi anan arşiv kararları eksik olabilir.";
    const kunyesiz = { ...ab, env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /corpus_id = j\.value/).db }) };
    for (const [ad, arsiv, dagilim] of [["künyeler", kunyesiz, "tamam"], ["sayım", sayimEngelli(() => Promise.reject(new Error("sahte_r2"))), "yapilamadi"]] as const) {
      sayimOnbelleginiBosalt();
      const { zarf, s, istekler } = await calistir(MADDE, yanit, { arsiv });
      expect(s.dagilim.durum, ad).toBe(dagilim);
      expect(grupOzeti(s), ad).toEqual(grupOzeti(once.s));
      expect(gosterilenKimlikler(s), ad).toEqual(gosterilenKimlikler(once.s));
      expect(istekler.map((i) => i.islem), ad).toEqual(["ara", "ara"]);
      expect(s.kapsam, ad).toEqual(expect.arrayContaining([SOZ, YALNIZ_ARAMA]));
      expect(s.sonuc_gruplari, ad).toMatchObject({ durum: "kismi", neden: expect.stringContaining("maddeyi anan kararların listesi okunamadı (bağlantı kesildi)") });
      expect(s.soylenemeyen, ad).not.toContain(PAY_SOZU);
      expect(zarf.kaynaklar_durumu, ad).toContainEqual(expect.objectContaining({ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi" }));
    }
    expect(gunlukler.filter((g) => g.includes("karsi_tez"))).not.toHaveLength(0);
    expect(gunlukler.filter((g) => g.includes("karsi_tez") && /6098|m\.352|korpus|yargitay/.test(g))).toEqual([]);
  });

  test("istinaf_sayilmadiysa_yanit_soyler_ve_istinaf_dairesine_sifir_yazmaz", async () => {
    const SOZ = "İstinaf kararları bu sayımda yoktur.";
    const EMSALSIZ = BUTUN_KAYNAKLAR.filter((k) => k !== "emsal");
    const kunyeler = await sogukKur(ON_BIR, 500);
    const sor = async (sayilan: readonly string[], g: Record<string, unknown> = {}): Promise<{ s: KarsiTezSonucu; metin: string }> => {
      await sayimaYaz(kunyeler, ON_BIR, sayilan);
      const { s } = await calistir({ ...MADDE, ...g });
      return { s, metin: JSON.stringify(s) };
    };
    const tam = await sor(BUTUN_KAYNAKLAR);
    expect(tam.metin).not.toContain("bu sayımda yoktur");
    const eksik = await sor(EMSALSIZ);
    expect(eksik.s.dagilim.veri![0]!.kapsam).toContain(` İlk derece kararları sayıya girmez. ${SOZ} Sayım günü`);
    expect(eksik.metin.split(SOZ)).toHaveLength(2); // bir kez
    // Yalnız sayımın söylediği değişir.
    expect(eksik.metin.replace(`${SOZ} `, "")).toBe(tam.metin.replace("istinaf ve ilk derece 1 karar, ", ""));
    // Dağılım istenmediyse söz listenin yanındadır: o da sayılan kararları söyler.
    const yalnizListe = await sor(EMSALSIZ, { bolumler: ["kararlar"] });
    expect(yalnizListe.s.kapsam).toEqual(expect.arrayContaining([expect.stringContaining("Arşivde bu maddeyi anan 11 karar sayılmış;"), SOZ]));
    expect((await sor(BUTUN_KAYNAKLAR, { bolumler: ["kararlar"] })).metin).not.toContain("bu sayımda yoktur");

    // Arşivde künyesi duran ama sayılmamış istinaf dairesi.
    const daire = "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi";
    await sogukKur([{ kunye: { source: "emsal", daire } }], 900);
    for (const bolumler of [undefined, ["dagilim"]]) {
      const d = await sor(EMSALSIZ, { daire, ...(bolumler === undefined ? {} : { bolumler }) });
      expect(d.s.dagilim).toMatchObject({ durum: "yapilamadi", neden: expect.stringMatching(/^o mahkemenin kararları bu sayımda yoktur \(sayılan arşiv: Yargıtay 11 karar/), veri: null });
      expect(d.metin).not.toMatch(/anılmıyor|"payda"|maddeyi anan ve süzgece uyan/);
    }
    expect((await sor(BUTUN_KAYNAKLAR, { daire, bolumler: ["dagilim"] })).s.dagilim).toMatchObject({ durum: "bos", neden: expect.stringMatching(/^o dairenin sayılan kararlarında bu madde anılmıyor/), veri: [{ payda: 0 }] });
  });

  test("maddelerden_biri_okunamazsa_oburunun_listesi_gelir_ve_eksik_soylenir", async () => {
    await listeKur(ON_BIR.map((x, i) => ({ ...x, maddeler: [i < 5 ? "6098/352" : "6098/353"] })));
    const dusen = kovaAdi(kovaNo("6098/353"), "json.gz");
    const kova = { get: (a: string, o?: R2GetOptions) => (a.endsWith(dusen) ? Promise.reject(new Error("sahte_r2")) : R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const { s } = await calistir({ maddeler: [...MADDE.maddeler, { kanun_no: "6098", madde: "353" }] }, undefined, { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(s.dagilim).toMatchObject({ durum: "kismi", neden: expect.stringContaining("sayımı okunamadı: 6098 m.353") });
    expect(s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: expect.stringContaining("listesi okunamadı"), veri: { okunan: 5 } });
    expect(s.kapsam[0]).toBe("Sonucu okunan 5 kararın hepsi aynı türde (sonucu okunamayan karar: 0); bu yalnız okunan kararlar içindir."); // okunamayan maddenin kararları başka türde
    expect(s.kapsam.join(" ")).toMatch(/Arşivde 6098 m\.352 maddesini anan 5 karar sayılmış;.*Karar listesi okunamadı \(bağlantı kesildi\): 6098 m\.353 maddesini anan arşiv kararları eksik olabilir\./);
  });

  test("arsivin_son_gunu_okunamazsa_da_liste_yeter", async () => {
    // Son gün yalnız arşivin dönemini aramak için gerekir; kararlar listeden geldiyse eksik sayılmaz.
    await listeKur(ON_BIR.slice(0, 5));
    const { s, istekler } = await calistir(MADDE, undefined, { arsiv: { ...ab, env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db }) } });
    expect(istekler).toHaveLength(1);
    expect(s.sonuc_gruplari).toMatchObject({ durum: "tamam", neden: null, veri: { okunan: 5 } });
    expect(s.kapsam.join(" ")).toMatch(/madde listesi kullanıldı\. \d+ \S+ 2026 tarihine kadarki dönem canlı kaynakta aranmadı: yil_bas ve yil_bit ile sorun\./);
    // Yıl verildiyse tek arama o yılların bütününe bakar: aranmayan dönem yoktur.
    const yilli = await calistir({ ...MADDE, yil_bas: 2020 }, undefined, { arsiv: { ...ab, env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db }) } });
    expect(yilli.istekler.map((i) => govde(i)["tarih_bas"])).toEqual(["2020-01-01"]);
    expect(yilli.s.kapsam.join(" ")).not.toMatch(/dönem[i ].*canlı kaynakta aranmadı: yil_bas/);
  });

  test("dagilimda_baska_tur_varken_farkli_sonuc_bulunamadi_denmez", async () => {
    const esler = (await sogukKur([{}, {}, {}])).map((k) => canliEsi(k));
    const oku = async (g: Record<string, unknown>) => (await calistir({ ...HEPSI, ...g }, hepsine(arama(esler)))).s.kapsam;
    const ESKI = "Bu kapsamda farklı sonuç bulunamadı: sonucu okunan 3 kararın hepsi aynı türde (sonucu okunamayan karar: 0).";
    expect((await oku({}))[0]).toBe(ESKI);
    await sayimYaz(["6098/352"], 30);
    expect((await oku({}))[0]).toBe("Sonucu okunan 3 kararın hepsi aynı türde (sonucu okunamayan karar: 0); bu yalnız okunan kararlar içindir, dağılımda başka sonuç türleri de sayıldı.");
    expect((await oku({ bolumler: ["kararlar"] }))[0]).toBe(ESKI); // konu verildi: dağılım istenmedikçe okunmaz
    await sayimYaz(["6098/352"], 30, 30, { tur: "onama" });
    expect((await oku({}))[0]).toBe(ESKI);
    await sayimYaz(["6098/352"], 30, 30, { tur: "okunamadi" });
    expect((await oku({}))[0]).toBe(ESKI); // sonucu okunamayan başka tür sayılmaz
  });

  test("kirk_metin_siniri_asilmaz", async () => {
    // Listede sekiz türden 48 karar: 30'u alınır. Kalan 10 yer aramalardan gelenlerindir.
    const TURLER = SONUC_TURLERI.slice(0, 8);
    const listedekiler = await listeKur(Array.from({ length: 48 }, (_, i) => ({ tur: TURLER[i % 8]!, tarih: `2020-02-${10 + (i % 18)}` })));
    const oburleri = await sogukKur(Array.from({ length: 45 }, () => ({ anlati: TBK_352 })), 700);
    const okunan = new Map<string, number>();
    const kova = { get: (a: string, o?: R2GetOptions) => (a.startsWith("t8g8-") && okunan.set(a, (okunan.get(a) ?? 0) + 1), R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const { s, istekler } = await calistir(MADDE, hepsine(arama([...listedekiler.slice(-3), ...oburleri].map((k) => canliEsi(k)))), { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(s.kapsam.join(" ")).toContain("künyesi çıkan kararlar okunur (bu soruda 45 karar).");
    expect([okunan.get(listedekiler[0]!.paket), okunan.get(oburleri[0]!.paket)]).toEqual([30, 10]);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(40);
    expect(s.kapsam.join(" ")).toContain("okundu (bu soruda 30 karar; listeden en çok 30 karar alınır)");
    expect(s.kapsam.join(" ")).toContain("Okuma sınırı");
    expect(istekler).toHaveLength(1);
  });
});

describe("canlı istek payı", () => {
  /** Arşiv 2021'de biter; canlının son altı ayı arşivde yoktur. */
  async function eskiArsiv(): Promise<{ eskiler: SogukKunye[]; yeniler: Kunye[] }> {
    const eskiler = await sogukKur([{ hukum: ONAMA, tarih: "2021-11-02" }, { hukum: BOZMA, tarih: "2021-10-01" }]);
    await sogukKur([{ tarih: "2026-03-11", kunye: { corpus_id: "danistay:1", source: "danistay", daire: "6. Daire" } }], 50);
    return { eskiler, yeniler: [yeniKunye(1, { karar_tarihi: "2027-02-08" }), yeniKunye(2), yeniKunye(3, { karar_tarihi: "2027-02-09" })] };
  }
  const eskiEsleri = (eskiler: readonly SogukKunye[]): Kunye[] => eskiler.map((k) => canliEsi(k));

  test("once_arsivin_donemi_sonra_yeni_kararlar_toplam_ucu_asmaz", async () => {
    const { eskiler, yeniler } = await eskiArsiv();
    const { s, istekler } = await calistir(TAHLIYE, yanitla(arama(yeniler, 40), arama(eskiEsleri(eskiler), 900)));
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "ara", "getir"]);
    expect(istekler.slice(0, 2).map((i) => [govde(i)["tarih_bas"], govde(i)["tarih_bit"]])).toEqual([[undefined, "2021-11-02"], [expect.stringMatching(/^2026-/), expect.stringMatching(/^2027-/)]]);
    expect(govde(istekler[2]!)).toEqual({ document_id: "92" }); // en yeni karar
    expect(s.canli.veri!.istek_sayisi).toBe(3);
    expect(grupOzeti(s)).toEqual({ onama: 1, bozma: 1, istemin_reddi: 1 });
    expect(s.kapsam.join(" ")).toMatch(/2 Kasım 2021.*11 Mart 2026/);
    expect(s.kapsam.join(" ")).toMatch(/ayrıca arandı \(Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar\)\. Arşive eksik bakıldı: kaynak 900 karar bildirdi, yalnız en yeni 2 künye alındı \(1 Ekim 2021 – 2 Kasım 2021 dönemi\), daha eskilerine bakılmadı\. 2020 ve öncesi için yil_bit alanına 2020 yazın; 1 Ekim 2021 ve öncesindeki 2021 kararları için karar_ara aracına aynı konuyu ve tarih aralığını yazın \(tarih_bas: 2021-01-01, tarih_bit: 2021-10-01, boyut: 100\)\. 98 kararın künyesi okunamadı\. 3 Kasım 2021 – \d+ \S+ 2026 dönemi aranmadı: yil_bas ve yil_bit ile sorun\. 11 Mart 2026 tarihine kadarki Danıştay kararları için daire alanına Danıştay yazın; sonrası arşivde yoktur\./);
  });

  test("her_istek_baslama_siniri_tasir", async () => {
    const { eskiler, yeniler } = await eskiArsiv();
    const { istekler } = await calistir(TAHLIYE, yanitla(arama(yeniler, 40), arama(eskiEsleri(eskiler), 900)));
    const [arsivin, yenilerin, getirin] = istekler.map((i) => i.baslama_siniri_ms);
    expect(arsivin).toBeGreaterThan(24_000); // boş kovada bir dolumdan (22 sn) uzun
    expect(arsivin).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS - 16_000); // yanıtı ve sonraki adımlar sığar
    expect([yenilerin, getirin]).toEqual([4_000, 4_000]); // yeni kararlar ve tek kararlık okuma jeton beklemez
  });

  test("arsivin_donemi_yetiyorsa_getir_gitmez", async () => {
    const { yeniler } = await eskiArsiv();
    // Arşivin son günü (20 Aralık) son altı ayın içindedir: arşivin dönemi o altı aydan önce biter, iki arama aynı günü sormaz.
    const dordu = await sogukKur(Array.from({ length: 4 }, () => ({ tarih: "2026-12-20" })), 100);
    const { istekler, s } = await calistir(TAHLIYE, yanitla(arama([...yeniler, ...eskiEsleri(dordu)]), arama([])));
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "ara"]);
    expect(String(govde(istekler[0]!)["tarih_bit"]) < String(govde(istekler[1]!)["tarih_bas"])).toBe(true);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(4);
    expect(s.canli.veri!.kunyeler.map((k) => k.kimlik)).toEqual(["bedesten:92", "bedesten:93", "bedesten:91"]);
  });

  test("donemler_aranan_mahkemeye_ve_yillara_gore_secilir", async () => {
    const { yeniler } = await eskiArsiv();
    const aramalar = async (g: Record<string, unknown>) => {
      const { istekler } = await calistir({ ...TAHLIYE, ...g }, hepsine(arama(yeniler, 40)));
      return istekler.filter((x) => x.islem === "ara").map((i) => ({ turler: govde(i)["turler"], daire: govde(i)["birim_adi"], bas: govde(i)["tarih_bas"], bit: govde(i)["tarih_bit"] }));
    };
    const [Y, D] = [["YARGITAYKARARI", "KYB"], ["DANISTAYKARAR"]];
    const ALTI_AY = { bas: expect.stringMatching(/^2026-(?:0[89]|1\d)-/), bit: expect.stringMatching(/^2027-/) };
    const ARSIV_Y = { bas: undefined, bit: "2021-11-02" };
    // Mahkeme sorulmadı: ikisi tek istekte, Yargıtay arşivinin son gününe dek.
    expect(await aramalar({})).toEqual([{ turler: [...Y, ...D], daire: undefined, ...ARSIV_Y }, { turler: [...Y, ...D], daire: undefined, ...ALTI_AY }]);
    expect(await aramalar({ daire: "3. HD" })).toEqual([{ turler: Y, daire: "3. Hukuk Dairesi", ...ARSIV_Y }, { turler: Y, daire: "3. Hukuk Dairesi", ...ALTI_AY }]);
    expect(await aramalar({ daire: "Danıştay 6. Daire" })).toEqual([{ turler: D, daire: "6. Daire", bas: undefined, bit: "2026-03-11" }, { turler: D, daire: "6. Daire", ...ALTI_AY }]);
    // Tarih verildiyse iki dönem istenen yılların bütünüdür: ortak gün yoktur, iki mahkeme de aranır.
    expect(await aramalar({ yil_bas: 2020 })).toEqual([{ turler: [...Y, ...D], daire: undefined, bas: "2020-01-01", bit: "2021-11-02" }, { turler: [...Y, ...D], daire: undefined, bas: "2021-11-03", bit: ALTI_AY.bit }]);
    // Bütünü arşivde ya da bütünü arşivden yeni: tek arama.
    expect(await aramalar({ yil_bit: 2019 })).toEqual([{ turler: [...Y, ...D], daire: undefined, bas: undefined, bit: "2019-12-31" }]);
    expect(await aramalar({ yil_bas: 2024 })).toEqual([{ turler: [...Y, ...D], daire: undefined, bas: "2024-01-01", bit: ALTI_AY.bit }]);
  });

  test("danistay_sorusunda_kunyeler_arsivin_dolu_oldugu_gunlerden_alinir", async () => {
    // Arşivin gövdesi 2025'te biter, 2026'dan yalnız 3 karar vardır. Kaynak sorulan dönemin en yeni 100 künyesini verir; 2026'nınkiler arşivde yoktur.
    const danistay = (no: number, tarih: string): SogukKarar => ({ tarih, hukum: "davanın REDDİNE", kunye: { corpus_id: `danistay:${no}`, source: "danistay", daire: "6. Daire" } });
    const govdesi = await sogukKur(Array.from({ length: BOYUT_AZAMI }, (_, i) => danistay(1 + i, "2025-12-16")));
    await sogukKur(Array.from({ length: 3 }, (_, i) => danistay(900 + i, "2026-03-11")), 900);
    const kaynak = [...Array.from({ length: BOYUT_AZAMI }, (_, i) => canliEsi(govdesi[0]!, { kimlik: `bedesten:8${i}`, esas_no: `2025/${i + 1}`, karar_no: `2026/${i + 1}`, karar_tarihi: "2026-02-10", resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/8${i}` })), ...govdesi.map((k) => canliEsi(k))];
    const yanit: Yanit = (i) => {
      if (i.islem === "getir") return HATA;
      const [bas, bit] = [String(govde(i)["tarih_bas"] ?? "1900-01-01"), String(govde(i)["tarih_bit"])];
      const uyan = kaynak.filter((k) => k.karar_tarihi! >= bas && k.karar_tarihi! <= bit);
      return arama(uyan.slice(0, BOYUT_AZAMI), uyan.length);
    };
    const { s, istekler } = await calistir({ ...TAHLIYE, daire: "Danıştay", bolumler: ["kararlar"] }, yanit);
    expect(govde(istekler[0]!)).toMatchObject({ turler: ["DANISTAYKARAR"], tarih_bit: "2025-12-16" });
    expect(s.olculmeyen_kararlar!.veri!.kararlar).toHaveLength(3);
    expect(s.sonuc_gruplari).toMatchObject({ neden: expect.stringMatching(/kararı bulunamadı.*metni okunan 37 karar gösterilmedi.*sonraki adım: sorulan mahkemenin kararları ana listeye girmez.*karar_ara/), veri: { okunan: 0 } });
    expect(s.kapsam[0]).toMatch(/^Ana liste \(sonuc_gruplari\) boş: .*Sonraki adım: sorulan mahkemenin/);
    expect(s.kapsam).toContain("Sayılan 3 karar: Danıştay 3.");
    expect(s.kapsam.join(" ")).toContain("en yeni Danıştay kararı 11 Mart 2026 tarihlidir (Danıştay arşivinde 16 Aralık 2025 tarihinden sonra yalnız 3 karar vardır); daha yeni kararın metni");
    expect(s.kapsam.join(" ")).toMatch(/17 Aralık 2025 – \d+ \S+ 2026 dönemi aranmadı: yil_bas ve yil_bit ile sorun\./);
    // Yıl yazılınca da aynı günde bölünür.
    const yilli = await calistir({ ...TAHLIYE, daire: "Danıştay", yil_bas: 2022, bolumler: ["kararlar"] }, yanit);
    expect(yilli.istekler.filter((i) => i.islem === "ara").map((i) => [govde(i)["tarih_bas"], govde(i)["tarih_bit"]])).toEqual([["2022-01-01", "2025-12-16"], ["2025-12-17", expect.stringMatching(/^2027-/)]]);
    expect(yilli.s.kapsam).toContain("Sayılan 3 karar: Danıştay 3.");
  });

  test("daire_alanina_yazilan_mahkeme_adi_butun_aramalari_o_mahkemeyle_sinirlar", async () => {
    await eskiArsiv();
    const [d] = await sogukKur([{ hukum: "davanın REDDİNE", tarih: "2025-05-05", kunye: { corpus_id: "danistay:9", source: "danistay", daire: "6. Daire", esas_no: "2024/9", karar_no: "2025/9" } }], 60);
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04"));
    await sicakYaz(karar({ kimlik: "aym:BireyselBasvuru:C", kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: null, esas_no: "2015/3", karar_no: null, karar_tarihi: "2015-03-04" }), metin(RET, "2015-03-04"));
    for (const daire of ["Danıştay", "danıştay", " DANIŞTAY "]) {
      const { s, istekler } = await calistir({ ...TAHLIYE, daire, bolumler: ["kararlar"] }, yanitla(arama([], 0), arama([canliEsi(d!)], 1)));
      expect(istekler.map((i) => [govde(i)["turler"], govde(i)["birim_adi"], govde(i)["tarih_bit"]]), daire).toEqual([[["DANISTAYKARAR"], undefined, "2026-03-11"], [["DANISTAYKARAR"], undefined, expect.stringMatching(/^2027-/)]]);
      expect(s.kapsam, daire).toContain("Sayılan 1 karar: Danıştay 1."); // sıcaktaki Yargıtay ve AYM kararları gelmez
      expect(s.kapsam, daire).toContain("Daire alanındaki «Danıştay» mahkeme adı sayıldı: yalnız Danıştay kararları arandı, daire süzgeci uygulanmadı.");
      expect(s.kapsam.join(" "), daire).toContain("ayrıca arandı (Danıştay, 11 Mart 2026 tarihine kadar).");
    }
    const yargitay = await calistir({ ...TAHLIYE, daire: "Yargıtay", bolumler: ["kararlar"] }, hepsine(arama([], 0)));
    expect(yargitay.istekler.map((i) => govde(i)["turler"])).toEqual([["YARGITAYKARARI", "KYB"], ["YARGITAYKARARI", "KYB"]]);
    expect(yargitay.s.kapsam).toContain("Sayılan 1 karar: Yargıtay 1.");
    expect((await calistir({ ...TAHLIYE, daire: "3. HD" })).s.kapsam.join(" ")).not.toContain("mahkeme adı sayıldı");
  });

  test("konuya_yazilan_mahkeme_adi_daire_alanina_yazilmis_gibi_arar", async () => {
    await eskiArsiv();
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04")); // metninde «Yargıtay kararları» geçmez
    const YARGITAYDA = { ...TAHLIYE, daire: "Yargıtay", bolumler: ["kararlar"] };
    const alandan = await calistir(YARGITAYDA, hepsine(arama([], 0)));
    for (const konu of [`${TAHLIYE.konu} Yargıtay kararları`, `Yargıtay ${TAHLIYE.konu}`]) {
      const { s, zarf, istekler } = await calistir({ ...YARGITAYDA, daire: undefined, konu }, hepsine(arama([], 0)));
      expect(istekler.map(govde), konu).toEqual(alandan.istekler.map(govde));
      expect(s.sonuc_gruplari, konu).toEqual(alandan.s.sonuc_gruplari);
      expect(s.sonuc_gruplari.veri!.okunan, konu).toBe(1);
      expect(s.kapsam, konu).toContain("Süzgeç konudan kuruldu: yalnız Yargıtay kararlarına bakıldı.");
      expect(zarf.sorgu_yorumu.notlar.join(" "), konu).toContain("süzgeç konudan kuruldu: daire: Yargıtay");
    }
  });

  test("taninmayan_dairede_arsiv_doneminin_aranmadigi_yazar", async () => {
    const { yeniler } = await eskiArsiv();
    const { s, istekler } = await calistir({ ...TAHLIYE, daire: "Tanınmayan Kurul" }, yanitla(arama(yeniler, 40), HATA));
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "getir"]);
    const NEDEN = "(daire adından hangi mahkemenin arşivine bakılacağı anlaşılamadı)";
    expect(s.kapsam.join(" ")).toContain(`Soğuk arşivin kapsadığı dönem için canlı arama yapılamadı ${NEDEN}`);
    expect(s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: expect.stringContaining(`arşiv döneminin canlı araması yapılamadı ${NEDEN}`) });
  });

  test("canli_bolumu_yeni_aramanindir", async () => {
    const { eskiler, yeniler } = await eskiArsiv();
    const { s, zarf } = await calistir(TAHLIYE, yanitla(arama(yeniler, 40), arama(eskiEsleri(eskiler), 900)));
    expect(s.canli.veri).toMatchObject({ toplam: 40, tarih_bas: expect.stringMatching(/^2026-/), not: expect.stringContaining("yalnız tarih_bas–tarih_bit dönemi") });
    expect(s.kapsam.join(" ")).toMatch(/Canlı kaynak son altı ay \(\d+ \S+ 2026 – \d+ \S+ 2027\) için 40 karar bildirdi/);
    // Arşiv döneminin toplamı kapsamda kendi dönemiyle yazılır, `canli` bölümüne karışmaz.
    expect(s.kapsam.filter((c) => c.includes("900"))).toEqual([expect.stringMatching(/^Soğuk arşivin kapsadığı dönem .* kaynak 900 karar bildirdi, yalnız en yeni 2 künye alındı/)]);
    expect(JSON.stringify({ ...s, kapsam: [] })).not.toContain("900");
    expect(zarf.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "bedesten", toplam: 40 }));
  });

  test("yeni_arama_sifir_arsivinki_kunye_verirse_yazim_ipucu_verilmez", async () => {
    await eskiArsiv();
    // Arşiv döneminin araması bir karar buldu, metni arşivde yok: künye olarak listelenir, konu «yazımı hatalı» sayılmaz.
    const { s, istekler } = await calistir(TAHLIYE, yanitla(arama([], 0), arama([yeniKunye(5, { karar_tarihi: "2021-05-05" })], 1), HATA));
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "ara", "getir"]);
    expect(s.canli).toMatchObject({ durum: "tamam", veri: { toplam: 0, kunyeler: [{ kimlik: "bedesten:95" }] } });
    expect(s.kapsam.join(" ")).not.toMatch(/Aday karar çıkmadı|başka sözcükle/);
    // Metni okunmadı: «yok» değil «okunamadı».
    expect(s.sonuc_gruplari).toMatchObject({ durum: "yapilamadi" });

    const bos = await calistir(TAHLIYE, hepsine(arama([], 0)));
    expect(bos.istekler).toHaveLength(2);
    expect(bos.s.kapsam.join(" ")).toMatch(/Aday karar çıkmadı.*başka sözcükle/);
  });

  test("arsiv_doneminin_aramasi_duserse_yenininki_kalir_ve_soylenir", async () => {
    const { yeniler } = await eskiArsiv();
    const { s, zarf } = await calistir(TAHLIYE, yanitla(arama(yeniler, 40), HATA));
    expect(s.canli).toMatchObject({ durum: "kismi", neden: "arşiv döneminin canlı araması sonuç vermedi (kaynak HTTP 503 hatası verdi)", veri: { toplam: 40 } });
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 40 });
    // İki aramanın nedeni ayrı kalır: yeni arama düşmüş gibi anlatılmaz.
    expect(s.kapsam.join(" ")).toMatch(/40 karar bildirdi.*Soğuk arşivin kapsadığı dönem için canlı arama sonuç vermedi \(kaynak HTTP 503 hatası verdi\)/);
    expect(s.kapsam.join(" ")).not.toMatch(/ayrıca arandı|yeni kararlar.*eksik olabilir/);
    expect(s.sonuc_gruplari.neden).toBe("arşiv döneminin canlı araması sonuç vermedi (kaynak HTTP 503 hatası verdi)");
  });

  test("yeni_arama_duserse_arsivin_kararlari_okunur_ve_soylenir", async () => {
    const { eskiler } = await eskiArsiv();
    const { s, zarf } = await calistir(TAHLIYE, yanitla(HATA, arama(eskiEsleri(eskiler), 900)));
    expect(grupOzeti(s)).toEqual({ onama: 1, bozma: 1 });
    expect(s.canli).toMatchObject({ durum: "yapilamadi", veri: { toplam: null, kunyeler: [], tarih_bas: expect.stringMatching(/^2026-/) } });
    expect(s.canli.neden).toMatch(/^yeni kararların canlı araması sonuç vermedi \(kaynak HTTP 503 hatası verdi\): son altı ay \(.*\) şimdi aranamadı, yalnız arşivin kapsadığı dönem arandı; bu, yeni karar olmadığını göstermez$/);
    expect(s.canli.veri!.not).toBe("tarih_bas–tarih_bit dönemi aranamadığı için toplam boştur.");
    expect(s.soylenemeyen.join(" ")).toMatch(/Son altı ay \(.*\) canlı kaynakta aranamadığı için bu yanıt, o dönemde yeni karar olmadığını göstermez\./);
    expect(s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: "yeni kararların canlı araması sonuç vermedi (kaynak HTTP 503 hatası verdi)" });
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: null });
  });

  test("bir_eslemenin_dusmesi_oburunden_gelen_sayiyi_silmez", async () => {
    const { eskiler, yeniler } = await eskiArsiv();
    const yenideEslesecek = await sogukKur([{ tarih: "2021-11-01" }], 100);
    let esleme = 0;
    const { db } = hataliDb(SOGUK, /kunye_daire_esas/);
    const secici = new Proxy(SOGUK, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (/kunye_daire_esas/.test(sql) && ++esleme === 2 ? db : hedef).prepare(sql);
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const { s } = await calistir(TAHLIYE, yanitla(arama([...yeniler, ...eskiEsleri(yenideEslesecek)]), arama(eskiEsleri(eskiler))), { arsiv: { ...ab, env: envKur({ ARSIV_SOGUK: secici }) } });
    expect(esleme).toBe(2);
    expect(grupOzeti(s)).toEqual({ onama: 1, bozma: 1, istemin_reddi: 1 }); // ilk eşlemeden okunan iki karar ve kaynaktan okunan
    expect(s.kapsam.join(" ")).toMatch(/bu soruda 2 karar\); künyelerin bir bölümü eşlenemedi/);
    expect(s.sonuc_gruplari.durum).toBe("kismi");
  });

  test("arsiv_aramasinin_uyarisi_zarfa_cikar_ve_kunyesi_yinelenmez", async () => {
    await eskiArsiv();
    const numarasiz = yeniKunye(7, { karar_no: null }); // numarasız künye yalnız kimliğiyle tanınır
    const { s, zarf } = await calistir(TAHLIYE, yanitla(arama([numarasiz], 40), arama([numarasiz, yeniKunye(8)], 2, ["eksik_esas_no"]), HATA));
    expect(zarf.uyari).toContain("eksik_esas_no");
    expect(s.canli.veri!.kunyeler.map((k) => k.kimlik).sort()).toEqual(["bedesten:97", "bedesten:98"]);
  });

  test("son_tarih_okunamazsa_yalniz_istenen_pencere_aranir_ve_soylenir", async () => {
    const { yeniler } = await eskiArsiv();
    const arsiv = { ...ab, env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db }) };
    const YAPILAMADI = "canlı araması yapılamadı (arşivin son karar tarihi okunamadı)";
    const KAPSAMDA = "Soğuk arşivin kapsadığı dönem için canlı arama yapılamadı (arşivin son karar tarihi okunamadı)";
    const { s, istekler } = await calistir(TAHLIYE, yanitla(arama(yeniler, 40), HATA), { arsiv });
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "getir"]);
    expect(govde(istekler[0]!)["tarih_bas"]).toMatch(/^2026-/);
    expect(s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: expect.stringContaining(YAPILAMADI), veri: { okunan: 1 } });
    expect(s.ust_kararlar).toMatchObject({ neden: expect.stringContaining(YAPILAMADI) });
    expect(s.kapsam.join(" ")).toMatch(/en yeni Yargıtay kararının tarihi okunamadı \(bağlantı kesildi\)/);
    expect(s.kapsam.join(" ")).toContain(KAPSAMDA);
    // Hiç aday yokken boşluk konunun yazımına bağlanmaz.
    const bos = await calistir(TAHLIYE, yanitla(arama([], 0), HATA), { arsiv });
    expect(bos.s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: expect.stringContaining(YAPILAMADI), veri: { gruplar: [], okunan: 0 } }); // «bos» eksiksiz bakıldığını söylerdi
    expect(bos.s.kapsam.join(" ")).toContain(KAPSAMDA);
    expect(bos.s.kapsam.join(" ")).not.toMatch(/Aday karar çıkmadı|başka sözcükle/);
    expect(bos.s.soylenemeyen.join(" ")).toContain("Arşive eksik bakıldığı için");
    // İstenen yılların bütün künyeleri tek aramada geldiyse arşivin dönemi ayrıca aranmazdı: eksik denmez.
    const tam = await calistir({ ...TAHLIYE, yil_bas: 2015 }, yanitla(arama(yeniler, 3), HATA), { arsiv });
    expect(tam.istekler.filter((i) => i.islem === "ara")).toHaveLength(1);
    expect(tam.s.sonuc_gruplari.durum).toBe("tamam");
  });

  test("arsivde_o_mahkemenin_karari_yoksa_tarih_okunamadi_denmez", async () => {
    await sogukKur([{ tarih: "2026-03-11", kunye: { corpus_id: "danistay:1", source: "danistay", daire: "6. Daire" } }]);
    const { istekler: ikisi } = await calistir(TAHLIYE, hepsine(arama([], 0)));
    expect(govde(ikisi[0]!)["tarih_bit"]).toBe("2026-03-11"); // iki mahkeme birlikte sorulduğunda arşivin dönemini Danıştay belirler
    const { s, istekler } = await calistir({ ...TAHLIYE, daire: "3. HD" }, hepsine(arama([], 0)));
    expect(istekler).toHaveLength(1); // Yargıtay arşivi boş: aranacak dönem yok
    expect(s.sonuc_gruplari.durum).toBe("bos");
    expect(s.kapsam.join(" ")).toContain("Soğuk arşivde yüklü Yargıtay kararı yok, en yeni Danıştay kararı 11 Mart 2026 tarihlidir");
    expect(s.kapsam.join(" ")).not.toMatch(/okunamadı|kapsadığı dönem/);
  });

  test("bekcinin_reddi_sure_ve_kaynak_sinirindan_ayri_yazar_ve_notu_zarfa_gecer", async () => {
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04"));
    const { eskiler, yeniler } = await eskiArsiv();
    const ret = (ayrinti: string): CagriSonucu => ({ tamam: false, sebep: "hiz_siniri", ayrinti });
    const NOT = /yaklaşık 45 sn sonra yeniden deneyin/;
    const notlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => NOT.test(n));
    const SINIR = "canlı arama yapılamadı (kaynağın ortak istek sınırı dolu)";

    for (const [kod, not] of [["jeton_yok", "arama ve karar okuma sınırı"], ["kuyruk_dolu", "istek sırası"]] as const) {
      const ikisi = await calistir(TAHLIYE, () => ret(kod));
      expect(notlari(ikisi.zarf)).toEqual([expect.stringContaining(not)]); // iki aramada da aynı not: bir kez yazılır
      expect(ikisi.s.kapsam.join(" ")).toMatch(/Canlı arama yapılamadı \(kaynağın ortak istek sınırı dolu\); yeni kararlar ve soğuk arşivdekiler eksik olabilir\. Son altı ay \(.*\) için karar_ara aracına aynı konuyu ve tarih aralığını yazın \(tarih_bas: 2026-\S+, tarih_bit: 2027-\S+, boyut: 100\)\./);
      expect(ikisi.s.canli.neden).toBe(`${SINIR}; bu, yeni karar olmadığını göstermez; tarih_bas–tarih_bit dönemi için karar_ara aracına aynı konuyu ve tarih aralığını yazın`);
      expect(ikisi.s.sonuc_gruplari.neden).toBe(SINIR);
      expect(JSON.stringify(ikisi.s)).not.toMatch(/kaynağın hız sınırı|süre doldu/);
      expect(ikisi.zarf.kaynaklar_durumu).toContainEqual({ kaynak: "bedesten", durum: "erisilemedi", sebep: "hiz_siniri", toplam: null });
    }
    const kaynak = await calistir(TAHLIYE, () => ret("http_429"));
    expect(notlari(kaynak.zarf)).toEqual([]);
    expect(kaynak.s.kapsam.join(" ")).toContain("Canlı arama sonuç vermedi (kaynağın hız sınırı)");

    // Yalnız biri ya da yalnız kaynaktan okuma reddedildiyse de not geçer.
    for (const y of [yanitla(arama(yeniler, 40), ret("jeton_yok")), yanitla(ret("jeton_yok"), arama(eskiEsleri(eskiler))), yanitla(arama(yeniler, 40), arama([]), ret("jeton_yok"))]) expect(notlari((await calistir(TAHLIYE, y)).zarf)).toHaveLength(1);
    const getirsiz = await calistir(TAHLIYE, yanitla(arama(yeniler, 40), arama([]), ret("jeton_yok")));
    expect(getirsiz.s.kapsam.join(" ")).toContain("Arşivde olmayan en yeni kararın metni kaynaktan alınamadı (kaynağın ortak istek sınırı dolu)");
  });

  test("yalniz_anayasa_mahkemesi_sayildiysa_ilk_cumle_nedenini_yazar", async () => {
    const aym = (i: number): Kunye => karar({ kimlik: `aym:BireyselBasvuru:${i}`, kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: null, esas_no: `2015/${i}`, karar_no: null, karar_tarihi: "2015-03-04" });
    for (let i = 1; i <= 3; i++) await sicakYaz(aym(i), metin("mülkiyet hakkının İHLAL EDİLDİĞİNE", "2015-03-04"));
    await eskiArsiv();
    const ret: CagriSonucu = { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" };
    const BAS = "Sayılan 3 kararın hepsi Anayasa Mahkemesi'nden; Yargıtay ve Danıştay kararı sayılamadı: ";
    const ilk = async (y: Yanit): Promise<string> => (await calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, y)).s.kapsam[0]!;
    expect(await ilk(() => ret)).toBe(`${BAS}canlı arama yapılamadı (kaynağın ortak istek sınırı dolu); yaklaşık 45 sn sonra yeniden sorun.`);
    const DANISTAY = "Danıştay arşivinin 2 Kasım 2021 tarihinden sonrası ayrıca aranmadı";
    expect(await ilk(yanitla(arama([yeniKunye(1), yeniKunye(2)], 40), arama([]), HATA))).toBe(`${BAS}canlı aramadan 2 künye geldi ama metinleri arşivde bulunamadı; ${DANISTAY}.`);
    expect(await ilk(hepsine(arama([], 0)))).toBe(`${BAS}canlı arama ikisinden de karar getirmedi; ${DANISTAY}.`);
    // Kaynaktan tek Yargıtay kararı okunabildiyse dağılım yazar.
    const { s } = await calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, yanitla(arama([yeniKunye(1)], 40), arama([])));
    expect(s.kapsam).toContain("Sayılan 4 karar: Yargıtay 1, Anayasa Mahkemesi 3.");
    expect(s.kapsam[0]).not.toContain("Anayasa Mahkemesi'nden");
  });

  test("istenen_yillar_arsivden_yeniyse_arsivin_donemi_aranmaz_ve_eksik_denmez", async () => {
    const { yeniler } = await eskiArsiv();
    for (const [yil_bas, arsivEksik] of [[2027, false], [2024, true]] as const) { // Danıştay arşivi 11 Mart 2026'ya uzanır
      const { s, istekler } = await calistir({ ...TAHLIYE, yil_bas }, yanitla(arama(yeniler, 400), HATA));
      expect(istekler.map((i) => i.islem)).toEqual(["ara", "getir"]);
      expect(s.canli.durum).toBe("tamam");
      expect(s.kapsam.join(" ")).not.toMatch(/eksik olabilir|kapsadığı dönem/);
      expect(s.kapsam.join(" ")).toMatch(/en yeni 3 künye alındı/i);
      expect(/Arşive eksik bakıl/.test(s.soylenemeyen.join(" ")), String(yil_bas)).toBe(arsivEksik);
    }
    // Bütün künyeleri geldiyse eksik yoktur.
    const { s } = await calistir({ ...TAHLIYE, yil_bas: 2024 }, yanitla(arama(yeniler), HATA));
    expect(s.soylenemeyen.join(" ")).not.toMatch(/Arşive (?:eksik )?bakıl/);
  });

  test("arsivde_olmayan_yeni_karar_kunye_olarak_listelenir", async () => {
    const eslesen = await sogukKur(Array.from({ length: 2 }, () => ({})));
    const yeniler = Array.from({ length: 7 }, (_, i) => yeniKunye(i + 1, { karar_tarihi: `2027-02-0${i + 1}` }));
    const isler: Promise<unknown>[] = [];
    const { s } = await calistir(TAHLIYE, (i) => (i.islem === "ara" ? arama([...yeniler, ...eslesen.map((k) => canliEsi(k))], 9) : HATA), { arkaPlan: isler });
    // `getir` verilmedi: en yeni karar da künye olarak kalır. Eşleşenler listede değildir, metinleri okundu.
    expect(s.canli.veri!.kunyeler.map((k) => k.kimlik)).toEqual(["bedesten:97", "bedesten:96", "bedesten:95", "bedesten:94", "bedesten:93"]);
    expect(s.kapsam.join(" ")).toContain("Arşivde olmayan en yeni kararın metni kaynaktan alınamadı");
    // Yargıtay'a düşebilmek için `karar_getir` bu künyeleri ister.
    await Promise.all(isler);
    expect((await env.KUNYE_KV.list({ prefix: "k:" })).keys.map((k) => k.name).sort()).toEqual(["k:bedesten:93", "k:bedesten:94", "k:bedesten:95", "k:bedesten:96", "k:bedesten:97"]);
  });

  test("getir_yalniz_arsivde_olmayan_karar_icindir", async () => {
    // Üçü de en yeni ama okunması gereksiz ya da yersiz: soğukta eşleşen, arşivde olup olmadığı belirsiz, sıcaktan okunan. Kalan, daha eski karardır.
    const eslesen = await sogukKur([{ tarih: "2027-02-20" }]);
    await sicakYaz(sicakKunye(1, { karar_tarihi: "2027-02-19" }), metin(BOZMA, "2027-02-19"));
    const sicaktaki = yeniKunye(1, { esas_no: "2014/1", karar_no: "2015/1", karar_tarihi: "2027-02-19" });
    const ogeler = [...eslesen.map((k) => canliEsi(k)), yeniKunye(2, { karar_no: null, karar_tarihi: "2027-02-19" }), sicaktaki, yeniKunye(3, { karar_tarihi: "2027-02-01" })];
    const { istekler, s } = await calistir(TAHLIYE, (i) => (i.islem === "ara" ? arama(ogeler) : belge(metin(RET, "2027-02-01"))));
    expect(istekler.filter((i) => i.islem === "getir").map(govde)).toEqual([{ document_id: "93" }]);
    expect(grupOzeti(s)).toEqual({ onama: 1, bozma: 1, istemin_reddi: 1 });
    expect(s.kapsam.join(" ")).toMatch(/1 tanesinin arşivde olup olmadığı/);
  });

  test("canli_yanitin_kismi_uyarilari_zarfa_cikar", async () => {
    const { yanit } = await doluSahne();
    const { zarf, s } = await calistir(HEPSI, async (i, sira) => {
      const r = await yanit(i, sira);
      return i.islem === "ara" && r.tamam ? { ...r, veri: { ...(r.veri as AramaSonucu), uyarilar: ["eksik_esas_no"] } } : r;
    });
    expect(zarf.uyari).toContain("eksik_esas_no");
    expect(s.canli.durum).toBe("kismi");
  });
});

describe("iki koldan gelen karar", () => {
  /** Soğuktaki kararın sıcak kopyası. */
  const sicakKopya = (k: SogukKunye, i = 1): Kunye => sicakKunye(i, { esas_no: k.esas_no, karar_no: k.karar_no, karar_tarihi: k.karar_tarihi });

  test("bir_kez_okunur_kunye_canlidan_metin_sicaktan", async () => {
    const [k] = await sogukKur([{ hukum: ONAMA }]);
    await sicakYaz(sicakKopya(k!), metin(ONAMA, "2027-01-15"));
    let okuma = 0;
    const kova = { get: (a: string, o?: R2GetOptions) => (okuma++, a.startsWith("t8g8-") ? Promise.reject(new Error("sahte_r2")) : R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const { s, zarf } = await calistir({ ...TAHLIYE, yil_bas: 2015, bolumler: ["kararlar"] }, hepsine(arama([canliEsi(k!)])), { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(okuma).toBe(0); // soğuk kopya bozuk olsa da sorulmaz
    expect(s.sonuc_gruplari).toMatchObject({ durum: "tamam", veri: { okunan: 1 } });
    expect(gosterilenler(s)[0]!.kunye).toMatchObject({ kimlik: canliEsi(k!).kimlik, resmi_link_turu: "belge", es_kimlikler: ["yargitay:S1"] });
    expect(s.kapsam.join(" ")).not.toContain("okunamadı");
    expect(s.canli.veri!.kunyeler).toEqual([]);
    expect(zarf.kaynaklar_durumu[0]).toMatchObject({ kaynak: "arsiv", toplam: 1 });
  });

  test("okunan_elenen_ve_okunamayan_ayri_karari_sayar", async () => {
    const [k] = await sogukKur([{ hukum: ONAMA }]); // TBK 53'ü anmaz
    await sicakYaz(sicakKopya(k!), metin(ONAMA, "2027-01-15", "Türk Borçlar Kanunu uyarınca tazminat yanında 5237 sayılı TCK'nın 53. maddesi uygulanmıştır."));
    const maddeyle = await calistir({ maddeler: [{ kanun_no: "6098", madde: "53" }] }, hepsine(arama([canliEsi(k!)])));
    expect(maddeyle.s.sonuc_gruplari.neden).toContain("okunan 1 kararın hiçbiri sayılmadı");
    expect(maddeyle.s.kapsam.join(" ")).toMatch(/Metni okunan 1 kararın hiçbiri.*1 aday karar geldi, 1 tanesi sayılmadı/);

    // İki kopya da okunamadı: tek karardır.
    await sicakYaz(sicakKopya(k!), metin(ONAMA, "2027-01-15"), { tamlik: "kismi" });
    const kova = { get: () => Promise.reject(new Error("sahte")), head: () => Promise.reject(new Error("sahte")), list: () => Promise.reject(new Error("sahte")) };
    const { s } = await calistir(TAHLIYE, hepsine(arama([canliEsi(k!)])), { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(s.sonuc_gruplari.neden).toMatch(/1 aday kararın hiçbirinin metni okunmadı.*1 aday kararın metni okunamadı/);
  });

  test("kaynagin_iki_kimlikle_verdigi_karar_da_tektir", async () => {
    const [k] = await sogukKur([{ hukum: ONAMA }]);
    const { s } = await calistir(TAHLIYE, hepsine(arama([canliEsi(k!), canliEsi(k!, { kimlik: "bedesten:ikinci" })], 2)));
    expect(s.sonuc_gruplari.veri!.okunan).toBe(1);
    expect(s.kapsam.join(" ")).toContain("(bu soruda 1 karar)");
    expect(s.canli.veri!.kunyeler).toEqual([]);
  });
});

describe("ilgisiz karar sayılmaz", () => {
  const TBK53 = { maddeler: [{ kanun_no: "6098", madde: "53" }] };
  const BIZIM = "Türk Borçlar Kanunu'nun 53. maddesi uyarınca destekten yoksun kalma tazminatı istenmiştir.";
  const YABANCI = "Türk Borçlar Kanunu uyarınca istenen tazminat yanında 5237 sayılı TCK'nın 53. maddesi uygulanmıştır.";

  test("yabanci_kanunun_ayni_maddesi_hicbir_koldan_sayilmaz", async () => {
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04", BIZIM));
    for (let i = 2; i <= 4; i++) await sicakYaz(sicakKunye(i), metin(ONAMA, "2015-03-04", YABANCI));
    const soguklar = await sogukKur([{ anlati: BIZIM, hukum: RET }, ...Array.from({ length: 4 }, () => ({ anlati: YABANCI }))]);
    const { s, zarf } = await calistir(TBK53, (i) => (i.islem === "ara" ? arama([yeniKunye(1), ...soguklar.map((k) => canliEsi(k))], 85) : belge(metin(ONAMA, "2027-02-10", YABANCI))));
    expect(s.sonuc_gruplari.veri).toMatchObject({ okunan: 2, okunamayan: 0 });
    expect(grupOzeti(s)).toEqual({ bozma: 1, istemin_reddi: 1 });
    expect(s.kapsam.join(" ")).toContain("Metni okunan 8 karar sayılmadı: istenen madde metinde kendi kanunuyla birlikte okunamadı.");
    expect(s.kapsam.join(" ")).toContain("4 aday karar geldi, 3 tanesi sayılmadı");
    // Eleme kolun düşmesi değildir: bölüm eksik sayılmaz ama nedeninde sayı yazar.
    expect(s.sonuc_gruplari).toMatchObject({ durum: "tamam", neden: "okunan 8 karar sayılmadı (istenen madde metinde kendi kanunuyla birlikte okunamadı)" });
    expect(zarf.kaynaklar_durumu[0]).toMatchObject({ kaynak: "arsiv", toplam: 9 });
    expect(s.kapsam.join(" ")).toContain("Konu verilmediği için");
    // Yabancı olduğu metninden görülen karar künye listesine de girmez.
    const cikti = JSON.stringify(zarf.sonuclar);
    for (const kimlik of ["yargitay:S2", "bedesten:91", `bedesten:${soguklar[1]!.corpus_id.replace(":", "")}`]) expect(cikti, kimlik).not.toContain(`"${kimlik}"`);
  });

  test("hepsi_yabanciysa_yanit_bos_ve_nedenlidir", async () => {
    for (let i = 1; i <= 3; i++) await sicakYaz(sicakKunye(i), metin(ONAMA, "2015-03-04", YABANCI));
    const { s } = await calistir(TBK53, hepsine(arama([], 0)));
    expect(s.sonuc_gruplari).toMatchObject({ durum: "bos", veri: { okunan: 0 } });
    expect(s.sonuc_gruplari.neden).toContain("okunan 3 kararın hiçbiri sayılmadı");
    expect(s.kapsam.join(" ")).toMatch(/Metni okunan 3 kararın hiçbiri sayılmadı: istenen madde.*konu alanına.*3 aday karar geldi, 3 tanesi sayılmadı/);
    expect(s.soylenemeyen.join(" ")).toContain("olmadığını göstermez");
  });

  test("elenen_karar_gelmemis_gibi_yazilmaz", async () => {
    // «anılan Kanunun 53. maddesi» kanununa bağlanamaz: üç ilgili karar elenir. Yanıt aday çıkmadığını söyleyemez.
    const anlati = "6098 sayılı Türk Borçlar Kanununun 49. maddesi ile anılan Kanunun 53. maddesi uyarınca tazminat istenmiştir.";
    for (let i = 1; i <= 3; i++) await sicakYaz(sicakKunye(i, i === 1 ? { daire: "Hukuk Genel Kurulu" } : {}), metin(ONAMA, "2015-03-04", anlati));
    const { s } = await calistir(TBK53, hepsine(arama([], 0)));
    const hepsi = JSON.stringify(s);
    expect(hepsi).not.toMatch(/Aday karar çıkmadı|0 aday|metni okunan genel kurul/); // elenenlerin biri genel kurul kararıdır
    expect(s.ust_kararlar.neden).toMatch(/^sayılan kararlar arasında genel kurul.*okunan 3 karar sayılmadı/);
    expect(hepsi).toContain("3 aday karar geldi, 3 tanesi sayılmadı");
  });

  test("dislanan_sozcugu_tasiyan_sicak_karar_sayilmaz_uyari_da_kalmaz", async () => {
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04", "Taahhüt uyarınca kiralananın tahliyesi gerekir."));
    await sicakYaz(sicakKunye(2), metin(ONAMA, "2015-03-04", "Taahhüt geçerlidir."));
    const { s, zarf } = await calistir({ konu: "taahhüt -tahliye" });
    expect(grupOzeti(s)).toEqual({ onama: 1 });
    expect(s.kapsam.join(" ")).toContain("ya da dışlanan sözcük geçiyor");
    expect(zarf.uyari).not.toContain("filtre_yok_sayildi"); // süzgeç uygulandı
    const dislamasiz = await calistir({ konu: "taahhüt -ecrimisil" });
    expect(grupOzeti(dislamasiz.s)).toEqual({ onama: 1, bozma: 1 });
  });

  test("canlidan_gelen_kararda_da_sozcukler_bir_arada_aranir", async () => {
    // Canlı kaynak iki sözcüğü de zorunlu tutar ama metnin ayrı yerlerinde de kabul eder: metin soğuktan da sıcak kopyadan da okunsa aynı kural uygulanır.
    const daginik = `Sanığın tahliyesine karar verilmiştir.${" Dosya bilirkişiye gönderilmiştir.".repeat(60)} Taahhüt işinin bedeli istenmiştir.`;
    const [a, b, c] = await sogukKur([{ anlati: daginik, hukum: RET }, { anlati: daginik, hukum: ONAMA }, { hukum: BOZMA }]);
    await sicakYaz(sicakKunye(1, { esas_no: b!.esas_no, karar_no: b!.karar_no, karar_tarihi: b!.karar_tarihi }), metin(ONAMA, "2027-01-15", daginik));
    const { s } = await calistir(TAHLIYE, hepsine(arama([a!, b!, c!].map((k) => canliEsi(k)))));
    expect(grupOzeti(s)).toEqual({ bozma: 1 });
    expect(s.kapsam).toContain("Metni okunan 2 karar sayılmadı: metinde konunun bütün sözcükleri bir arada geçmiyor.");
  });

  test("konudaki_kanun_ve_madde_yazimini_aynen_iceren_canli_kararlar_sayilir", async () => {
    let n = 500;
    for (const [konu, anlati] of [
      ["6183 sayılı Kanun ödeme emri", "6183 sayılı Kanun uyarınca düzenlenen ödeme emri geçerlidir."],
      ['"6183 sayılı Kanun" ödeme emri', "6183 sayılı Kanun uyarınca düzenlenen ödeme emri geçerlidir."],
      ['"3194 sayılı İmar Kanunu"', "Yapı 3194 sayılı İmar Kanunu uyarınca ruhsata bağlıdır."],
      ['tahliye "352. madde"', "Kiralananın 352. madde uyarınca tahliyesi gerekir."],
      ["K.D.V. iadesi", "K.D.V. iadesi gerekir."],
    ] as const) {
      const l = await sogukKur([RET, ONAMA, BOZMA].map((hukum) => ({ anlati, hukum })), (n += 10));
      const { s } = await calistir({ konu, bolumler: ["kararlar"] }, hepsine(arama(l.map((k) => canliEsi(k)))));
      expect(s.sonuc_gruplari.veri?.okunan, konu).toBe(3);
      expect(s.kapsam.join(" "), konu).not.toContain("sayılmadı");
    }
  });

  test("canlida_yalniz_ilk_madde_arandigi_soylenir", async () => {
    const { s, istekler } = await calistir({ maddeler: [{ kanun_no: "6098", madde: "53" }, { kanun_no: "4857", madde: "18" }] });
    expect(govde(istekler[0]!)["phrase"]).toBe('+"Türk Borçlar Kanunu" +53');
    expect(s.kapsam.join(" ")).toMatch(/canlı kaynakta yalnız ilki/i);
  });

  test("harfli_maddede_kaynagin_harfi_ayirmadigi_soylenir", async () => {
    await sogukKur([]);
    const [dogru, yanlis] = await sogukKur([{ anlati: "TBK'nın 53/Ç maddesi uygulanmıştır." }, { anlati: "TBK'nın 53/B maddesi uygulanmıştır." }]);
    const { zarf, s } = await calistir({ maddeler: [{ kanun_no: "6098", madde: "53/ç" }] }, hepsine(arama([dogru!, yanlis!].map((k) => canliEsi(k)))));
    expect(zarf.uyari).toContain("madde_harfi_ayrilamaz");
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("harfini ayırmaz");
    expect(s.sonuc_gruplari.veri!.okunan).toBe(1);
  });

  test("yalniz_anlamla_gelen_konusuz_karar_sayilmaz", async () => {
    const [ilgisiz, ilgili] = [sicakKunye(1), sicakKunye(2)];
    await sicakYaz(ilgisiz, metin(ONAMA, "2015-03-04", "Ecrimisil istemine ilişkindir."), { vektorle: true });
    await sicakYaz(ilgili, metin(BOZMA, "2015-03-04"), { vektorle: true });
    const kimlikler = [ilgisiz, ilgili].map((k) => belgeKimligi(k));
    for (const k of kimlikler) await vektorle(ab, k);
    vi.spyOn(ab.depo, "query").mockResolvedValue(yakinlikYaniti(kimlikler));
    const { s } = await calistir(TAHLIYE);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(1);
    expect(grupOzeti(s)).toEqual({ bozma: 1 });
  });

  test("konu_ve_madde_birlikteyse_madde_suzulmez_ve_soylenir", async () => {
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04")); // konuyu taşır, maddeyi anmaz
    const { s } = await calistir(HEPSI);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(1);
    expect(s.kapsam.join(" ")).toContain("yalnız konuyla arandı");
  });
});

describe("bölüm nedenleri", () => {
  test("maddesiz_istisna_ve_konusuz_doktrin_ne_yazilacagini_soyler", async () => {
    const konuyla = await calistir(TAHLIYE);
    expect(konuyla.s.istisnalar).toMatchObject({ durum: "yapilamadi", veri: null });
    expect(konuyla.s.istisnalar.neden).toContain("maddeler");
    const maddeyle = await calistir({ maddeler: HEPSI.maddeler });
    expect(maddeyle.s.doktrin).toMatchObject({ durum: "yapilamadi", veri: null });
    expect(maddeyle.s.doktrin.neden).toContain("konu yazın");
  });

  test("istisna_bulunamamasi_ile_bakilamamasi_ayridir", async () => {
    await tbkYaz();
    const istisna = async (...maddeler: { kanun_no: string; madde: string }[]) => (await calistir({ maddeler, bolumler: ["istisna"] })).s;
    const yok = await istisna({ kanun_no: "6098", madde: "353" });
    expect(yok.istisnalar.durum).toBe("bos");
    expect(yok.istisnalar.neden).toContain("istisna olmadığını göstermez");
    const arsivsiz = await istisna({ kanun_no: "9999", madde: "5" });
    expect(arsivsiz.istisnalar).toMatchObject({ durum: "yapilamadi" });
    expect(arsivsiz.istisnalar.neden).toContain("9999 m.5");
    expect(arsivsiz.soylenemeyen.join(" ")).not.toContain("burada yazmayan istisna"); // metne bakılmadı
    const karisik = await istisna({ kanun_no: "06098", madde: "352" }, { kanun_no: "9999", madde: "5" });
    expect(karisik.istisnalar).toMatchObject({ durum: "kismi", veri: [{ kanun_no: "6098", madde: "352" }] });
    expect(karisik.istisnalar.neden).toContain("9999 m.5");
  });

  test("kismi_ve_cok_baslikli_madde_metni_soylenir", async () => {
    await yazBelge(ab, kanun("6098"), "Madde 352 – Kiraya veren başvurabilir. Ancak, bu hüküm aile konutunda uygulanmaz.\nMadde 352 – Başka metin. Ancak, bu hüküm köyde uygulanmaz.", { vektorle: false, tamlik: "kismi" });
    const { s } = await calistir({ ...HEPSI, bolumler: ["istisna"] });
    expect(s.istisnalar.durum).toBe("kismi");
    expect(s.istisnalar.neden).toContain("kısmi");
    expect(s.istisnalar.veri!.map((i) => i.alinti)).toEqual(["Ancak, bu hüküm aile konutunda uygulanmaz."]);
    // Kanunda iki ayrı «geçici madde 1» olabilir: yalnız ilki okunur.
    await yazBelge(ab, kanun("6000"), "Madde 1 – Amaç yazılıdır.\nGeçici Madde 1 – Süre uzar. Ancak, bu hüküm köyde uygulanmaz.\nGeçici Madde 1 – (Ek: 2/3/2014-6528/1 md.) Başka hüküm.", { vektorle: false });
    const gecici = await calistir({ maddeler: [{ kanun_no: "6000", madde: "geçici 1" }], bolumler: ["istisna"] });
    expect(gecici.s.istisnalar).toMatchObject({ durum: "kismi", neden: expect.stringContaining("birden çok madde metni var, yalnız ilkine bakıldı: 6000 m.geçici 1") });
  });

  test("depo_yoksa_ve_makale_yoksa_nedenler_ayridir", async () => {
    const depoYok = await calistir(TAHLIYE);
    expect(depoYok.s.doktrin).toMatchObject({ durum: "yapilamadi", veri: { makaleler: [], depo_tarihi: null } });
    expect(depoYok.s.doktrin.neden).toContain("henüz toplanmadı");
    // Yalnız doktrin istendiyse zarf sonuç taşıyamaz: neden ve arama sayfaları notlarda kalır.
    const yalniz = await calistir({ ...TAHLIYE, bolumler: ["doktrin"] });
    expect(yalniz.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
    expect(yalniz.zarf.sorgu_yorumu.notlar.join(" ")).toMatch(/henüz toplanmadı.*dergipark\.org\.tr/);
    const bugun = new Date(simdi()).toISOString().slice(0, 10); // her test ayrı gündedir: 45 günden eski depo da eksik sayılır
    await depoYaz([], bugun);
    const makaleYok = await calistir({ konu: "hayvan bulunduranın sorumluluğu", bolumler: ["doktrin"] });
    expect(makaleYok.s.doktrin.durum).toBe("bos");
    expect(makaleYok.s.doktrin.neden).toContain("başlık");
    expect(makaleYok.s.doktrin.veri!.arama_sayfalari).toHaveLength(2);
    // Son toplamada alınamayan dergi: arama eksiktir, bölüm bunu söyler.
    doktrinOnbelleginiBosalt();
    await depoYaz(["Deneme Hukuk Dergisi"], bugun);
    for (const [konu, adet] of [["hayvan bulunduranın sorumluluğu", 0], ["tahliye taahhüdü", 1]] as const) {
      const { s } = await calistir({ konu, bolumler: ["doktrin"] });
      expect(s.doktrin).toMatchObject({ durum: "kismi", neden: expect.stringContaining("makale deposu eksik: 1 derginin son kayıtları yok"), veri: { depo_tarihi: bugun } });
      expect(s.doktrin.veri!.makaleler).toHaveLength(adet);
      expect(s.kapsam.join(" ")).toContain("Makaleler aylık depodaki başlıklarda arandı"); // kapsam cümlesi kısmi aramada da yazılır
    }
  });

  test("aranamayan_konu_girdi_hatasidir_ve_istek_harcamaz", async () => {
    let istek = 0;
    for (const konu of ["???", "Yargıtay kararları", "-352. maddesi"]) await expect(calistir({ konu }, () => (istek++, HATA)), konu).rejects.toBeInstanceOf(GirdiHatasi);
    expect(istek).toBe(0);
  });

  test("dolu_okuma_kotasi_yokluk_gibi_gorunmez", async () => {
    const { yanit } = await doluSahne();
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", new Date(simdi())), D1_OKUMA_TAVANI_AYLIK).run();
    const { s, zarf } = await calistir(HEPSI, yanit);
    expect(s.istisnalar).toMatchObject({ durum: "yapilamadi", neden: expect.stringContaining("okuma kotası doldu") }); // «bağlantı kesildi» değil
    expect(s.sonuc_gruplari.durum).toBe("kismi"); // canlıdan okunan tek karar
    expect(s.kapsam.join(" ")).toContain("Arşive bakılamadı");
    expect(zarf.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "arsiv", durum: "erisilemedi", sebep: "hiz_siniri" }));
  });

  test("metinler_okunamadiysa_yok_denmez", async () => {
    const { yanit } = await doluSahne();
    const kova = { get: () => Promise.reject(new Error("sahte")), head: () => Promise.reject(new Error("sahte")), list: () => Promise.reject(new Error("sahte")) };
    await temizle(); // sıcak boş: bütün adaylar soğuktan
    const { s } = await calistir(TAHLIYE, (i, sira) => (i.islem === "ara" ? yanit(i, sira) : HATA), { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(s.sonuc_gruplari.durum).toBe("yapilamadi");
    expect(s.sonuc_gruplari.neden).toMatch(/6 aday kararın hiçbirinin metni okunmadı.*5 aday kararın metni okunamadı/);
    expect(s.ust_kararlar.durum).toBe("yapilamadi");
  });
});

// --- süre ----------------------------------------------------------------------------------------------------------

describe("süre", () => {
  /** Sahte saati `adim` ms'lik adımlarla ilerletir; aralarda gerçek G/Ç'ye sıra verir. Dönen: sahte saatte geçen süre. */
  async function sahteSaatle<T>(is: () => Promise<T>, adim = 50): Promise<{ sonuc: T; gecen: number }> {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const bas = Date.now();
    let bitti = false;
    const soz = is().finally(() => (bitti = true));
    soz.catch(() => undefined);
    while (!bitti && Date.now() - bas < 70_000) {
      await vi.advanceTimersByTimeAsync(adim);
      await gercekBekle(2);
    }
    const gecen = Date.now() - bas;
    vi.useRealTimers();
    return { sonuc: await soz, gecen };
  }
  const gecikme = (ms: number): Promise<void> => new Promise((coz) => setTimeout(coz, ms));
  /** `desen`e uyan sorguları `ms` geciken ya da verilen sözü bekleyen D1. */
  function yavasDb(gercek: D1Database, ms: number | (() => Promise<void>), desen = /./): D1Database {
    const bekle = typeof ms === "number" ? () => gecikme(ms) : ms;
    const sar = (d: D1PreparedStatement): D1PreparedStatement =>
      new Proxy(d, {
        get(hedef, ad) {
          if (ad === "bind") return (...a: unknown[]) => sar(hedef.bind(...a));
          const v = Reflect.get(hedef, ad, hedef);
          if (typeof v !== "function") return v;
          return ["all", "first", "run", "raw"].includes(String(ad)) ? async (...a: unknown[]) => (await bekle(), v.apply(hedef, a)) : v.bind(hedef);
        },
      });
    return new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (desen.test(sql) ? sar(hedef.prepare(sql)) : hedef.prepare(sql));
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
  }

  /** Uyuyan D1: ilk sorgusu onu uyandırmaya başlar, o zamana dek gelen her sorgu aynı uyanmayı bekler. */
  function uyuyanDb(gercek: D1Database, uyanma: number): D1Database {
    let uyandi: Promise<void> | undefined;
    return yavasDb(gercek, () => (uyandi ??= gecikme(uyanma)));
  }

  test("butun_kollar_takilirsa_sure_asilmaz", async () => {
    const { yanit } = await doluSahne();
    const altmis = async (): Promise<never> => {
      await gecikme(60_000);
      throw new Error("geç");
    };
    const deyim: Record<string, unknown> = { all: altmis, first: altmis, run: altmis, raw: altmis };
    deyim["bind"] = () => deyim;
    const db = { prepare: () => deyim, batch: altmis };
    const takili = { ...ab, embed: altmis, env: envKur({ ARSIV_SICAK: db, ARSIV_SOGUK: db, ARSIV_PAKET: { get: altmis, head: altmis, list: altmis } }) };
    const hepsi = await sahteSaatle(() => calistir(HEPSI, async (i, sira) => (await gecikme(60_000), yanit(i, sira)), { arsiv: takili, durum: altmis }), 200);
    expect(hepsi.gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(hepsi.sonuc.zarf.durum).toBe("kaynak_erisilemedi");
    expect(hepsi.sonuc.zarf.kaynaklar_durumu.every((k) => k.sebep === "zaman_asimi")).toBe(true);
  }, 60_000);

  test("dagilim_takilirsa_toplam_sure_degismez_obur_bolumler_tam_gelir", async () => {
    const { yanit } = await doluSahne();
    await sayimYaz(["6098/352"], 3);
    const yavas: Yanit = async (i, sira) => (await gecikme(3_000), yanit(i, sira));
    const olagan = await sahteSaatle(() => calistir(HEPSI, yavas));
    sayimOnbelleginiBosalt();
    const takili = await sahteSaatle(() => calistir(HEPSI, yavas, { arsiv: sayimEngelli(async () => (await gecikme(60_000), null)) }));
    expect(olagan.sonuc.s.dagilim.durum).toBe("tamam");
    expect(takili.sonuc.s.dagilim).toMatchObject({ durum: "yapilamadi", neden: "sayım okunamadı (süre doldu); bu, karar olmadığını göstermez" });
    for (const b of BOLUMLER) if (b !== "dagilim") expect(takili.sonuc.s[b], b).toEqual(olagan.sonuc.s[b]);
    // İki arama 6 sn sürer; dağılımın 2 sn'si onlarla koşut geçer.
    expect(olagan.gecen).toBeGreaterThanOrEqual(6_000);
    expect(Math.abs(takili.gecen - olagan.gecen)).toBeLessThanOrEqual(1_000);
    // Tek başına istenince de kendi payında kalır.
    sayimOnbelleginiBosalt();
    const yalniz = await sahteSaatle(() => calistir({ ...HEPSI, bolumler: ["dagilim"] }, yavas, { arsiv: sayimEngelli(async () => (await gecikme(60_000), null)) }));
    expect(yalniz.gecen).toBeLessThan(3_500);
    expect(yalniz.sonuc.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi" });
  }, 60_000);

  test("liste_takilirsa_arac_butcesini_asmaz_canli_aramanin_payi_kalir", async () => {
    // Liste kolu kendi payında kalır; arşivin dönemine giden arama boş kovada bir dolum (22 sn) bekleyebilir.
    const kararlar: ListeKarari[] = Array.from({ length: 6 }, () => ({ tarih: "2021-11-02" }));
    const kunyeler = await listeKur(kararlar);
    const yanit: Yanit = async (i) => (await gecikme(3_000), i.islem === "ara" ? arama(arsivDonemi(i) ? kunyeler.map((k) => canliEsi(k)) : [yeniKunye(1)], 40) : HATA);
    const yavasSayim = sayimEngelli(async () => (await gecikme(60_000), null));
    for (const [ad, arsiv] of [["künyeler", { ...ab, env: envKur({ ARSIV_SOGUK: yavasDb(SOGUK, 60_000, /corpus_id = j\.value/) }) }], ["sayım", yavasSayim]] as const) {
      sayimOnbelleginiBosalt();
      const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...MADDE, bolumler: ["kararlar"] }, yanit, { arsiv }));
      expect(gecen, ad).toBeLessThan(6_000 + 3_600 + 5_500); // iki arama, okumalar, listenin payı
      expect(sonuc.istekler.map((i) => i.islem), ad).toEqual(["ara", "ara", "getir"]);
      expect(sonuc.istekler[0]!.baslama_siniri_ms, ad).toBeGreaterThan(22_000);
      expect(sonuc.s.kapsam.join(" "), ad).toContain("Karar listesi okunamadı (süre doldu): bu maddeyi anan");
    }
  }, 60_000);

  const ALTI_ONAMA_IKI_BASKA: ListeKarari[] = [...Array.from({ length: 6 }, () => ({ tarih: "2021-11-02" })), { tur: "bozma", tarih: "2021-11-01" }, { tur: "ret", tarih: "2021-10-01" }];
  test("listeyle_de_arac_butcesini_asmaz", async () => {
    // Liste gelir, geri kalan her şey takılır: yanıt aracın kendi süresinde, araç bütçesinden önce döner.
    expect(KARSI_TEZ_SURE_MS).toBeLessThan(ARAC_BUTCESI_MS);
    await listeKur(ALTI_ONAMA_IKI_BASKA);
    const kova = { get: async (a: string, o?: R2GetOptions) => (await gecikme(a.startsWith("sayim/") ? 150 : 60_000), R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const arsiv = { ...ab, env: envKur({ ARSIV_PAKET: kova, ARSIV_SICAK: yavasDb(DB, 60_000, /parca_fts/) }) };
    const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...MADDE, bolumler: ["kararlar"] }, async () => (await gecikme(60_000), HATA), { arsiv }), 200);
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(sonuc.zarf.durum).toBe("kaynak_erisilemedi");
    expect(sonuc.zarf.sorgu_yorumu.notlar.join(" ")).toMatch(/7 aday kararın hiçbirinin metni okunmadı.*okundu \(bu soruda 0 karar\)/);
  }, 60_000);

  test("karisik_soruda_iki_arama_sureye_ve_istek_sinirina_sigar", async () => {
    // Usul maddesi başta: yanındaki maddenin listesi yetse de arşivin dönemi aranır.
    await listeKur(ALTI_ONAMA_IKI_BASKA);
    const soru = { maddeler: [{ kanun_no: "6100", madde: "353" }, ...MADDE.maddeler], bolumler: ["kararlar"], boyut: 5 };
    const kova = { get: async (a: string, o?: R2GetOptions) => (await gecikme(a.startsWith("sayim/") ? 150 : 60_000), R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const takilan = { ...ab, env: envKur({ ARSIV_PAKET: kova, ARSIV_SICAK: yavasDb(DB, 60_000, /parca_fts/) }) };
    const hepsi = await sahteSaatle(() => calistir(soru, async () => (await gecikme(60_000), HATA), { arsiv: takilan }), 200);
    expect(hepsi.gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    sayimOnbelleginiBosalt();
    const yavas: Yanit = async (i) => (await gecikme(6_000), i.islem === "ara" ? arama([yeniKunye(1)], 40) : HATA);
    const { sonuc, gecen } = await sahteSaatle(() => calistir(soru, yavas), 200);
    expect(sonuc.istekler.map((i) => i.islem).slice(0, 2)).toEqual(["ara", "ara"]);
    expect(sonuc.istekler.length).toBeLessThanOrEqual(3);
    expect(sonuc.istekler[0]!.baslama_siniri_ms).toBeGreaterThan(22_000); // boş kovada bir dolum
    expect(gecen).toBeLessThan(6_000 * 3 + 5_500);
    expect(sonuc.s.sonuc_gruplari.veri!.okunan).toBe(7);
  }, 60_000);

  test("canli_kol_takilirsa_sicagin_sonucu_kalir", async () => {
    await sogukKur([{ tarih: "2021-11-02" }]);
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04"));
    const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, async () => (await gecikme(60_000), HATA)), 200);
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(grupOzeti(sonuc.s)).toEqual({ bozma: 1 });
    // İstek gitti, yanıtı gelmedi: hız sınırı denmez. Yeni aramaya süre kalmadı.
    expect(sonuc.s.kapsam.join(" ")).toContain("Soğuk arşivin kapsadığı dönem için canlı arama sonuç vermedi (süre doldu)");
    expect(sonuc.s.kapsam.join(" ")).toContain("Yeni kararların canlı araması yapılamadı (süre kalmadı)");
    expect(sonuc.istekler).toHaveLength(1);
    expect(gosterilenler(sonuc.s)[0]!.dayanak_durumu).not.toBeNull();
  }, 60_000);

  test("yavas_kollarda_da_sureyi_asmaz_kismi_yanit_verir", async () => {
    // Canlı 5,8 sn, D1 sorguları 0,4 sn, her metin 0,9 sn: metinlerin hepsi 3 sn'lik paya sığmaz.
    await tbkYaz();
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04", `${ANLATI} TBK'nın 352. maddesi uygulanmıştır.`));
    const soguklar = await sogukKur(Array.from({ length: 45 }, () => ({})));
    const kova = { get: async (a: string, o?: R2GetOptions) => (await gecikme(900), R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: async (o: R2ListOptions) => (await gecikme(900), R2.list(o)) };
    const yavas = { ...ab, env: envKur({ ARSIV_SICAK: yavasDb(DB, 200), ARSIV_SOGUK: yavasDb(SOGUK, 400), ARSIV_PAKET: kova }) };
    const { sonuc, gecen } = await sahteSaatle(() => calistir(HEPSI, async (i) => (await gecikme(5_800), i.islem === "ara" ? arama([yeniKunye(1), ...soguklar.map((k) => canliEsi(k))], 85) : belge(metin(BOZMA, "2027-02-10"))), { arsiv: yavas }));
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(sonuc.zarf.durum).toBe("sonuc_var");
    expect(sonuc.s.sonuc_gruplari.veri!.okunan).toBeGreaterThan(5);
    expect(sonuc.s.kapsam.join(" ")).toContain("Okuma sınırı ya da süre");
  });

  test("adimlarin_paylari_toplami_asarsa_kalan_sure_sinirlar", async () => {
    // Arama 37 sn, eşleme 0,9 sn, metinler ve madde okuması takılı: `getir`in yanıtına süre kalmaz, dayanak denetimi kalan süreyle kırpılır.
    await tbkYaz();
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04", `${ANLATI} TBK'nın 352. maddesi uygulanmıştır.`));
    const eskiler = await sogukKur([{ tarih: "2021-11-02" }, { tarih: "2021-10-01" }]);
    const takili = async (): Promise<never> => (await gecikme(60_000), Promise.reject(new Error("geç")));
    const arsiv = { ...ab, env: envKur({ ARSIV_SICAK: yavasDb(DB, 60_000, /MATERIALIZED/), ARSIV_SOGUK: yavasDb(SOGUK, 900), ARSIV_PAKET: { get: takili, head: takili, list: takili } }) };
    const yanit: Yanit = async (i) => {
      await gecikme(i.islem === "ara" ? 37_000 : 60_000);
      return arama(arsivDonemi(i) ? eskiler.map((k) => canliEsi(k)) : [yeniKunye(1)]);
    };
    const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, yanit, { arsiv }), 100);
    expect(sonuc.istekler.map((i) => i.islem)).toEqual(["ara"]); // yeni aramanın yanıtına süre kalmadı
    expect(gecen).toBeGreaterThan(40_000);
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(grupOzeti(sonuc.s)).toEqual({ bozma: 1 });
    expect(sonuc.s.kapsam.join(" ")).toMatch(/2 aday kararın metni okunamadı.*anılan maddelerine bakılamadı/);
  }, 60_000);

  test("sure_metinler_islenmeden_biterse_yok_denmez", async () => {
    const soguklar = await sogukKur(Array.from({ length: 5 }, () => ({})));
    let okuma = 0;
    const kova = { get: async (a: string, o?: R2GetOptions) => { const nesne = await R2.get(a, o as R2GetOptions); if (++okuma === 5) kayma += KARSI_TEZ_SURE_MS; return nesne; }, head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const { s } = await calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, hepsine(arama(soguklar.map((k) => canliEsi(k)))), { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(okuma).toBe(5);
    expect(s.sonuc_gruplari).toMatchObject({ durum: "yapilamadi" });
    expect(s.sonuc_gruplari.neden).toMatch(/5 aday kararın hiçbirinin metni okunmadı.*5 aday kararın metni okunamadı/);
    expect(s.kapsam.join(" ")).toContain("5 aday kararın metni okunamadı"); // işlenemeyen metin de sayılır
    expect(s.ust_kararlar.durum).toBe("yapilamadi");
  });

  test("aramaya_sure_kalmazsa_istek_harcanmaz_ve_soylenir", async () => {
    await sogukKur([{ tarih: "2021-11-02" }]);
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04"));
    // Aramadan önce 30 sn geçti: yanıt ve sonraki adımlar sığmaz.
    let gecti = false;
    const db = new Proxy(SOGUK, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => { if (/kunye_tarih/.test(sql) && !gecti) { gecti = true; kayma += 30_000; } return hedef.prepare(sql); };
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const { s, istekler, zarf } = await calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, hepsine(arama([yeniKunye(1)], 40)), { arsiv: { ...ab, env: envKur({ ARSIV_SOGUK: db }) } });
    expect(istekler).toEqual([]);
    expect(s.kapsam.join(" ")).toContain("Canlı arama yapılamadı (süre kalmadı)");
    expect(s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: "canlı arama yapılamadı (süre kalmadı)", veri: { okunan: 1 } });
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "bedesten", durum: "erisilemedi", sebep: "zaman_asimi", toplam: null });
  });

  test("son_tarih_sorgusu_gecikse_de_arsivin_donemi_aranir", async () => {
    // Soğuk D1'e giden ilk sorgu yavaş olabilir; arşivin dönemini o belirler.
    const eskiler = await sogukKur([{ tarih: "2021-11-02" }, { tarih: "2021-10-01" }]);
    const arsiv = { ...ab, env: envKur({ ARSIV_SOGUK: yavasDb(SOGUK, 3_000, /kunye_tarih/) }) };
    const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, async (i) => (await gecikme(1_500), i.islem === "ara" ? arama(arsivDonemi(i) ? eskiler.map((k) => canliEsi(k)) : [yeniKunye(1)], 40) : HATA), { arsiv }));
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(sonuc.istekler.map((i) => i.islem)).toEqual(["ara", "ara", "getir"]);
    expect(sonuc.s.sonuc_gruplari.veri!.okunan).toBe(2);
    expect(sonuc.s.kapsam.join(" ")).not.toMatch(/tarihi okunamadı|yapılamadı/);
  });

  describe("uyuyan_soguk_d1", () => {
    const ARAMA = [300, 1_500, 3_000];
    const takiliKv = (): KVNamespace => new Proxy(env.KUNYE_KV, { get: (hedef, ad) => { const v = Reflect.get(hedef, ad, hedef); return ad === "getWithMetadata" ? () => new Promise(() => undefined) : typeof v === "function" ? v.bind(hedef) : v; } });
    /**
     * Okunan karar sayısı; satır D1'in uyanma süresidir. `eski`: sınır günü KV'de durmazken aynı sahnenin sonucu (`9d34fbdf`, 25 Aralık 2026'da koşuldu; aramanın üç hızında da aynı). KV'nin hiçbir hâli onu
     * kötüleştiremez. `dolu`: KV'de kayıt varken, canlı arama 0,3 / 1,5 / 3 sn'de yanıtlarken.
     */
    const TABLO: { uyanma: number; eski: number; dolu: number[] }[] = [
      { uyanma: 0, eski: 2, dolu: [2, 2, 2] },
      { uyanma: 1_500, eski: 2, dolu: [2, 2, 2] },
      { uyanma: 2_500, eski: 2, dolu: [2, 2, 2] },
      { uyanma: 4_000, eski: 2, dolu: [2, 2, 2] },
      { uyanma: 4_500, eski: 2, dolu: [2, 2, 2] },
      { uyanma: 6_000, eski: 0, dolu: [0, 2, 2] },
      { uyanma: 9_000, eski: 0, dolu: [0, 0, 0] },
    ];
    test.each(TABLO)("$uyanma ms", async ({ uyanma, eski, dolu }) => {
      const eskiler = await sogukKur([{ tarih: "2021-11-02" }, { tarih: "2021-10-01" }]);
      const oku = async (kv: "dolu" | "boş" | "takılı", arama_ms: number): Promise<number> => {
        kayma += 2 * 3_600_000; // başka isolate: bellek boş
        for (const kaynak of ["yargitay", "danistay"]) {
          await env.KUNYE_KV.delete(`s1:${kaynak}`);
          if (kv === "dolu") await env.KUNYE_KV.put(`s1:${kaynak}`, JSON.stringify({ sinir: "2021-11-02", enYeni: "2021-11-02", sonrasi: 0 }), { metadata: { y: Math.floor(simdi() / 1000) - 3_600 } });
        }
        const arsiv = { ...ab, env: envKur({ ARSIV_SOGUK: uyuyanDb(SOGUK, uyanma), ...(kv === "takılı" ? { KUNYE_KV: takiliKv() } : {}) }), arkaPlan: () => undefined };
        const yanit: Yanit = async (i) => (await gecikme(arama_ms), i.islem === "ara" ? arama(arsivDonemi(i) ? eskiler.map((k) => canliEsi(k)) : [yeniKunye(1)], 40) : HATA);
        const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, yanit, { arsiv }), 100);
        expect(gecen).toBeLessThan(3 * arama_ms + 11_500); // iki arama ve `getir`; D1 en çok iki adımı 5'er sn bekletir
        return sonuc.s.sonuc_gruplari.veri?.okunan ?? 0;
      };
      const okunan: number[] = [];
      for (const ms of ARAMA) okunan.push(await oku("dolu", ms));
      expect({ dolu: okunan, boş: await oku("boş", 300), takılı: await oku("takılı", 300) }).toEqual({ dolu, boş: eski, takılı: eski });
      expect(Math.min(...okunan)).toBeGreaterThanOrEqual(eski);
    }, 90_000);
  });

  test("sinir_gunu_kvdeyse_soguk_d1_takilsa_da_arsivin_donemi_aranir", async () => {
    const eskiler = await sogukKur([{ tarih: "2021-11-02" }, { tarih: "2021-10-01" }]);
    for (const kaynak of ["yargitay", "danistay"]) await env.KUNYE_KV.put(`s1:${kaynak}`, JSON.stringify({ sinir: "2021-11-02", enYeni: "2021-11-02", sonrasi: 0 }), { metadata: { y: Math.floor(simdi() / 1000) - 6 * 86_400 } });
    const arsiv = { ...ab, env: envKur({ ARSIV_SOGUK: yavasDb(SOGUK, 60_000, /kunye_tarih/) }), arkaPlan: () => undefined };
    const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, (i) => (i.islem === "ara" ? arama(arsivDonemi(i) ? eskiler.map((k) => canliEsi(k)) : [yeniKunye(1)], 40) : HATA), { arsiv }));
    expect(gecen).toBeLessThan(3_000);
    expect(sonuc.istekler.map((i) => i.islem)).toEqual(["ara", "ara", "getir"]);
    expect(sonuc.s.sonuc_gruplari.veri!.okunan).toBe(2);
    expect(sonuc.s.kapsam.join(" ")).not.toMatch(/tarihi okunamadı|yapılamadı/);
  });

  test("esleme_takilsa_da_kaynaktan_okumanin_suresi_kalir", async () => {
    // Arşiv araması jeton bekledi (28 sn), yeni kararlarınki 5 sn sürdü: eşleme 5 sn bekleseydi tek kararın kaynaktan okunmasına süre kalmazdı.
    const eskiler = await sogukKur([{ tarih: "2021-11-02" }]);
    const arsiv = { ...ab, env: envKur({ ARSIV_SOGUK: yavasDb(SOGUK, 60_000, /kunye_daire_esas/) }) };
    const yanit: Yanit = async (i) => {
      if (i.islem === "getir") return belge(metin(BOZMA, "2027-02-10"));
      await gecikme(arsivDonemi(i) ? 28_000 : 5_000);
      return arama(arsivDonemi(i) ? eskiler.map((k) => canliEsi(k)) : [yeniKunye(1)], 40);
    };
    const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, yanit, { arsiv }), 100);
    expect(sonuc.istekler.map((i) => i.islem)).toEqual(["ara", "ara", "getir"]);
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(sonuc.s.sonuc_gruplari.veri!.okunan).toBe(1);
  }, 60_000);

  test("sinir_gunu_yetismeyen_soru_yeniden_sorun_der_sonraki_soru_onu_kvden_bulur", async () => {
    const eskiler = await sogukKur([{ tarih: "2021-11-02" }, { tarih: "2021-10-01" }]);
    await sogukKur([{ tarih: "2021-11-02", kunye: { corpus_id: "danistay:1", source: "danistay", daire: "6. Daire" } }], 50); // boş arşivin günü saklanmaz
    const isler: Promise<unknown>[] = [];
    const sor = (ms: number) => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, (i) => (i.islem === "ara" ? arama(arsivDonemi(i) ? eskiler.map((k) => canliEsi(k)) : [yeniKunye(1)], 40) : HATA), { arsiv: { ...ab, env: envKur({ ARSIV_SOGUK: yavasDb(SOGUK, ms, /kunye_tarih/) }), arkaPlan: (is) => void isler.push(is) } });
    const { sonuc: ilk } = await sahteSaatle(async () => {
      const r = await sor(12_000);
      await Promise.all(isler); // yanıttan sonra süren okuma
      return r;
    });
    expect(ilk.istekler.filter(arsivDonemi)).toEqual([]);
    expect(ilk.s.kapsam.join(" ")).toContain("canlı arama yapılamadı (arşivin son karar tarihi okunamadı); o dönemin kararları eksik olabilir: birkaç saniye sonra yeniden sorun.");
    kayma += 2 * 3_600_000; // başka isolate: bellek boş
    const { sonuc: ikinci } = await sahteSaatle(() => sor(60_000));
    expect(ikinci.istekler.filter(arsivDonemi)).toHaveLength(1);
    expect(ikinci.s.sonuc_gruplari.veri!.okunan).toBe(2);
    expect(ikinci.s.kapsam.join(" ")).not.toMatch(/tarihi okunamadı|yeniden sorun/);
  });

  describe("takilan_tek_adim_kendi_payinda_kalir", () => {
    // Pay olmasaydı adım bütün süreyi (44,6 sn) tüketirdi. Sınır, sahte saatin G/Ç sırasında ilerlemesine yer bırakır; en uzun pay kaynaktan okumanındır (10 sn).
    const takili = async (): Promise<never> => (await gecikme(60_000), Promise.reject(new Error("geç")));
    const soguk = (desen: RegExp) => () => envKur({ ARSIV_SOGUK: yavasDb(SOGUK, 60_000, desen) });
    const adimlar: [string, () => Env, Record<string, unknown>, boolean, (s: KarsiTezSonucu) => string | null][] = [
      ["eşleme", soguk(/kunye_daire_esas/), { ...TAHLIYE, bolumler: ["kararlar"] }, false, (s) => s.sonuc_gruplari.neden],
      ["son tarih", soguk(/kunye_tarih/), { ...TAHLIYE, bolumler: ["kararlar"] }, false, (s) => s.kapsam.join(" ")],
      ["istisna", () => envKur({ ARSIV_SICAK: yavasDb(DB, 60_000, /MATERIALIZED/) }), { ...HEPSI, bolumler: ["istisna"] }, false, () => null],
      ["doktrin", () => envKur({ ARSIV_PAKET: { get: takili, head: takili, list: takili } }), { ...TAHLIYE, bolumler: ["doktrin"] }, false, () => null],
      ["getir", () => env, { ...TAHLIYE, bolumler: ["kararlar"] }, true, (s) => s.kapsam.find((c) => c.includes("kaynaktan alınamadı")) ?? ""],
    ];
    test.each(adimlar)("%s", async (_ad, arsivEnv, g, getirTakili, neden) => {
      await tbkYaz();
      const soguklar = await sogukKur(Array.from({ length: 2 }, () => ({})));
      const yanit: Yanit = async (i) => (i.islem === "ara" ? arama([yeniKunye(1), ...soguklar.map((k) => canliEsi(k))], 40) : getirTakili ? takili() : belge(metin(BOZMA, "2027-02-10")));
      const { sonuc, gecen } = await sahteSaatle(() => calistir(g, yanit, { arsiv: { ...ab, env: arsivEnv() } }));
      expect(gecen).toBeLessThan(getirTakili ? 13_500 : 9_500);
      const soz = neden(sonuc.s);
      if (soz !== null) expect(soz).toContain("süre doldu");
    });
  });

  test("kunye_onbellegi_takilirsa_yanit_gecikmez", async () => {
    const takiliKv = { put: () => new Promise(() => undefined), get: async () => null, list: async () => ({ keys: [] }) };
    const { sonuc, gecen } = await sahteSaatle(() => calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, hepsine(arama([yeniKunye(1)])), { env: envKur({ KUNYE_KV: takiliKv }) }));
    expect(sonuc.s.canli.veri!.kunyeler).toHaveLength(1);
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
  });

  test("sicak_kol_bes_saniyelik_dilimini_asarsa_kismi_sonucu_kullanilir", async () => {
    // Takılan gömme sözcükle bulunanları düşürmez: alt sorguların 5 sn'lik ortak süresi dolunca eldeki sonuç gelir.
    await sicakYaz(sicakKunye(1), metin(BOZMA, "2015-03-04"));
    const { sonuc, gecen } = await sahteSaatle(() => calistir(TAHLIYE, hepsine(arama([])), { arsiv: { ...ab, embed: () => new Promise(() => undefined) } }));
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
    expect(grupOzeti(sonuc.s)).toEqual({ bozma: 1 });
  });
});

// --- dayanak, yanıt boyu, sabit metinler ------------------------------------------------------------------------------

describe("dayanak", () => {
  const KANUN = Array.from({ length: 6 }, (_, i) => `Madde ${i + 1} – (1) (Değişik:2/3/2024-7499/${i + 1} md.) Kiraya veren ${i + 1} gün içinde başvurabilir.`).join("\n");
  const kanunYaz = (metni = KANUN) => yazBelge(ab, kanun("6098"), `${metni}\nMadde 7 – Kiracı bildirir.\nMadde 649 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.`, { vektorle: false });

  test("dayanak_yalniz_degisen_maddeleri_tasir", async () => {
    await kanunYaz();
    const anlati = `${ANLATI} 6098 sayılı Türk Borçlar Kanununun 7, 1, 2, 3, 4 ve 5. maddeleri ile 9999 sayılı Kanunun 8. maddesi uygulanmıştır.`;
    await sicakYaz(sicakKunye(1, { karar_tarihi: "2022-05-10" }), metin(BOZMA, "2022-05-10", anlati));
    const { s, zarf } = await calistir(TAHLIYE);
    const [k] = gosterilenler(s);
    const d = k!.dayanak_durumu!;
    expect(d.maddeler.map((m) => [m.madde, m.durum])).toEqual([["1", "karardan_sonra_degisti"], ["2", "karardan_sonra_degisti"], ["3", "karardan_sonra_degisti"]]);
    // Yazılmayan maddeler sayıyla anlatılır: kısa liste «öbürleri aynı» diye okunmasın.
    expect(d).toMatchObject({ toplam_madde: 7, kesildi: true });
    expect(d.aciklama).toMatch(/7 madde.*5 maddede.*1 maddede.*1 madde denetlenemedi/);
    expect(zarf.uyari).toContain("underlying_norm_amended");
    expect(s.kapsam.join(" ")).toContain("aynı kaldığını göstermez");
  });

  test("underlying_norm_amended_zarfa_cikar", async () => {
    await kanunYaz();
    const uyar = async (tarih: string) => {
      await sicakYaz(sicakKunye(1, { karar_tarihi: tarih }), metin(BOZMA, tarih, `${ANLATI} TBK'nın 1. maddesi uygulanmıştır.`));
      return calistir(TAHLIYE);
    };
    const sonra = await uyar("2022-05-10");
    expect(sonra.zarf.uyari).toContain("underlying_norm_amended");
    const once = await uyar("2026-05-10");
    expect(once.zarf.uyari).not.toContain("underlying_norm_amended");
    expect(gosterilenler(once.s)[0]!.dayanak_durumu).toMatchObject({ maddeler: [], toplam_madde: 1, kesildi: true });
  });

  test("dayanak_yalniz_gosterilen_kararlara_bakilir_ve_dusunce_soylenir", async () => {
    await kanunYaz();
    for (let i = 1; i <= 6; i++) await sicakYaz(sicakKunye(i, { karar_tarihi: "2022-05-10" }), metin(BOZMA, "2022-05-10", `${ANLATI} TBK'nın ${i}. maddesi uygulanmıştır.`));
    const { db, vurulan } = hataliDb(DB, /MATERIALIZED/);
    const { s, zarf } = await calistir({ ...TAHLIYE, boyut: 2 }, undefined, { arsiv: { ...ab, env: envKur({ ARSIV_SICAK: db }) } });
    expect(vurulan.sayi).toBe(1); // bütün kararlar tek okumada
    expect(gosterilenler(s)).toHaveLength(2);
    expect(gosterilenler(s).every((k) => k.dayanak_durumu === null)).toBe(true);
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("dayanak denetimi yapılamadı");
    expect(s.kapsam.join(" ")).toMatch(/2 kararın anılan maddelerine bakılamadı.*değişiklik yok demek değildir/);
  });
});

describe("yanıt boyu", () => {
  const boyu = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).length;
  /** 41 maddelik uzun kanun ve 45 karar: her karar değişmiş üç maddeyi anar, özetleri 300 karaktere dayanır. `daire`: kararın birimi; `ilk`: andığı üç ardışık maddenin ilki. */
  async function uzunSahne(daire: (i: number) => string, ilk = (i: number): number => (i % 38) + 1): Promise<SogukKunye[]> {
    const uzunNot = (i: number, tarih: string) => `(Değişik ${i}. fıkra: ${tarih}-7499/${i} md.; bu fıkranın uygulanacağı işlemler ile geçiş hükümleri değiştiren Kanunun yürürlük maddesinde ayrıca gösterilmiştir)`;
    await yazBelge(ab, kanun("6098"), `${Array.from({ length: 41 }, (_, i) => `Madde ${i + 1} – (1) ${uzunNot(i, "2/3/2024")} Kiraya veren başvurabilir. (2) ${uzunNot(i, "4/7/2025")} Kiracı bildirir.`).join("\n")}\nMadde 649 – Yürütür.`, { vektorle: false });
    const dolgu = "duruşma açılarak tarafların gösterdiği delillerin yeniden toplanması ve gerekirse keşif yapılarak uzman bilirkişiden denetime elverişli rapor alınması gerektiği gözetilerek";
    const hukumler = [ONAMA, BOZMA, RET, "hükmün DÜZELTİLEREK ONANMASINA", "asıl davaya ilişkin hükmün ONANMASINA, birleşen davaya ilişkin hükmün BOZULMASINA", "dosyanın incelenmeksizin mahkemesine GERİ ÇEVRİLMESİNE", "dosyanın görevli daireye GÖNDERİLMESİNE"];
    return sogukKur(
      Array.from({ length: 45 }, (_, i) => ({
        tarih: "2022-05-10",
        hukum: `${dolgu} ${hukumler[i % 7]!}`,
        anlati: `${ANLATI} 6098 sayılı Türk Borçlar Kanununun ${ilk(i)}, ${ilk(i) + 1} ve ${ilk(i) + 2}. maddeleri uygulanmıştır.`,
        kunye: { daire: daire(i) },
      })),
    );
  }

  test("en_kotu_kirk_kararlik_yanit_tavani_asmaz_ve_kisaltma_soylenir", async () => {
    const soguklar = await uzunSahne((i) => (i % 7 === 0 ? "Hukuk Genel Kurulu" : `${(i % 20) + 1}. Hukuk Dairesi`));
    const { zarf, s } = await calistir({ ...TAHLIYE, boyut: 5 }, hepsine(arama(soguklar.map((k) => canliEsi(k)), 5_000)));
    expect(s.sonuc_gruplari.veri!.okunan).toBe(37); // 40 kararın 6'sı genel kurulun, 3'ü yazılır
    expect(gosterilenler(s).length).toBeGreaterThan(25);
    expect(boyu(zarf)).toBeLessThanOrEqual(YANIT_AZAMI_BAYT);
    expect(JSON.stringify(zarf).length).toBeLessThanOrEqual(48_000);
    expect(zarf.uyari).toContain("yanit_kirpildi");
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("yanit_kirpildi");
    // Kısalan yalnız değişiklik notlarıdır: karar, sayı ve «değişti» bilgisi kalır.
    expect(gosterilenler(s).every((k) => k.dayanak_durumu!.maddeler.length > 0 && k.hukum_ozeti !== null)).toBe(true);
    expect(s.ust_kararlar).toMatchObject({ durum: "kismi", neden: expect.stringContaining("içinden 3 tanesi yazıldı") });
    expect(gosterilenler(s).every((k) => k.konu_alintisi === ANLATI)).toBe(true);
    expect(zarf.sorgu_yorumu.notlar.join(" ")).not.toContain("üst karar");
    expect(zarf.uyari).toContain("underlying_norm_amended");
  }, 60_000);

  test("okunanlarin_hepsi_ust_kararsa_yanit_yine_tavani_asmaz_yazilmayanlar_sayilir", async () => {
    // Yalnız madde soruldu, okunan 40 kararın hepsi üst karar; en eski sayılan içtihadı birleştirme kararı listenin başında kalmalıdır.
    const soguklar = await uzunSahne((i) => (i === 3 ? "Hukuk İçtihadı Birleştirme Genel Kurulu" : "Hukuk Genel Kurulu"), () => 1);
    // Link boyu yalnız yanıtı büyütmek içindir (kaynağınki en çok 64): her adımda sığacak kadar karar kalır.
    for (const [link, adet] of [[64, 30], [300, 25], [700, 20], [1_000, 17]] as const) {
      const esler = soguklar.map((k, i) => canliEsi(k, link > 0 ? { resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${"a".repeat(link)}${i}` } : {}));
      const { zarf, s } = await calistir({ maddeler: [{ kanun_no: "6098", madde: "2" }], boyut: 5 }, hepsine(arama([...[1, 2, 3, 4, 5].map((i) => yeniKunye(i)), ...esler], 5_000)));
      expect(boyu(zarf)).toBeLessThanOrEqual(YANIT_AZAMI_BAYT);
      expect(JSON.stringify(zarf).length).toBeLessThanOrEqual(48_000);
      expect(zarf.uyari).toContain("yanit_kirpildi");
      expect(zarf.uyari).not.toContain("yanit_hedefi_asildi");
      expect(s.sonuc_gruplari.veri!.okunan).toBe(40); // sayı kısalmaz
      const { kararlar } = s.ust_kararlar.veri!;
      expect(kararlar[0]!.kunye.daire).toBe("Hukuk İçtihadı Birleştirme Genel Kurulu");
      expect.soft(kararlar, String(link)).toHaveLength(adet);
      // Yazılmayanlar türleriyle sayılır: kaybolmuş gibi olmazlar.
      expect(s.ust_kararlar.durum).toBe("kismi");
      const [, toplam, yazilan, turler] = /(\d+) üst kararın ilk (\d+) tanesi yazıldı \(yanıt boyu sınırı\); yazılmayanların türü: (.+)$/.exec(s.ust_kararlar.neden!)!;
      expect([Number(toplam), Number(yazilan)]).toEqual([40, kararlar.length]);
      expect([...turler!.matchAll(/ (\d+)/g)].reduce((n, x) => n + Number(x[1]), 0)).toBe(40 - kararlar.length);
      expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain(`üst kararların ilk ${kararlar.length} tanesi yazıldı`);
      expect(yasakSozBul(s.ust_kararlar.neden!)).toEqual([]);
    }
  }, 60_000);

  /** Üç maddeyi anan 3.000 karar, hepsi ayrı hücrede; `uzunSahne` kanununun ilk üç maddesi. */
  const UC_MADDE = { ...TAHLIYE, maddeler: ["1", "2", "3"].map((madde) => ({ kanun_no: "6098", madde })) };
  const ucMaddeSay = (): Promise<void> => sayimYaz(["6098/1", "6098/2", "6098/3"], 3_000, 3_000, { mahkeme: "bam" });
  /** Kaynağın en uzun kimliğiyle (64 karakter) kurulan link. */
  const uzunEs = (k: SogukKunye, i: number): Kunye => canliEsi(k, { resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${"a".repeat(62)}${10 + i}` });

  test("yanit_siniri_asilinca_satirlar_toplanir_payda_ayni", async () => {
    const soguklar = await uzunSahne((i) => (i % 7 === 0 || i === 1 ? "Hukuk Genel Kurulu" : `${(i % 20) + 1}. Hukuk Dairesi`));
    await depoYaz();
    const yanit = hepsine(arama([...[1, 2, 3, 4, 5].map((i) => yeniKunye(i)), ...soguklar.map((k, i) => canliEsi(k, { resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${"a".repeat(1000)}${i}` }))], 5_000)); // uzun link: sayımla birlikte tavan aşılsın
    const sayimsiz = await calistir({ ...UC_MADDE, boyut: 1 }, yanit);
    expect(sayimsiz.zarf.uyari).not.toContain("yanit_kirpildi");
    await ucMaddeSay();
    const uzun = (await calistir({ ...UC_MADDE, bolumler: ["dagilim"] }, yanit)).s.dagilim.veri!;
    expect(uzun.map((d) => [d.payda, d.satirlar.length])).toEqual([[3_000, 40], [3_000, 40], [3_000, 40]]);

    const { zarf, s } = await calistir({ ...UC_MADDE, boyut: 1 }, yanit);
    expect(JSON.stringify(sayimsiz.zarf).length + JSON.stringify(uzun).length).toBeGreaterThan(48_000);
    expect(boyu(zarf)).toBeLessThanOrEqual(YANIT_AZAMI_BAYT);
    expect(JSON.stringify(zarf).length).toBeLessThanOrEqual(48_000);
    expect(zarf.uyari).toContain("yanit_kirpildi");
    // Önce dağılımın satırları toplanır: kararlara ve notlarına dokunulmaz.
    for (const b of ["sonuc_gruplari", "ust_kararlar", "canli", "istisnalar"] as const) expect(s[b], b).toEqual(sayimsiz.s[b]);
    expect(zarf.sorgu_yorumu.notlar.find((n) => n.startsWith("yanit_kirpildi"))).toBe(
      "yanit_kirpildi: yanıt boyu sınırı yüzünden dağılımın satırları toplandı; sayılar kısalmadı. Dağılımın uzun hâli için bolumler alanına yalnız dagilim yazın",
    );
    expect(satirToplami(s)).toEqual([3_000, 3_000, 3_000]);
    for (const [i, d] of s.dagilim.veri!.entries()) {
      expect([d.payda, d.okunamayan, d.tur_toplamlari]).toEqual([uzun[i]!.payda, uzun[i]!.okunamayan, uzun[i]!.tur_toplamlari]);
      expect(d.satirlar).toHaveLength(20);
      expect(d.kapsam).toContain("Toplam 20 satır yazıldı");
      expect(d.kapsam).not.toContain("40 satır");
    }
  }, 60_000);

  test("dagilim_gelince_ust_kararlar_yariya_inmez", async () => {
    // Yalnız madde soruldu; bütün kararlar üst karardır ve en uzun hâlleriyle 40'ı tavanı az aşar: yalnız sığmayanlar yazılmaz, sayım gelince birkaçı daha düşer.
    const soguklar = await uzunSahne(() => "Hukuk Genel Kurulu", () => 1);
    const soru = { daire: "HGK", maddeler: [UC_MADDE.maddeler[0]!], boyut: 3 };
    for (const [ad, es, yalniz, sayimla] of [["uzun link", uzunEs, 30, 29]] as const) {
      const yanit = hepsine(arama(soguklar.map(es), 5_000));
      for (const o of (await R2.list({ prefix: "sayim/" })).objects) await R2.delete(o.key);
      sayimOnbelleginiBosalt();
      const sayimsiz = await calistir(soru, yanit);
      expect.soft(gosterilenler(sayimsiz.s), ad).toHaveLength(yalniz);
      // Dağılım satırsız da olsa (kurulun sayılan kararı yok) sabit cümleleri yer tutar.
      await ucMaddeSay();
      const { zarf, s } = await calistir(soru, yanit);
      expect.soft(s.dagilim, ad).toMatchObject({ durum: "bos", veri: [{ payda: 0, satirlar: [] }] });
      expect.soft(gosterilenler(s), ad).toHaveLength(sayimla);
      expect.soft(boyu(zarf), ad).toBeLessThanOrEqual(YANIT_AZAMI_BAYT);
      expect.soft(boyu(zarf), ad).toBeGreaterThan(42_000); // yer boş kalmaz
      expect.soft(s.ust_kararlar.neden, ad).toContain(`40 üst kararın ilk ${sayimla} tanesi yazıldı`);
    }
  }, 60_000);

  test("uc_maddeli_en_uzun_yanit_da_tavani_asmaz_hicbir_sayi_dusmez", async () => {
    // [birim, link, boyut, gösterilen karar, kararın maddeleri]: dağılımın satırları gider, yine sığmazsa kararlar her zamanki sırayla kısalır.
    const kisaEs = (k: SogukKunye): Kunye => canliEsi(k);
    const hepsiDaire = (i: number): string => `${(i % 20) + 1}. Hukuk Dairesi`;
    const sahneler: [(i: number) => string, (k: SogukKunye, i: number) => Kunye, number, number, number][] = [
      [hepsiDaire, uzunEs, 5, 21, 1],
      [hepsiDaire, kisaEs, 5, 21, 1],
      [(i) => (i % 7 === 0 || i === 1 ? "Hukuk Genel Kurulu" : hepsiDaire(i)), uzunEs, 4, 21, 1],
    ];
    for (const [daire, es, boyut, adet, madde] of sahneler) {
      await SOGUK.prepare("DELETE FROM kunye").run();
      const soguklar = await uzunSahne(daire);
      await ucMaddeSay();
      const { zarf, s } = await calistir({ ...UC_MADDE, boyut }, hepsine(arama([...[1, 2, 3, 4, 5].map((i) => yeniKunye(i)), ...soguklar.map(es)], 5_000)));
      expect.soft(boyu(zarf)).toBeLessThanOrEqual(YANIT_AZAMI_BAYT);
      expect.soft(zarf.uyari).not.toContain("yanit_hedefi_asildi");
      expect.soft(gosterilenler(s)).toHaveLength(adet);
      expect.soft(Math.max(...gosterilenler(s).map((k) => k.dayanak_durumu!.maddeler.length))).toBe(madde);
      expect.soft(zarf.sorgu_yorumu.notlar.find((n) => n.startsWith("yanit_kirpildi"))).toMatch(/dağılımın yıl ve daire satırları yazılmadı, karar başına en çok .*sayılar kısalmadı\. Dağılımın uzun hâli .*\. Bir kararın bütün maddeleri için karar_getir/);
      // On beş türün hepsi var: en kısa hâlde kalan satırlar tür toplamlarının yinelenmesi olurdu, kararlardan önce onlar gider.
      expect.soft(s.dagilim.veri!.map((d) => [d.payda, Object.values(d.tur_toplamlari).reduce((x, y) => x + y, 0), d.satirlar.length])).toEqual([[3_000, 3_000, 0], [3_000, 3_000, 0], [3_000, 3_000, 0]]);
      for (const d of s.dagilim.veri!) expect.soft(d.kapsam).toContain("Yıl ve daire satırları yazılmadı; türlere göre sayılar tur_toplamlari alanındadır.");
    }
  }, 60_000);

  test("listeden_gelen_kararlarla_da_yanit_tavani_asilmaz", async () => {
    // Yalnız madde sorulur; okunan 40 kararın 30'u listeden, kalanı aramadan gelir. [birim, canlı künyeler, okunan, gösterilen]
    const hepsiDaire = (i: number): string => `${(i % 20) + 1}. Hukuk Dairesi`;
    const HGK = (): string => "Hukuk Genel Kurulu";
    // Karışık soru: iki arama yapılır, listesiz ve sayılmayan madde ayrıca yazılır.
    const KARISIK = [{ kanun_no: "6100", madde: "353" }, { kanun_no: "6098", madde: "40" }, { kanun_no: "6098", madde: "1" }];
    const sahneler: [string, (i: number) => string, ((k: SogukKunye, i: number) => Kunye) | null, number, number, typeof KARISIK?][] = [
      ["karışık soru", (i) => (i % 2 === 0 ? HGK() : hepsiDaire(i)), uzunEs, 40, 25, KARISIK],
      ["kurul, uzun link", HGK, uzunEs, 40, 27],
      ["kurul, yalnız liste", HGK, null, 30, 29],
      ["üçte biri kurul", (i) => (i % 3 === 0 ? HGK() : hepsiDaire(i)), uzunEs, 40, 26],
      ["daireler", hepsiDaire, uzunEs, 40, 21],
    ];
    for (const [ad, daire, es, okunan, gosterilen, maddeler = UC_MADDE.maddeler] of sahneler) {
      await SOGUK.prepare("DELETE FROM kunye").run();
      const soguklar = await uzunSahne(daire, () => 1);
      await sayimaYaz(soguklar, soguklar.map((_, i) => ({ tur: SONUC_TURLERI[i % 7]!, maddeler: ["6098/1", "6098/2", "6098/3"], usul: ["6100/353"] })));
      const { zarf, s, istekler } = await calistir({ maddeler, boyut: 5 }, hepsine(arama(es === null ? [] : [...[1, 2, 3, 4, 5].map((i) => yeniKunye(i)), ...soguklar.map(es)], es === null ? 0 : 5_000)));
      expect.soft(istekler, ad).toHaveLength(maddeler === KARISIK ? 2 : 1);
      expect.soft(s.sonuc_gruplari.veri!.okunan, ad).toBe(okunan);
      expect.soft(boyu(zarf), ad).toBeLessThanOrEqual(YANIT_AZAMI_BAYT);
      expect.soft(boyu(zarf), ad).toBeGreaterThan(42_000); // kademe gereğinden çok kısaltmaz
      expect.soft(zarf.uyari, ad).not.toContain("yanit_hedefi_asildi");
      expect.soft(gosterilenler(s), ad).toHaveLength(gosterilen);
      expect.soft(s.dagilim.veri!.map((d) => d.payda), ad).toEqual(maddeler === KARISIK ? [45, 0, 45] : [45, 45, 45]);
    }
  }, 60_000);

  test("en_kisa_hal_de_sigmazsa_soylenir", async () => {
    // Kaynağın linki en çok 64 karakterlik kimlikten kurulur; bu boy yalnız uyarının sınanması içindir.
    const soguklar = await sogukKur(Array.from({ length: 6 }, () => ({ hukum: BOZMA, kunye: { daire: "Hukuk Genel Kurulu" } })));
    const { zarf } = await calistir(TAHLIYE, hepsine(arama(soguklar.map((k, i) => canliEsi(k, { resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${"a".repeat(20_000)}${i}` })))));
    expect(zarf.uyari).toEqual(expect.arrayContaining(["yanit_kirpildi", "yanit_hedefi_asildi"]));
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("yanit_hedefi_asildi: yanıt en kısa hâliyle de boy sınırının üstünde kaldı");
  });

  test("kisa_yanit_kirpilmaz", async () => {
    const { yanit } = await doluSahne();
    expect((await calistir(HEPSI, yanit)).zarf.uyari).not.toContain("yanit_kirpildi");
  });

  test("kirk_metinden_cok_okunmaz", async () => {
    const soguklar = await sogukKur(Array.from({ length: 45 }, () => ({})));
    let okuma = 0;
    const kova = { get: (a: string, o?: R2GetOptions) => (okuma++, R2.get(a, o as R2GetOptions)), head: (a: string) => R2.head(a), list: (o: R2ListOptions) => R2.list(o) };
    const { s, istekler } = await calistir({ ...TAHLIYE, bolumler: ["kararlar"] }, (i) => (i.islem === "ara" ? arama([yeniKunye(1), ...soguklar.map((k) => canliEsi(k))]) : belge(metin(BOZMA, "2027-02-10"))), { arsiv: { ...ab, env: envKur({ ARSIV_PAKET: kova }) } });
    expect(istekler.map((i) => i.islem)).toEqual(["ara", "ara"]);
    expect(okuma).toBe(40);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(40);
    expect(s.kapsam.join(" ")).toContain("Okuma sınırı");
  });
});

test("sabit_metinlerde_yasak_soz_yok", async () => {
  // Alıntılar (hüküm özeti, not, madde, makale) dışındaki bütün metinler taranır; sahneler farklı cümleleri açar.
  const { yanit } = await doluSahne();
  const ALINTI = new Set(["hukum_ozeti", "incelenen_hukum", "alinti", "metin", "baslik", "kunye", "kunyeler", "sorgu"]);
  const metinler = (d: unknown): string[] => (typeof d === "string" ? [d] : typeof d !== "object" || d === null ? [] : Object.entries(d).flatMap(([k, v]) => (ALINTI.has(k) ? [] : metinler(v))));
  const ciktilar = [
    await calistir(HEPSI, yanit),
    await calistir(HEPSI, () => HATA),
    await calistir(HEPSI, () => HATA, { arsiv: null }),
    await calistir(TAHLIYE),
    await calistir({ maddeler: [{ kanun_no: "6098", madde: "53/ç" }, { kanun_no: "9999", madde: "5" }] }, yanit),
    await calistir({ ...HEPSI, bolumler: ["dagilim"] }),
    await calistir({ ...HEPSI, bolumler: ["doktrin", "istisna"] }),
    await calistir({ konu: "taahhüt -tahliye" }), // sıcaktakiler elenir
    await calistir(TAHLIYE, () => ({ tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" })),
    await calistir(TAHLIYE, hepsine(arama([yeniKunye(1)], 40)), { arsiv: { ...ab, env: envKur({ ARSIV_SOGUK: hataliDb(SOGUK, /kunye_tarih/).db }) } }),
  ];
  // Yayımlanmış sayımla: dolu, süzgeçli, anılmayan madde, tanınmayan daire, maddesiz, okunamayan.
  await sayimYaz(["6098/352", "6098/geçici 1", "657/5"], 60);
  const dagilim = { ...HEPSI, bolumler: ["dagilim"] };
  ciktilar.push(
    await calistir({ ...dagilim, maddeler: [["6098", "352"], ["657", "5"], ["6098", "1"]].map(([kanun_no, madde]) => ({ kanun_no, madde })) }),
    await calistir({ ...dagilim, daire: "Yargıtay", yil_bas: 2005 }),
    await calistir({ ...dagilim, daire: "Danıştay" }),
    await calistir({ ...dagilim, daire: "Olmayan Kurul" }),
    await calistir({ ...TAHLIYE, bolumler: ["dagilim"] }),
    await calistir(HEPSI, yanit, { arsiv: sayimEngelli(() => Promise.reject(new Error("sahte"))) }),
  );
  expect(ciktilar.slice(-6).map(({ s }) => s.dagilim.durum)).toEqual(["tamam", "tamam", "bos", "yapilamadi", "yapilamadi", "yapilamadi"]);
  for (const { zarf } of ciktilar) for (const m of metinler(zarf)) expect(yasakSozBul(m), m).toEqual([]);
});

test("gunlukte_konu_ve_metin_yok", async () => {
  const { yanit } = await doluSahne();
  await calistir(HEPSI, yanit);
  await calistir(HEPSI, () => Promise.reject(new Error("tahliye taahhüdü")));
  expect(gunlukler.length).toBeGreaterThan(0);
  const hepsi = gunlukler.join("\n");
  expect(hepsi).not.toMatch(/tahliye|taahhüd|kiracı|onanma|bozulma|deneme|2019\/10/i);
  const [satir] = gunlukler.flatMap((g) => (g.includes('"karsi_tez_tara"') ? [JSON.parse(g) as Record<string, unknown>] : []));
  expect(satir).toMatchObject({ istek: 2, okunan: 7 });
});
