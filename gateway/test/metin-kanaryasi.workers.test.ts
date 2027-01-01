// Belge metni kanaryası GERÇEK bekçiyle: istek gövdesi denetimi, devre ve kaynak katmanı üretimdekidir; yalnız ağ (`fetch`) sahtedir. Belgeler uydurmadır.

import { abortAllDurableObjects, listDurableObjectIds, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { KovaBekcisi } from "../src/bekci";
import { kaynakCagirAyrintili } from "../src/kaynak/cagir";
import { manifestler as gercek } from "../src/manifestler";
import { METIN_ANAHTARI, metinVerilirMi, type MetinKaydi } from "../src/metin-kaydi";
import { metinTuru } from "../src/metin-kanaryasi";
import { pdfKur, satirlar, type Sayfa } from "./kaynak/pdf-kur";
import { gercekBekle, SabitSaat, SahteSaat } from "./yardimci/bekci-ortami";
import { docxYap } from "./yardimci/docx-yap";
import { ornekOge } from "./yardimci/kunye-ornek";

type Manifest = { kova: string; durum: string; izinli_hostlar: string[]; veri?: { ornek: string; tur: string } | null; genel_adaptor?: { kurum: string; belge_turu?: string } | null };
const KAYNAKLAR = gercek.kaynaklar as unknown as Record<string, Manifest>;
const ADLAR = Object.entries(KAYNAKLAR).filter(([ad, m]) => m.durum === "aktif" && metinVerilirMi(ad, m)).map(([ad]) => ad);

const NUMARA: Record<string, string> = {
  reklam: "374", rekabet: "26-32-939-397", spk: "2026-92", tbb: "2026-907", cigm: "5-2", higm: "5-2", arabuluculuk: "2026", bilirkisilik: "5-2", tihek: "2026-12",
  bursabelediye: "A002.Y.001", sanliurfavalilik: "2026-4", btk: "2026-dk-yed-289",
};
const KIMLIK: Record<string, string> = { aym: "aym:BireyselBasvuru:abc-123", bedesten: "bedesten:123456", hudoc: "hudoc:001-123456", kvkk: "kvkk:2026-92", uyusmazlik: "uyusmazlik:2026-12" };
const AB_KIMLIK = "ab_baskanligi:1980-9-80-okk-tr";
/** Uyarlayıcının açmayı kabul ettiği biçimde belge adresleri; yazılmayan kaynakta ana makine yeter. */
const ADRES: Record<string, string> = {
  reklam: "https://ticaret.gov.tr/data/6a00000000000000000000b3/bulten.docx",
  rekabet: "https://www.rekabet.gov.tr/Karar?kararId=11111111-2222-3333-4444-555555555501",
  spk: "https://spk.gov.tr/data/6b00000000000000000000b1/2026-92.pdf",
  tcmb: "https://www.tcmb.gov.tr/wps/wcm/connect/00000000-0000-4000-8000-000000000000/a.pdf?MOD=AJPERES",
  bddk: "https://www.bddk.org.tr/Mevzuat/DokumanGetir/1351",
  tbb: "https://www.barobirlik.org.tr/disiplin-kararlari/907",
  tihek: "https://www.tihek.gov.tr/public/images/kararlar/a95b.pdf",
  btk: "https://www.btk.gov.tr/s3/web-btk-site/00000000-0000-4000-8000-000000000000/2026/10/00000000-0000-4000-8000-000000000001.pdf",
  hsk: "https://www.hsk.gov.tr/Eklentiler/a.pdf",
  kgk: "https://www.kgk.gov.tr/Portalv2Uploads/files/Duyurular/v2/ornek.pdf",
  cigm: "https://cigm.adalet.gov.tr/Resimler/SayfaDokuman/a.pdf",
  higm: "https://higm.adalet.gov.tr/Resimler/SayfaDokuman/a.pdf",
  bilirkisilik: "https://bilirkisilik.adalet.gov.tr/Resimler/SayfaDokuman/a.pdf",
  arabuluculuk: "https://adb.adalet.gov.tr/Resimler/SayfaDokuman/a.pdf",
  yuksekogretim: "https://www.yok.gov.tr/documents/documents/0123456789abc.pdf",
  bursabelediye: "https://www.bursa.bel.tr/yonetmelikler/dosya/A002.Y.001",
  gaziantepbelediye: "https://dosya.gaziantep.bel.tr/uploads/a.pdf",
  sanliurfavalilik: "https://www.sanliurfa.gov.tr/ornek-konu-genel-emir-2026-4",
  ab_baskanligi: "https://www.ab.gov.tr/files/ardb/evt/2_turkiye_ab_iliskileri/2_1_ortaklik_iliskileri/1980_9_80_okk_tr.pdf",
};

/** Kanaryanın listeden okuduğu ilk öge. */
function oge(ad: string): Record<string, unknown> {
  const m = KAYNAKLAR[ad]!;
  const resmi_link = ADRES[ad] ?? `https://${m.izinli_hostlar[0]}/belge.pdf`;
  if (m.veri != null) return { tip: "resmi_veri", kaynak: ad, kimlik: ad === "ab_baskanligi" ? AB_KIMLIK : m.veri.ornek, kurum: "K", veri_turu: m.veri.tur, tarih: null, baslik: "9/80 Sayılı Örnek Karar", metin_durumu: "acilabilir", resmi_link, bilgi: {} };
  if (ad === "resmi_gazete" || ad === "mevzuat_gov") return ornekOge(ad, 1);
  if (ad in KIMLIK) return { ...ornekOge(undefined, 1), kaynak: ad, kimlik: KIMLIK[ad]! };
  const no = NUMARA[ad];
  return { tip: "kurum_belgesi", kaynak: ad, kimlik: `${ad}:${no ?? "b0123456789abc"}`, kurum: m.genel_adaptor!.kurum, tur: m.genel_adaptor!.belge_turu ?? "karar", sayi: no ?? null, tarih: null, baslik: "Örnek", metin_durumu: "acilabilir", resmi_link, tr_uri: null };
}

const pdfYaniti = (b: Uint8Array): Response => new Response(b, { headers: { "content-type": "application/pdf" } });
const html = (govde: string, durum = 200): Response => new Response(govde, { status: durum, headers: { "content-type": "text/html; charset=utf-8" } });
const taranmisPdf = (): Uint8Array => pdfKur([{ resimler: [["Govde1", 0, 0, 595, 842]] }], { Govde1: { en: 1600, boy: 2200 } });
const satirliPdf = (...s: string[]): Response => pdfYaniti(pdfKur([{ metin: s.map((t, i): [number, number, string] => [50, 780 - i * 14, t]) } satisfies Sayfa]));

// --- dünya: gerçek bekçiler, sahte ağ ve KV --------------------------------------------------------------------------------------

const saatler = new Map<string, SahteSaat>();
let istekler: string[];
let depo: Map<string, string>;
/** Denemenin dokunmaması gereken bağlamalara erişimler. */
let erisim: string[];
const casus = (ad: string) => new Proxy({}, { get: (_t, uye) => (erisim.push(`${ad}.${String(uye)}`), () => undefined) });
const kv = { get: async (k: string) => depo.get(k) ?? null, put: async (k: string, v: string) => void depo.set(k, v) };

async function sifirla(): Promise<void> {
  for (const k of await listDurableObjectIds(env.BEKCI)) await runInDurableObject(env.BEKCI.get(k), (_b: KovaBekcisi, d) => d.storage.deleteAll());
  await abortAllDurableObjects();
  saatler.clear();
}

beforeEach(async () => {
  await sifirla();
  gun = ILK_GUN;
  [istekler, depo, erisim] = [[], new Map(), []];
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

/** Gün sırası 7'nin katı: tek kaynaklı listenin her seçim kuralında sırasıdır. */
const ILK_GUN = Math.ceil(Date.UTC(2027, 0, 4) / 86_400_000 / 7) * 7;
let gun = ILK_GUN;

/** `adlar`ın tek günlük turu. */
async function tur(adlar: readonly string[], ag: (adres: string) => Response, ogeler: Record<string, Record<string, unknown>> = {}): Promise<MetinKaydi> {
  const manifestler = { ...gercek, kaynaklar: Object.fromEntries(adlar.map((ad) => [ad, KAYNAKLAR[ad]!])) } as unknown as typeof gercek;
  const sahteFetch = (async (girdi: RequestInfo | URL) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : girdi.url;
    istekler.push(adres);
    return ag(adres);
  }) as typeof fetch;
  for (const kova of new Set(adlar.map((ad) => KAYNAKLAR[ad]!.kova))) {
    if (saatler.has(kova)) continue;
    const saat = new SahteSaat();
    saatler.set(kova, saat);
    await runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName(kova)), (b: KovaBekcisi) => {
      b.saat = saat;
      b.manifestler = manifestler;
      b.kaynakCagir = (e, k, i, g, s) => kaynakCagirAyrintili({ ...e, UA_ILETISIM: "https://ornek.invalid" } as never, k, i, g, { ...s, fetchFn: sahteFetch, manifestler });
    });
  }
  const listeler = new Map(adlar.map((ad) => [ad, { ogeler: [ogeler[ad] ?? oge(ad)], toplam: 1, uyarilar: [] }]));
  const dunya = { ...env, KUNYE_KV: kv, ...Object.fromEntries(["HAM", "ARSIV_PAKET", "ARSIV_KUYRUK", "ARSIV_SICAK", "ARSIV_SOGUK", "ARSIV_VEKTOR", "AI", "OAUTH_KV"].map((ad) => [ad, casus(ad)])) };
  let bitti = false;
  const is = metinTuru(dunya as never, { manifestler, saat: new SabitSaat(gun * 86_400_000 + 6 * 3_600_000) }, listeler).finally(() => (bitti = true));
  for (let t = 0; !bitti && t < 4000; t++) {
    await Promise.race([is, gercekBekle(3)]);
    if (!bitti) for (const s of saatler.values()) s.atla();
  }
  await is;
  return JSON.parse(depo.get(METIN_ANAHTARI) ?? "{}") as MetinKaydi;
}

/** Ertesi gün: devre süreleri de dolmuştur. */
const ertesiGun = (): void => {
  gun++;
  for (const s of saatler.values()) s.now += 86_400_000;
};

// --- sınamalar -------------------------------------------------------------------------------------------------------------------

describe("her kaynağın metin isteği ağa ulaşır", () => {
  test.each(ADLAR)("%s", async (ad) => {
    await tur([ad], () => pdfYaniti(taranmisPdf()));
    expect(istekler.length, "istek bizim denetimimizde kalmamalı").toBeGreaterThan(0);
    expect(erisim, "ham kayıt, arşiv ve kuyruk kullanılmaz").toEqual([]);
  });
});

const KARAR_METNI = ["Örnek gerekçe satırı, yeterince uzun bir karar gövdesi için yazılmıştır.", "İkinci satır da aynı biçimde uydurulmuştur ve başka bir şey söylemez.", "Üçüncü satır metni iki yüz karakterin üzerine taşır, sonrası gerekmez.", "Dördüncü satır payı artırır ve bölümü kapatır."];
const SAGLAM: Record<string, () => Response> = {
  reklam: () =>
    new Response(
      docxYap([
        "T.C.", "TİCARET BAKANLIĞI", "Reklam Kurulu Başkanlığı", "BASIN BÜLTENİ", "Toplantı Tarihi : 10.12.2026", "Toplantı Sayısı : 374", "1)", "Dosya No: 2026/1001", "Şikayet Edilen: Örnek Gıda A.Ş.",
        "Şikayet Edilen Reklam: İnternet sitesindeki tanıtımlar", "Reklam Yayın Tarihi: 01.10.2026", "Yayınlandığı Mecra: İnternet", "Tespitler: Yapılan incelemede ürünün tanıtıldığı görülmüştür.",
        "Değerlendirme/Karar: Buna göre, reklam veren Örnek Gıda A.Ş. hakkında, 6502 sayılı Kanun’un 63 üncü ve 77/12 nci maddeleri uyarınca 550.059 TL idari para cezası verilmesine karar verilmiştir.",
        "2)", "Dosya No: 2026/1002", "Şikayet Edilen: Örnek İçecek A.Ş.", "Şikayet Edilen Reklam: İnternet sitesindeki tanıtımlar", "Reklam Yayın Tarihi: 02.10.2026", "Yayınlandığı Mecra: İnternet",
        "Tespitler: Yapılan incelemede ürünün tanıtıldığı görülmüştür.", "Değerlendirme/Karar: Buna göre, reklam veren Örnek İçecek A.Ş. hakkında, 6502 sayılı Kanun’un 63 üncü ve 77/12 nci maddeleri uyarınca 550.059 TL idari para cezası verilmesine karar verilmiştir.",
      ]),
    ),
  rekabet: () => satirliPdf("Rekabet Kurumu Başkanlığından,", "REKABET KURULU KARARI", "Dosya Sayısı : 2026-1-001", "Karar Sayısı : 26-32/939-397", "Karar Tarihi : 05.11.2026", ...KARAR_METNI),
  tihek: () =>
    satirliPdf(
      "T.C.", "KURUL KARARI", "Başvuru Numarası : 2025/81", "Toplantı Tarihi/Sayısı : 04.09.2026/247", "Karar Numarası : 2026/12", "Başvuran : A.B.C.",
      "I. BAŞVURU KONUSU", "1. Başvuru, Uydurmaad Örneksoy hakkındaki işleme ilişkindir.",
      "II. DEĞERLENDİRME VE GEREKÇE", "2. Başvuruda ayrımcılık yasağı incelenmiştir, başvuruda ayrımcılık yasağı incelenmiştir.",
      "III. KARAR", "1. Başvurunun REDDİNE,", "04.09.2026 tarihinde OY BİRLİĞİYLE karar verildi.", "Kurgu BAŞKANOĞLU", "Kurul Başkanı",
    ),
  tbb: () =>
    html(
      `<html><body><nav>Menü yazısı</nav><article class="dk-doc" tabindex="0"><h2>Örnek Disiplin Kurulu Kararı</h2><span class="sr-only">Karar tarihi: 7 Kasım 2026. Esas numarası: 2026/115. Karar numarası: 2026/907. Konu: Örnek konu.</span>` +
        `<div class="dk-doc-meta"><span><b>Tarih:</b> <time>7 Kasım 2026</time></span> <span><b>Esas No:</b> 2026/115</span> <span><b>Karar No:</b> 2026/907</span></div><div class="dk-doc-metin"><p><strong>Konu:</strong> Örnek konu</p>` +
        `${["İtiraz eden şikâyetli tanığın dinlenmediğini bildirmiştir.", "Baro Disiplin Kurulunca kınama cezası verilmesine karar verilmiştir.", "Gereği düşünüldü:", "İtirazın reddine, kararın onanmasına oybirliği ile karar verildi.", "Baro Disiplin Kurulunca kınama cezası verilmesine karar verilmiştir. İtirazın reddine, kararın onanmasına oybirliği ile karar verildi."].map((p) => `<p>${p}</p>`).join("")}</div></article><footer>Alt bilgi</footer></body></html>`,
    ),
  sanliurfavalilik: () =>
    html(
      `<!DOCTYPE html><html><body><nav><a href="/x">Menü</a></nav><div class="row"><div class="col"><div class="icerik" id="w0">${["GENEL EMİR", "2026-4", ...KARAR_METNI, "Vali"].map((p) => `<div class="p"><div>${p}</div></div>`).join("")}</div>\r\n    </div>\r\n</div>\r\n<script>var a = 1;</script></body></html>`,
    ),
  ab_baskanligi: () => satirliPdf("9/80 Sayılı Örnek Karar", ...KARAR_METNI),
};

describe("sağlam yanıt «iyi» sayılır", () => {
  test.each(Object.keys(SAGLAM))("%s", async (ad) => {
    expect((await tur([ad], () => SAGLAM[ad]!()))[ad]!.durum).toBe("iyi");
    expect(erisim).toEqual([]);
  });

  test("mevzuat_gov", async () => {
    const govde = Array.from({ length: 40 }, (_, i) => `<p>MADDE ${i + 1} – Bu sınama kanununun maddesi yeterince uzun bir cümleyle yazılmıştır.</p>`).join("");
    const kayit = await tur(["mevzuat_gov"], () => html(`<html><head><meta charset="utf-8"></head><body><div class="WordSection1"><p>SENTETİK KANUN</p>${govde}</div></body></html>`));
    expect(istekler.length).toBeGreaterThan(0);
    expect(kayit.mevzuat_gov!.durum).toBe("iyi");
  });

  test("büyük PDF de okunur", async () => {
    const pdf = pdfKur([{ metin: satirlar(40).map(([x, y]) => [x, y, "Bu sınama belgesinin gövde satırıdır, yeterince uzun bir metin."] as const) }]);
    expect((await tur(["kgk"], () => pdfYaniti(pdf))).kgk!.durum).toBe("iyi");
  });
});

describe("açık devre", () => {
  /** Aynı kova (`adalet_gm`): yalnız `adb` 403 verir. */
  const ADALET = ["arabuluculuk", "bilirkisilik", "cigm", "higm"];
  const ag = (adres: string): Response => (adres.includes("adb.adalet") ? html("yasak", 403) : pdfYaniti(taranmisPdf()));

  test("bir kaynağın 403'ü kovadakileri düşmüş göstermez; 403 veren düşmüş kalır", async () => {
    let kayit: MetinKaydi = {};
    for (let i = 0; i < 6; i++, ertesiGun()) {
      kayit = await tur(ADALET, ag);
      for (const ad of ADALET.slice(1)) expect(kayit[ad]?.durum, `gün ${i} ${ad}`).not.toBe("dustu");
    }
    expect(kayit.arabuluculuk!.durum).toBe("dustu");
    expect(ADALET.slice(1).map((ad) => kayit[ad]!.durum)).toEqual(["iyi", "iyi", "iyi"]);
  });

  test("devre açıkken geçen gün eski «düştü»yü tazelemez", async () => {
    // Bekçi iki kaynağı da tanımalı: yoksa ikinci tur devreye bakmadan `bilinmeyen_islem` alır.
    await tur(["arabuluculuk", "cigm"], ag);
    ertesiGun();
    depo.set(METIN_ANAHTARI, JSON.stringify({ cigm: { gun: "2027-01-01", durum: "dustu" } }));
    await runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName("adalet_gm")), async (b: KovaBekcisi) => void (await b.cagir({ kaynak: "arabuluculuk", islem: "getir", govde: { adres: ADRES.arabuluculuk! }, anahtar: "devreyi-ac" })));
    istekler = [];
    const kayit = await tur(["cigm"], ag);
    expect(istekler).toEqual([]);
    expect(kayit.cigm).toMatchObject({ gun: "2027-01-01", durum: "dustu" });
  });

  test("devre tur içinde açılırsa sıradaki kaynak «ölçülmedi»dir, «düştü» değil", async () => {
    await tur(["arabuluculuk", "cigm"], ag);
    ertesiGun();
    // İkisi de dün düşmüş: aynı turda, ad sırasıyla yeniden denenirler.
    const eski = { gun: "2027-01-01", durum: "dustu" };
    depo.set(METIN_ANAHTARI, JSON.stringify({ arabuluculuk: eski, cigm: eski }));
    istekler = [];
    const kayit = await tur(["arabuluculuk", "cigm"], ag);
    expect(istekler).toHaveLength(1);
    expect(kayit.arabuluculuk!.gun).not.toBe(eski.gun);
    expect(kayit.cigm).toMatchObject(eski);
  });
});
