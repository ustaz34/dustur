// Kurumların belgeleri uçtan uca (Tur 13 ve 17): araç → federasyon → GERÇEK uyarlayıcı → sahte `fetch`. Öbür dosyalar bekçinin yanıtını elle yazar; burada site sayfası verilir: liste kalıbı, kimlik ve toplu iş birlikte sınanır.
// Manifest gerçektir, yalnız `durum` ve `hiz` burada yazılır. Sayfalar sentetiktir, adlar uydurmadır; ağ yok.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../src/araclar/baglam";
import { kararGetirZarfi } from "../src/araclar/karar";
import { trKaynaginiOku } from "../src/araclar/kaynak";
import { kurumKarariAra, kurumKarariGetir } from "../src/araclar/kurum-karari";
import { eksikSatir, okunanAdres } from "../src/araclar/kurum-liste";
import { topluSorguZarfi } from "../src/araclar/toplu-sorgu";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { GOVDE_RESIM_NOTU } from "../src/govde-resim";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../src/kaynak/cagir";
import { saatKaynaginiAyarla } from "../src/kaynak/saat-tr";
import { dosyaKimligi, LISTE_KURUMLARI, listeAyari, type ListeKurumu } from "../src/kurumlar";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import type { CagriSonucu, TopluIs } from "../src/tipler";
import { Zarf } from "../src/zarf";
import { pdfKur, type Sayfa } from "./kaynak/pdf-kur";
import { bayt, html, sahteAg, type SahteIstek } from "./kaynak/yardimci";
import { belgeXml, cizim, docxXml, docxYap, eskiResim, p, paragraf } from "./yardimci/docx-yap";
import "./yardimci/reklam-metni";
import "./yardimci/spk-metni";

const sayfasi = (kurum: ListeKurumu): string => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "kurullar", `${kurum}-liste.html`), "utf8");

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 24, 6, 5, 9);
  simdi(): number {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true })));
  }
}

class SahteKV {
  depo = new Map<string, { deger: string; metadata: unknown }>();
  async get(anahtar: string): Promise<string | null> {
    return this.depo.get(anahtar)?.deger ?? null;
  }
  async getWithMetadata(anahtar: string): Promise<{ value: string | null; metadata: unknown }> {
    const k = this.depo.get(anahtar);
    return { value: k?.deger ?? null, metadata: k?.metadata ?? null };
  }
  async put(anahtar: string, deger: string, secenek?: { metadata?: unknown }): Promise<void> {
    this.depo.set(anahtar, { deger, metadata: secenek?.metadata ?? null });
  }
}

const ILK_DILIM = ["reklam", "rekabet", "spk"] as const satisfies readonly ListeKurumu[];
const acik = (kurumlar: readonly ListeKurumu[]): Manifestler => {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; hiz: object }> };
  for (const kurum of kurumlar) Object.assign(m.kaynaklar[kurum]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  return m as unknown as Manifestler;
};

function duzen(site: (url: URL, istek: SahteIstek) => Response, kurumlar: readonly ListeKurumu[] = ILK_DILIM) {
  const manifestler = acik(kurumlar);
  const saat = new SahteSaat();
  const kv = new SahteKV();
  const istekler: URL[] = [];
  const ag = sahteAg((istek) => {
    istekler.push(new URL(istek.url));
    return site(new URL(istek.url), istek);
  });
  let arkaPlan: Promise<unknown>[] = [];
  const baglam = {
    env: { KUNYE_KV: kv, HAM: { head: async () => null, put: async () => ({}) } },
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat,
    arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz),
    arsiv: null,
  } as unknown as AracBaglami;
  return {
    baglam,
    saat,
    kv,
    /** Arka plandaki yazmaları bekler; o ana kadar siteye giden istekleri verip sayacı sıfırlar. */
    async bitir(): Promise<URL[]> {
      await Promise.all(arkaPlan);
      arkaPlan = [];
      return istekler.splice(0);
    },
  };
}
type Duzen = ReturnType<typeof duzen>;

const zarfOku = (r: { isError?: boolean; structuredContent?: unknown }): Zarf => {
  expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
  return Zarf.parse(r.structuredContent);
};
const toplu = async (d: Duzen, g: Record<string, unknown>): Promise<Zarf> => Zarf.parse(await topluSorguZarfi(d.baglam, g));
const satiri = (z: Zarf, ad: string): TopluIs => z.sonuclar.find((s): s is TopluIs => s.tip === "toplu_is" && s.ad === ad)!;
const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

/** Eski Word belgesinin başı: kapı bu biçimi okumaz. */
const ESKI_WORD = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const REKABET_LISTESI = sayfasi("rekabet").replace("</body>", "<div>Toplam : 2</div></body>");

describe("metni verilmeyen belge toplu_sorgu'da", () => {
  const site = (url: URL): Response => {
    if (url.hostname === "ticaret.gov.tr") return html(sayfasi("reklam"));
    if (url.hostname === "spk.gov.tr") return html(sayfasi("spk"));
    return url.pathname === "/Karar" ? bayt(ESKI_WORD) : html(REKABET_LISTESI);
  };
  /** Kurum hiç vermiyor; dosyanın biçimi okunmuyor (.doc); bu dosya okunamadı. */
  const HALLER = [
    ["spk:2026-92", "verilmiyor", 1],
    ["reklam:226", "okunamadı", 1],
    ["rekabet:26-32-939-397", "okunamadı", 2],
  ] as const;

  test.each(HALLER)("%s: iş koşmuştur; künyesi ve resmî bağlantısı satırındadır, yeniden gönderilmez", async (kimlik, soz, istek) => {
    const d = duzen(site);
    const tekli = zarfOku(await kurumKarariGetir({ kurum: kimlik.split(":")[0], karar_id: kimlik }, d.baglam));
    expect(tekli).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik }] });

    const t = duzen(site);
    const z = await toplu(t, { belgeler: [{ ad: "b", kimlik }] });
    expect((await t.bitir()).length).toBe(istek);
    expect(z).toMatchObject({ durum: "sonuc_var", sebep: null, belgeler: [], kalanlar: null, agent_action_hint: "proceed_with_caveat", dokum: { istenen: 1, tam: 1, yarim: 0, yapilamayan: 0 } });
    expect(satiri(z, "b")).toMatchObject({ kosu: "tam", neden: null, durum: "sonuc_var", kayitlar: tekli.sonuclar, gosterilen: 1, toplam: 1, belge_sirasi: null });
    expect((satiri(z, "b").kayitlar[0] as { resmi_link: string }).resmi_link).toMatch(/^https:\/\/(?:ticaret|spk|www\.rekabet)\.gov\.tr\//);
    expect(satiri(z, "b").notlar.join("\n")).toContain(`metni ${soz}; resmî bağlantıdan açın`);
    expect(z.dokum!.satirlar.join("\n")).toContain(`b: metni ${soz}, resmî bağlantısı satırında.`);
    expect(z.dokum!.satirlar.join("\n")).not.toMatch(/YAPILAMADI|YARIM|yanıt vermiyor|sonucu boş|Sorunsuz|«yok»/);
  });

  test("aynı çağrıda erişilemeyen kaynağın belgesi kalanlarda kalır, öbürü kalmaz", async () => {
    const d = duzen((url) => (url.hostname === "ticaret.gov.tr" ? html("hata", 503) : site(url)));
    const g = { belgeler: [{ ad: "s", kimlik: "spk:2026-92" }, { ad: "r", kimlik: "reklam:226" }] };
    const z = await toplu(d, g);
    expect(z.kalanlar).toEqual({ belgeler: [g.belgeler[1]] });
    expect(z.dokum).toMatchObject({ tam: 1, yapilamayan: 1 });
    expect(z.dokum!.satirlar).toEqual(expect.arrayContaining(["r: YAPILAMADI (kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz). Bu belgelerde «yok» denemez.", "s: metni verilmiyor, resmî bağlantısı satırında."]));
    expect(satiri(z, "s").kayitlar).toMatchObject([{ kimlik: "spk:2026-92" }]);
  });
});

test("tr://kurul/ adresi bağlı kurumda okunur, bağlı olmayan kurumda istek gitmez", async () => {
  const d = duzen(() => html(sayfasi("spk")));
  expect(Zarf.parse(await trKaynaginiOku("tr://kurul/spk/2026-92", d.baglam))).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: "spk:2026-92" }] });
  expect(await d.bitir()).toHaveLength(1);
  expect(Zarf.parse(await trKaynaginiOku("tr://kurul/bagli-olmayan/2026-92", d.baglam))).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
  expect(await d.bitir()).toEqual([]);
});

test("spk: olmayan yılın bülteninde «o yılın listesi yok» denir, kaynak bozuk görünmez; geçmiş yılda yalnız sayfanın açılmadığı yazar", async () => {
  // Site olmayan yılın sayfasını 200 kodlu `/404.html`e yönlendirir. Eski bültenler sitede başka bir sayfadadır: geçmiş yıla «yok» denmez.
  const site = (url: URL): Response => (url.pathname === "/404.html" ? html("<title>404 İçerik Bulunamadı</title><h1>Sayfa Bulunamadı</h1>") : new Response(null, { status: 302, headers: { location: "/404.html" } }));
  for (const [no, soz] of [["2031/1", "2031 yılının listesi yok"], ["2019/5", "2019 yılının liste sayfası açılmadı"]] as const) {
    for (const z of [zarfOku(await kurumKarariGetir({ kurum: "spk", karar_id: no }, duzen(site).baglam)), zarfOku(await kurumKarariAra({ kurum: "spk", sorgu: no }, duzen(site).baglam))]) {
      expect(z, no).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", uyari: [], sonuclar: [], belgeler: [], agent_action_hint: "proceed_with_caveat" });
      expect(z.sorgu_yorumu.notlar.filter((n) => n !== "kaynaklar arası tekrar olabilir"), no).toEqual([soz]);
    }
  }
});

test("listede okunamayan satır varken çıkmayan bülten numarası: arama da getirme de «listede görülmedi» der; uyarı ikisinde de vardır", async () => {
  // SPK: numarası okunamayan bir satır. Reklam: numarasız bülten bağlantısı.
  const SAYFALAR = {
    spk: ["2025/64", '<p>Bülten No : 2025/65 Yayımlanma : 01.12.2025 <a href="/data/6b00000000000000000000b1/a.pdf">SPK Bülteni</a></p><p>Bülten No : 2025-6x <a href="/data/6b00000000000000000000b2/b.pdf">SPK Bülteni</a></p><p>Bülten No : 2025/63 Yayımlanma : 20.11.2025 <a href="/data/6b00000000000000000000b3/c.pdf">SPK Bülteni</a></p>'],
    reklam: ["374", sayfasi("reklam").replace("37<span>4</span>", "üç yüz yetmiş dört")],
  } as const;
  for (const [kurum, [no, sayfa]] of Object.entries(SAYFALAR)) {
    const site = (): Response => html(`<html><body>${sayfa}</body></html>`);
    for (const z of [zarfOku(await kurumKarariGetir({ kurum, karar_id: no }, duzen(site).baglam)), zarfOku(await kurumKarariAra({ kurum, sorgu: no }, duzen(site).baglam))]) {
      expect(z, kurum).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
      expect(z.uyari, kurum).toContain("ayristirma_kaymasi_olasi");
      expect(notlar(z)).toContain(`${kurum}:${no.replace("/", "-")}: listede görülmedi, ama listede okunamayan satır olabilir`);
      expect(notlar(z)).not.toContain("listede yok");
    }
  }
});

describe("eksik satır notu", () => {
  /** SPK sayfası: ikinci bültenin bağlantısı belge kalıbına uymaz. */
  const bozukSpk = (yil: number): string => sayfasi("spk").replaceAll("2026/9", `${yil}/9`).replace("2026-91.pdf", "2026-91.docx");

  test("spk: adres açılabilir; yılı dönen bültenindir, sayfası istenen sayfadır", async () => {
    // Yıl yazılmayan sorguda liste içinde bulunulan yılındır: saat sabit.
    const geri = saatKaynaginiAyarla(() => new Date("2026-12-25T09:00:00Z"));
    try {
      const KOK = (yil: number): string => `https://spk.gov.tr/spk-bultenleri/${yil}-yili-spk-bultenleri`;
      for (const [g, yil, adres] of [
        [{}, 2026, KOK(2026)],
        [{ sayfa: 2 }, 2026, `${KOK(2026)}?s=2`],
        [{ tarih_bitis: "2025-12-31" }, 2025, KOK(2025)],
        [{ sorgu: "2026/92" }, 2026, KOK(2026)],
        [{ sorgu: "2025/92" }, 2025, KOK(2025)],
        [{ sorgu: "örnek konu" }, 2026, KOK(2026)],
      ] as const) {
        const z = zarfOku(await kurumKarariAra({ kurum: "spk", ...g }, duzen(() => html(bozukSpk(yil))).baglam));
        expect(z.sorgu_yorumu.notlar, JSON.stringify(g)).toContain(`spk: bu sayfada 2 satır var, 1'i okunamadı; resmî sayfaya bakın: ${adres}`);
        expect(notlar(z), JSON.stringify(g)).not.toContain("{");
      }
    } finally {
      geri();
    }
  });

  test("spk: ocakta önceki yılın listesi geldiyse adres de o yılındır", async () => {
    const d = duzen((url) => (url.pathname.includes("2027") ? html("yok", 404) : html(bozukSpk(2026))));
    d.saat.now = Date.UTC(2027, 0, 4, 6);
    const geri = saatKaynaginiAyarla(() => new Date(d.saat.now));
    try {
      expect(notlar(zarfOku(await kurumKarariAra({ kurum: "spk" }, d.baglam)))).toContain("resmî sayfaya bakın: https://spk.gov.tr/spk-bultenleri/2026-yili-spk-bultenleri");
    } finally {
      geri();
    }
  });

  test("hiçbir kaynakta doldurulmamış şablon yazmaz; sayfalı listede sayının o sayfanın olduğu yazar", () => {
    const kaynaklar = Object.keys(gercekManifestler.kaynaklar).filter((k) => listeAyari(k, gercekManifestler) !== null);
    expect(kaynaklar.length).toBeGreaterThan(20);
    expect(kaynaklar.some((k) => listeAyari(k, gercekManifestler)!.adres.includes("{"))).toBe(true);
    for (const kurum of kaynaklar) {
      const ayar = listeAyari(kurum, gercekManifestler)!;
      for (const govde of [{}, { sayfa: 2 }, { yil: 2025 }, { yil: 2025, sayfa: 3 }, { metin: "örnek", sayfa: 2 }]) {
        const adres = okunanAdres(kurum, ayar, govde, [], Date.UTC(2026, 11, 27));
        const [sayi, sayac] = [{ okunamayan_satir: 1 }, { uyarilar: ["satir_sayaci_uyusmuyor"] }].map((ek) => eksikSatir({ kurum, ayar, adres }, { kaynak: kurum, tamam: true, ogeler: [], toplam: 0, uyarilar: [], ...ek })!.not);
        for (const not of [sayi!, sayac!]) {
          expect(not, kurum).not.toMatch(/[{}]|undefined|null/);
          expect(URL.canParse(/https:\/\/\S+$/.exec(not)![0]), not).toBe(true);
        }
        expect(sayi, kurum).toContain(ayar.sayfa_parametresi === null ? ": listede 1 satır var" : ": bu sayfada 1 satır var");
      }
    }
  });
});

describe("Rekabet kararı numarasıyla", () => {
  const UUID = (n: number): string => `11111111-2222-3333-4444-${String(n).padStart(12, "0")}`;
  const satir = (no: string, i: number, etiket = "Karar Sayısı"): string =>
    `<table><tbody><tr><th>Yayımlanma Tarihi :</th><td>5.12.2026</td><th>${etiket} :</th><td>${no}</td></tr><tr><th>Karar Tarihi :</th><td>3.10.2026</td><th>Karar Türü :</th><td>Muafiyet</td></tr>` +
    `<tr><td><a href="/Karar?kararId=${UUID(i)}">Örnek ${i} A.Ş. başvurusu</a></td></tr></tbody></table>`;
  const liste = (nolar: readonly string[], toplam: number, etiket?: string): string => `<html><body>${nolar.map((no, i) => satir(no, i, etiket)).join("")}<div>Toplam : ${toplam}</div></body></html>`;
  const onlu = (no: (i: number) => string): string[] => Array.from({ length: 10 }, (_, i) => no(i));
  /** `belgedeki`: açılan kararın kendi yazdığı numara. */
  const rekabetDuzeni = (sayfa: string, belgedeki = ""): Duzen =>
    duzen((url) => (url.pathname === "/Karar" ? bayt(docxYap(["REKABET KURULU KARARI", `Karar Sayısı : ${belgedeki}`, "Sentetik gövde metni."])) : html(sayfa)));
  const ara = async (d: Duzen, sorgu: string): Promise<Zarf> => zarfOku(await kurumKarariAra({ kurum: "rekabet", sorgu }, d.baglam));
  const getir = async (d: Duzen, karar_id: string): Promise<Zarf> => zarfOku(await kurumKarariGetir({ kurum: "rekabet", karar_id }, d.baglam));
  const isler = (no: string, kimlik: string) => ({ aramalar: [{ ad: "a", arac: "kurum_karari_ara", girdi: { kurum: "rekabet", sorgu: no } }], belgeler: [{ ad: "b", kimlik }] });

  test.each([
    ["kullanıcı 26-4 yazıyor, site 26-04", "26-4/70-31", "26-04/70-31"],
    ["kullanıcı 26-04 yazıyor, site 26-4", "26-04/70-31", "26-4/70-31"],
    ["ikisi de 26-4 yazıyor", "26-4/70-31", "26-4/70-31"],
  ])("%s: karar bulunur, künyede sitenin yazdığı durur", async (_ad, sorgu, sitede) => {
    const kimlik = `rekabet:${sitede.replace("/", "-")}`;
    const d = rekabetDuzeni(liste([sitede], 1), sitede);
    expect(await ara(d, sorgu)).toMatchObject({ durum: "sonuc_var", toplam: 1, sonuclar: [{ kimlik, karar_no: sitede, tr_uri: `tr://kurul/rekabet/${sitede.replace("/", "-")}` }] });
    const okunan = await getir(d, sorgu);
    expect(okunan).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik, karar_no: sitede } }] });
    const z = await toplu(rekabetDuzeni(liste([sitede], 1), sitede), isler(sorgu, `rekabet:${sorgu.replace("/", "-")}`));
    expect(z.dokum).toMatchObject({ istenen: 2, tam: 2 });
    expect(satiri(z, "a").kayitlar).toMatchObject([{ kimlik }]);
    expect(z.belgeler).toMatchObject([{ kunye: { kimlik } }]);
  });

  test("bir yazımla okunan karar öbür yazımla da siteye gitmeden açılır; depoda tek künyesi vardır", async () => {
    const d = rekabetDuzeni(liste(["26-04/70-31"], 1), "26-04/70-31");
    await getir(d, "26-04/70-31");
    expect(await d.bitir()).toHaveLength(2);
    d.saat.now += 60_000;
    expect(await getir(d, "26-4/70-31")).toMatchObject({ belgeler: [{ kunye: { kimlik: "rekabet:26-04-70-31" } }] });
    expect(await d.bitir()).toEqual([]);
    expect([...d.kv.depo.keys()].filter((k) => k.startsWith("k:"))).toEqual(["k:rekabet:26-04-70-31"]);
  });

  test.each([
    ["parça eşleşmesi 14 sonuç verdi, aranan ilk 10'da değil", "26-32/93-39", liste(onlu((i) => `26-32/93-39${i}`), 14), "10 karar döndürdü (toplam 14)"],
    ["site süzgeci yok saydı", "20-14/189-96", liste(onlu((i) => `26-4${i}/${900 + i}-${300 + i}`), 10_585), "10 karar döndürdü (toplam 10585)"],
    ["numaranın etiketi değişti", "26-32/939-397", liste(["26-32/939-397", "26-31/900-380"], 2, "Karar Numarası"), "2 karar döndürdü,"],
  ])("%s: «yok» denmez, kaç karar geldiği ve resmî arama yazar", async (_ad, no, sayfa, soz) => {
    const kimlik = `rekabet:${no.replace("/", "-")}`;
    for (const z of [await ara(rekabetDuzeni(sayfa), no), await getir(rekabetDuzeni(sayfa), no)]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
      expect(z.agent_action_hint).not.toBe("auto_proceed");
      expect(notlar(z)).toContain(`${kimlik}: site ${soz}`);
      expect(notlar(z)).toContain("aranan numara okunan satırlarda yok; bu, kararın olmadığını göstermez");
      expect(notlar(z)).toContain(`https://www.rekabet.gov.tr/tr/Kararlar?sayfaAdi=&YayinlanmaTarihi=&PdfText=&KararTuruID=&KararSayisi=${encodeURIComponent(no)}&KararTarihi=`);
      expect(notlar(z)).not.toContain("listede yok");
    }
    const z = await toplu(rekabetDuzeni(sayfa), isler(no, kimlik));
    expect(z.kalanlar).toBeNull(); // site yanıt verdi: aynı istek aynı yanıtı alır
    expect(z.dokum).toMatchObject({ tam: 0, yarim: 2 });
    expect(z.dokum!.satirlar.join("\n")).toContain("YARIM (canlı kaynaktan kayıt gelmedi; yokluk kanıtı değil)");
    expect(z.dokum!.satirlar.join("\n")).not.toContain("sonucu boş");
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([expect.stringContaining(`a, b: ${kimlik}: site ${soz}`)])); // içeriksiz yanıtta satırların notları buradadır
  });

  test("site sıfır karar döndürdüyse listede yoktur; tek haneli toplantıda öbür yazım da söylenir", async () => {
    for (const [no, not] of [
      ["20-14/189-96", "rekabet:20-14-189-96: listede yok"],
      ["26-4/70-31", "rekabet:26-4-70-31: listede yok; sitede 26-04/70-31 yazılmış olabilir, öyle de sorun"],
      ["26-04/70-31", "rekabet:26-04-70-31: listede yok; sitede 26-4/70-31 yazılmış olabilir, öyle de sorun"],
    ] as const) {
      const aranan = await ara(rekabetDuzeni(liste([], 0)), no);
      expect(aranan).toMatchObject({ durum: "sonuc_yok", toplam: 0, agent_action_hint: "proceed_with_caveat" });
      expect(aranan.sorgu_yorumu.notlar).toContain(not);
      const okunan = await getir(rekabetDuzeni(liste([], 0)), no);
      expect(okunan).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
      expect(okunan.sorgu_yorumu.notlar).toEqual([not]);
    }
  });

  test("site aramayı düşürüp bütün listeye yönlendirirse kararlar aranmış gibi dönmez", async () => {
    const site = (url: URL): Response => (url.search === "" ? html(REKABET_LISTESI) : new Response(null, { status: 302, headers: { location: "/tr/Kararlar" } }));
    for (const g of [{ sorgu: "zzz" }, { sorgu: "26-99/999-999" }]) {
      const z = zarfOku(await kurumKarariAra({ kurum: "rekabet", ...g }, duzen(site).baglam));
      expect(z, JSON.stringify(g)).toMatchObject({ durum: "kaynak_erisilemedi", sonuclar: [] });
      expect(notlar(z)).toContain("arama_yonlendirildi");
      expect(notlar(z)).not.toMatch(/listede yok|bulunmadı/);
    }
    const g = zarfOku(await kurumKarariGetir({ kurum: "rekabet", karar_id: "rekabet:26-99-999-999" }, duzen(site).baglam));
    expect(g).toMatchObject({ durum: "kaynak_erisilemedi", belgeler: [], sonuclar: [] });
  });

  test("bakım sayfasında (200) not, sayfanın okunamamış olabileceğini söyler", async () => {
    const bakim = "<html><body><h1>Sitemiz bakımdadır</h1></body></html>";
    for (const z of [await ara(rekabetDuzeni(bakim), "26-32/939-397"), await getir(rekabetDuzeni(bakim), "26-32/939-397")]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
      expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
      expect(notlar(z)).toContain("rekabet:26-32-939-397: sitenin araması sonuç vermedi, sayfa okunamamış da olabilir; bu, kararın olmadığını göstermez. Resmî arama: https://www.rekabet.gov.tr/tr/Kararlar?");
      expect(notlar(z)).not.toContain("listede yok");
    }
  });
});

describe("resimli belge", () => {
  const RESIM = { Govde: { en: 1937, boy: 2600 } };
  const RESIM_SAYFA: Sayfa = { resimler: [["Govde", 40, 60, 515, 700]] };
  const yazi = (...satirlar: string[]): Sayfa => ({ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) });
  const pdf = (...sayfalar: Sayfa[]): Response => bayt(pdfKur(sayfalar, RESIM), 200, { "content-type": "application/pdf" });

  const BASLIK = (no: number): string[] => ["BASIN BÜLTENİ", "Toplantı Tarihi : 8 Ekim 2026", `Toplantı Sayısı : ${no}`];
  const karar = (sira: number, konu: string, taraf = "Örnek Ticaret A.Ş."): string[] => [
    `${sira})`,
    `Dosya No: 2026/${1000 + sira}`,
    `Şikayet Edilen: ${taraf}`,
    `Şikayet Edilen Reklam: ${konu}`,
    `Değerlendirme/Karar: ${konu} hakkında idari para cezası verilmesine karar verilmiştir.`,
  ];
  const tamBulten = (no: number): Response => pdf(yazi(...BASLIK(no), ...karar(1, "kozmetik ürün tanıtımı")), yazi(...karar(2, "gıda takviyesi")));
  /** 2. sayfası resim: 2. kararın bulunduğu sayfa okunmaz. */
  const eksikBulten = (no: number): Response => pdf(yazi(...BASLIK(no), ...karar(1, "kozmetik ürün tanıtımı")), RESIM_SAYFA, yazi(...karar(3, "gıda takviyesi"), ...karar(4, "mobilya satışı")));
  const adres = (no: number): string => `/data/6a00000000000000000000b1/${no}.pdf`;
  const liste = (nolar: readonly number[]): string =>
    `<html><body><h1>Reklam Kurulu Kararları</h1>${nolar.map((no) => `<p>08 Ekim 2026 tarihli ${no} Sayılı Reklam Kurulu Toplantısı Basın Bülteni için <a href="${adres(no)}">tıklayınız.</a></p>`).join("")}</body></html>`;
  /** Verilen bültenlerin sitesi; listesi verilen sırayladır. */
  const reklamDuzeni = (bultenler: Record<number, () => Response>): Duzen =>
    duzen((url) => (url.pathname.startsWith("/data/") ? bultenler[Number(/([0-9]+)\.pdf$/.exec(url.pathname)![1])]!() : html(liste(Object.keys(bultenler).map(Number).sort((a, b) => b - a)))));

  const KARAR_NO = "26-32/939-397";
  const rekabetDuzeni = (...sonSayfa: Sayfa[]): Duzen =>
    duzen((url) => (url.pathname === "/Karar" ? pdf(yazi("REKABET KURULU KARARI", `Karar Sayısı : ${KARAR_NO}`, "Karar Tarihi : 03.10.2026", "Başvuru hakkında sentetik gövde metni."), ...sonSayfa) : html(REKABET_LISTESI)));

  const eksikMi = (z: Zarf): boolean[] => [z.uyari.includes("govde_resim_olabilir"), z.sorgu_yorumu.notlar.includes(GOVDE_RESIM_NOTU)];
  const eksik = (z: Zarf): void => {
    expect(eksikMi(z)).toEqual([true, true]);
    expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
  };

  /** Aynı belgenin açıldığı dört yer. */
  const YOLLAR = [
    ["kurum_karari_getir", async (d: Duzen, kurum: string, no: string) => zarfOku(await kurumKarariGetir({ kurum, karar_id: no, depth: "full" }, d.baglam))],
    ["karar_getir (kimlik)", (d: Duzen, kurum: string, no: string) => kararGetirZarfi(d.baglam, { kimlik: `${kurum}:${no.replace("/", "-")}`, depth: "full" })],
    ["karar_getir (tr_uri)", (d: Duzen, kurum: string, no: string) => kararGetirZarfi(d.baglam, { tr_uri: `tr://kurul/${kurum}/${no.replace("/", "-")}`, depth: "full" })],
    ["resources/read", (d: Duzen, kurum: string, no: string) => trKaynaginiOku(`tr://kurul/${kurum}/${no.replace("/", "-")}`, d.baglam)],
  ] as const;

  test.each(YOLLAR)("%s: uyarı, not ve ihtiyat yanıttadır; Rekabet kararının künyesi tamlik: kismi taşır", async (_ad, ac) => {
    const bulten = await ac(reklamDuzeni({ 374: () => eksikBulten(374) }), "reklam", "374");
    eksik(bulten);
    expect(bulten.belgeler[0]!.metin).toBe(["2026/1001", "2026/1003", "2026/1004"].map((no) => `## ${no}\nmetni verilmedi, bültene bakın`).join("\n\n"));
    const kararli = await ac(rekabetDuzeni(RESIM_SAYFA), "rekabet", KARAR_NO);
    eksik(kararli);
    expect(kararli.belgeler[0]!.kunye).toMatchObject({ kimlik: "rekabet:26-32-939-397", tamlik: "kismi" });
  });

  test.each(YOLLAR)("%s: resimsiz belgede uyarı da not da yoktur", async (_ad, ac) => {
    const bulten = await ac(reklamDuzeni({ 374: () => tamBulten(374) }), "reklam", "374");
    expect(eksikMi(bulten)).toEqual([false, false]);
    expect(bulten).toMatchObject({ durum: "sonuc_var", agent_action_hint: "auto_proceed" });
    const kararli = await ac(rekabetDuzeni(yazi("Sonuç bölümü.")), "rekabet", KARAR_NO);
    expect(eksikMi(kararli)).toEqual([false, false]);
    expect(kararli.belgeler[0]!.kunye).not.toHaveProperty("tamlik", "kismi");
  });

  test("ikinci sorgu ve devam sayfası belgeyi yeniden indirmez; uyarı ve not önbellekten gelen metinle birlikte durur", async () => {
    const onar = (bas: number): Sayfa => yazi(...Array.from({ length: 10 }, (_, i) => karar(bas + i, "mobilya satışı")).flat());
    const d = reklamDuzeni({ 374: () => pdf(yazi(...BASLIK(374), ...karar(1, "kozmetik ürün tanıtımı")), RESIM_SAYFA, onar(3), onar(13), onar(23)) });
    const g = { kurum: "reklam", karar_id: "374", depth: "full", max_tokens: 200 };
    const ilk = zarfOku(await kurumKarariGetir(g, d.baglam));
    eksik(ilk);
    expect(await d.bitir()).toHaveLength(2);
    d.saat.now += 60_000;
    const devam = zarfOku(await kurumKarariGetir({ ...g, devam_imleci: ilk.belgeler[0]!.devam_imleci }, d.baglam));
    eksik(devam);
    expect(devam.belgeler[0]!.metin).not.toBe(ilk.belgeler[0]!.metin);
    expect(notlar(devam)).toContain("reklam:374: metin önbellekten");
    expect(await d.bitir()).toEqual([]);

    const r = rekabetDuzeni(RESIM_SAYFA);
    await kurumKarariGetir({ kurum: "rekabet", karar_id: KARAR_NO }, r.baglam);
    await r.bitir();
    r.saat.now += 60_000;
    const ikinci = zarfOku(await kurumKarariGetir({ kurum: "rekabet", karar_id: KARAR_NO }, r.baglam));
    eksik(ikinci);
    expect(ikinci.belgeler[0]!.kunye).toMatchObject({ tamlik: "kismi" });
    expect(await r.bitir()).toEqual([]);
  });

  describe("konu araması", () => {
    const uc = (eksikler: readonly number[]): Duzen => reklamDuzeni(Object.fromEntries([374, 373, 372].map((no) => [no, () => (eksikler.includes(no) ? eksikBulten(no) : tamBulten(no))])));
    const EKSIK_SOZ = "en az bir sayfasında yazının yerinde resim olabilir, kararlarının metni verilmedi; konu orada aranamadı, «yok» denemez.";

    test("metni verilmeyen bülten arananlar arasında sayılmaz, numarasıyla ayrıca yazar", async () => {
      const z = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu: "alkollü içki" }, uc([373]).baglam));
      expect(z).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
      expect(z.uyari).toContain("govde_resim_olabilir");
      expect(z.sorgu_yorumu.notlar).toContain(`reklam: konu yalnız şu bültenlerin metninde arandı: 374, 372. 373: ${EKSIK_SOZ}`);
    });

    test("hiçbirinin metni verilmediyse sonuç «yok» değil «okunamadı»dır", async () => {
      for (const sorgu of ["alkollü içki", "gıda takviyesi", "bültene"]) {
        const z = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu }, uc([374, 373, 372]).baglam));
        expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
        expect(z.uyari).toContain("govde_resim_olabilir");
        expect(z.sorgu_yorumu.notlar).toContain(`reklam: hiçbir bültenin metni okunamadı, konu aranmadı. 374, 373, 372: ${EKSIK_SOZ}`);
      }
    });

    test("eşleşme çıksa da yazar; resimsiz bültenlerde yazmaz", async () => {
      const z = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu: "gıda takviyesi" }, uc([374, 372]).baglam));
      expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, sonuclar: [{ kimlik: "reklam:373" }] });
      expect(z.uyari).toContain("govde_resim_olabilir");
      expect(notlar(z)).toContain(`374, 372: ${EKSIK_SOZ}`);
      const tam = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu: "gıda takviyesi" }, uc([]).baglam));
      expect(tam.uyari).not.toContain("govde_resim_olabilir");
      expect(notlar(tam)).not.toContain("resim olabilir");
    });

    test("yinelenen arama önbellekten okur, uyarı düşmez", async () => {
      const d = uc([373]);
      await kurumKarariAra({ kurum: "reklam", sorgu: "alkollü içki" }, d.baglam);
      expect(await d.bitir()).toHaveLength(4);
      d.saat.now += 60_000;
      const z = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu: "alkollü içki" }, d.baglam));
      expect(await d.bitir()).toEqual([]);
      expect(z.uyari).toContain("govde_resim_olabilir");
      expect(notlar(z)).toContain(`373: ${EKSIK_SOZ}`);
    });

    test("süresi yetmeyen tarama yinelenince kaldığı bültenden sürer", async () => {
      const yavas = (no: number) => [no, (): Response => ((d.saat.now += 30_000), eksikBulten(no))] as const; // bir çağrıya bir bülten sığar
      const d: Duzen = reklamDuzeni(Object.fromEntries([374, 373, 372].map(yavas)));
      const okunanlar: string[][] = [];
      for (let i = 0; i < 3; i++) {
        await kurumKarariAra({ kurum: "reklam", sorgu: "alkollü içki" }, d.baglam);
        okunanlar.push((await d.bitir()).flatMap((url) => /([0-9]+)\.pdf$/.exec(url.pathname)?.[1] ?? []));
      }
      expect(okunanlar).toEqual([["374"], ["373"], ["372"]]);
    });

    test("toplu_sorgu: konu işinin satırı da söyler", async () => {
      const z = await toplu(uc([373]), {
        aramalar: [
          { ad: "yok", arac: "kurum_karari_ara", girdi: { kurum: "reklam", sorgu: "alkollü içki" } },
          { ad: "var", arac: "kurum_karari_ara", girdi: { kurum: "reklam", sorgu: "gıda takviyesi" } },
        ],
      });
      for (const ad of ["yok", "var"]) {
        expect(satiri(z, ad).uyari).toContain("govde_resim_olabilir");
        expect(satiri(z, ad).notlar[0]).toContain(`373: ${EKSIK_SOZ}`);
      }
      expect(z.dokum!.satirlar.join("\n")).toContain("yok: yalnız 374, 372 sayılı bültenlerde arandı, eşleşme çıkmadı.");
      expect(z.dokum!.satirlar.join("\n")).toContain("govde_resim_olabilir");
      expect(z.agent_action_hint).toBe("proceed_with_caveat");

      // Hiçbir iş kayıt vermediyse satır yazılmaz: not çağrının notlarındadır.
      const bos = await toplu(uc([373]), { aramalar: [{ ad: "yok", arac: "kurum_karari_ara", girdi: { kurum: "reklam", sorgu: "alkollü içki" } }] });
      expect(bos).toMatchObject({ durum: "sonuc_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
      expect(bos.uyari).toContain("govde_resim_olabilir");
      expect(bos.sorgu_yorumu.notlar).toContain(`yok: reklam: konu yalnız şu bültenlerin metninde arandı: 374, 372. 373: ${EKSIK_SOZ}`);
    });
  });

  test("toplu_sorgu: belge işi uyarıyı, notu ve Rekabet künyesini taşır; ikinci çağrıda da", async () => {
    for (const [d, kimlik] of [[reklamDuzeni({ 374: () => eksikBulten(374) }), "reklam:374"], [rekabetDuzeni(RESIM_SAYFA), "rekabet:26-32-939-397"]] as const) {
      for (let i = 0; i < 2; i++) {
        const z = await toplu(d, { belgeler: [{ ad: "b", kimlik }] });
        expect(satiri(z, "b")).toMatchObject({ kosu: "tam", belge_sirasi: 0 });
        expect(satiri(z, "b").uyari).toContain("govde_resim_olabilir");
        expect(satiri(z, "b").notlar).toContain(GOVDE_RESIM_NOTU);
        expect(z.dokum!.satirlar.join("\n")).toContain("govde_resim_olabilir");
        expect(z.agent_action_hint).toBe("proceed_with_caveat");
        if (kimlik.startsWith("rekabet")) expect(z.belgeler[0]!.kunye).toMatchObject({ tamlik: "kismi" });
        await d.bitir();
        d.saat.now += 60_000;
      }
    }
  });

  const KISI = "Uydurmaad DENEMESOY";
  test.each([
    ["taraf listesi resimle bölünüyor, ikinci taraf sonraki sayfada anılıyor", [yazi(...BASLIK(374), ...karar(1, "").slice(0, 3)), RESIM_SAYFA, yazi("Şikayet Edilen Reklam: bir gönderi", `Tespitler: Gönderi ${KISI} tarafından paylaşılmıştır.`, ...karar(2, "mobilya satışı"))]],
    ["taraf listesi resimle bölünüyor, ikinci taraf konuda anılıyor", [yazi(...BASLIK(374), ...karar(1, "").slice(0, 3)), RESIM_SAYFA, yazi(`Şikayet Edilen Reklam: ${KISI} hesabındaki gönderi`, "Tespitler: İnceleme yapılmıştır.", ...karar(2, "mobilya satışı"))]],
    ["resimde kalan kararın tarafı sonraki kararda anılıyor", [yazi(...BASLIK(374), ...karar(1, "kozmetik ürün tanıtımı")), RESIM_SAYFA, yazi(...karar(3, "gıda takviyesi"), `Aynı ürünü ${KISI} da tanıtmıştır.`, ...karar(4, "mobilya satışı"))]],
    ["başı resimde kalan karar öncekine ekleniyor", [yazi(...BASLIK(374), ...karar(1, "kozmetik ürün tanıtımı")), RESIM_SAYFA, yazi(`Buna göre, reklam veren ${KISI} hakkında idari para cezası verilmiştir.`, ...karar(3, "gıda takviyesi"))]],
  ])("Reklam, %s: ad hiçbir görünümde yoktur, kararların yalnız dosya numarası verilir", async (_ad, sayfalar) => {
    for (const girdi of [{}, { depth: "full" }, { sorgu: "gönderi" }, { sorgu: "2026/1001" }, { sorgu: "metni" }]) {
      const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", ...girdi }, reklamDuzeni({ 374: () => pdf(...sayfalar) }).baglam));
      eksik(z);
      expect(JSON.stringify(z)).not.toMatch(/Uydurmaad|DENEMESOY/iu);
      expect(z.belgeler[0]!.metin).toMatch("depth" in girdi ? /^## 2026\/1001\nmetni verilmedi, bültene bakın/ : /^1\. 2026\/1001(?:\n\n2\. |$)/);
      expect(z.belgeler[0]!.metin).not.toMatch(/Örnek Ticaret|gönderi|mobilya|gıda|kozmetik/u);
      expect(notlar(z)).toContain("kararların yalnız dosya numarası verildi, metinlerinde arama yapılmadı");
      // Metin verilmediği için ne «sorgu yazın» önerilir ne de «eşleşme yok» denir.
      expect(notlar(z)).not.toMatch(/ipucu:|eşleşen:/u);
      expect(z.uyari).not.toContain("extract_eslesme_yok");
    }
  });

  describe("karma sayfa: yazısı bol, altında büyük resim", () => {
    const DOLGU = Array.from({ length: 14 }, (_, i) => `${i + 10}. satırda tanıtımların incelendiği ve ilgili belgelerin istendiği sentetik biçimde yazmaktadır.`);
    const KARMA_ALTI: Sayfa["resimler"] = [["Govde", 40, 60, 515, 300]];

    test("Reklam: taraf listesinin resimde kalan adı hiçbir yerde görünmez", async () => {
      // 2. kararın ikinci tarafı resimdedir, adı sonraki sayfada geçer.
      const site = (): Duzen =>
        reklamDuzeni({
          374: () =>
            pdf(
              { ...yazi(...BASLIK(374), ...karar(1, "kozmetik ürün tanıtımı"), ...DOLGU, ...karar(2, "").slice(0, 3)), resimler: KARMA_ALTI },
              yazi("Şikayet Edilen Reklam: bir gönderi", `Tespitler: Gönderi ${KISI} tarafından paylaşılmıştır.`, ...karar(3, "gıda takviyesi")),
            ),
        });
      for (const girdi of [{}, { depth: "full" }, { sorgu: "gönderi" }]) {
        const d = site();
        const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", ...girdi }, d.baglam));
        eksik(z);
        await d.bitir();
        expect(JSON.stringify([z, [...d.kv.depo]])).not.toMatch(/Uydurmaad|DENEMESOY/iu);
        expect(z.belgeler[0]!.metin.match(/2026\/[0-9]+/g)).toEqual(["2026/1001", "2026/1002", "2026/1003"]);
      }
      const arama = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu: "gönderi" }, site().baglam));
      expect(arama).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi" });
      expect(JSON.stringify(arama)).not.toMatch(/Uydurmaad|DENEMESOY/iu);
    });

    test("Rekabet: ölçüt değişmez, metin uyarısız ve bütün döner", async () => {
      const bas = ["REKABET KURULU KARARI", `Karar Sayısı : ${KARAR_NO}`, ...DOLGU];
      const d = duzen((url) => (url.pathname === "/Karar" ? pdf({ ...yazi(...bas), resimler: KARMA_ALTI }, yazi("SONUÇ", "Sentetik sonuç yazısı.")) : html(REKABET_LISTESI)));
      const z = zarfOku(await kurumKarariGetir({ kurum: "rekabet", karar_id: KARAR_NO, depth: "full" }, d.baglam));
      expect(z).toMatchObject({ durum: "sonuc_var", uyari: [], agent_action_hint: "auto_proceed" });
      expect(z.belgeler[0]!.metin).toBe([...bas, "SONUÇ", "Sentetik sonuç yazısı."].join("\n"));
      expect(z.belgeler[0]!.kunye).not.toHaveProperty("tamlik", "kismi");
    });
  });

  describe("Word belgesi (DOCX)", () => {
    const GENIS = p(cizim(16, 9));
    const LOGO = p(cizim(3, 3)) + p(eskiResim('style="width:85pt;height:85pt"'));
    const yaz = (...satirlar: string[]): string => satirlar.map(paragraf).join("");
    /** İçerik türü yazmaz: belge ilk baytlarından tanınır. */
    const word = (...govde: string[]): Response => bayt(docxXml(belgeXml(govde.join(""))), 200, { "content-type": "application/octet-stream" });
    const bulten = (no: number, resim: string) => (): Response => word(yaz(...BASLIK(no), ...karar(1, "kozmetik ürün tanıtımı").slice(1)), resim, yaz(...karar(2, "gıda takviyesi").slice(1)));
    const kararli = (...govde: string[]): Duzen => duzen((url) => (url.pathname === "/Karar" ? word(...govde) : html(REKABET_LISTESI)));
    const KARAR = yaz("REKABET KURULU KARARI", `Karar Sayısı : ${KARAR_NO}`, "Başvuru hakkında sentetik gövde metni.");

    test.each(YOLLAR)("%s: büyük resimde uyarı, not ve ihtiyat; bültenin yalnız dosya numaraları", async (_ad, ac) => {
      const z = await ac(reklamDuzeni({ 374: bulten(374, GENIS) }), "reklam", "374");
      eksik(z);
      expect(z.belgeler[0]!.metin).toBe(["2026/1001", "2026/1002"].map((no) => `## ${no}\nmetni verilmedi, bültene bakın`).join("\n\n"));
      const r = await ac(kararli(KARAR, GENIS), "rekabet", KARAR_NO);
      eksik(r);
      expect(r.belgeler[0]!.kunye).toMatchObject({ tamlik: "kismi" });
      expect(r.belgeler[0]!.metin).toContain("Başvuru hakkında sentetik gövde metni.");
    });

    // PDF'in uyardığı parçalı ve yan yana resim burada da uyarı verir; konu «yok» denmez.
    describe.each([
      ["2×2 parça taranmış sayfa", [p(cizim(10, 14), cizim(10, 14)), p(cizim(10, 14), cizim(10, 14))].join("")],
      ["yan yana iki görsel", p(cizim(8, 14), cizim(8, 14))],
      ["alt yazılı görseller", p(cizim(8, 14)) + paragraf("Görsel 1") + p(cizim(8, 14)) + paragraf("Görsel 2")],
      ["tablo hücrelerindeki parçalar", `<w:tbl><w:tr>${`<w:tc>${p(cizim(8, 14))}</w:tc>`.repeat(2)}</w:tr></w:tbl>`],
      ["gömülü belge", '<w:altChunk r:id="rId9"/>'],
    ])("%s", (_resim, resim) => {
      test.each(YOLLAR)("%s: uyarı, not ve ihtiyat; bültenin yalnız dosya numaraları", async (_ad, ac) => {
        const z = await ac(reklamDuzeni({ 374: bulten(374, resim) }), "reklam", "374");
        eksik(z);
        expect(z.belgeler[0]!.metin).toBe(["2026/1001", "2026/1002"].map((no) => `## ${no}\nmetni verilmedi, bültene bakın`).join("\n\n"));
      });
      test("konu araması «yok» demez", async () => {
        const z = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu: "alkollü içki" }, reklamDuzeni({ 374: bulten(374, resim) }).baglam));
        expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi" });
        expect(z.uyari).toContain("govde_resim_olabilir");
      });
    });

    test("yan yana kurum amblemleri bülteni kapatmaz", async () => {
      const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", depth: "full" }, reklamDuzeni({ 374: bulten(374, p(cizim(3, 3).repeat(5))) }).baglam));
      expect(eksikMi(z)).toEqual([false, false]);
      expect(z.belgeler[0]!.metin).toContain("## 2026/1002\ngıda takviyesi hakkında idari para cezası");
    });

    test.each(YOLLAR)("%s: dar logo uyarı vermez, metin bütündür", async (_ad, ac) => {
      const z = await ac(reklamDuzeni({ 374: bulten(374, LOGO) }), "reklam", "374");
      expect(eksikMi(z)).toEqual([false, false]);
      expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "auto_proceed" });
      expect(z.belgeler[0]!.metin).toContain("## 2026/1002\ngıda takviyesi hakkında idari para cezası");
      const r = await ac(kararli(LOGO, KARAR), "rekabet", KARAR_NO);
      expect(eksikMi(r)).toEqual([false, false]);
      expect(r.belgeler[0]!.kunye).not.toHaveProperty("tamlik", "kismi");
    });

    test("taraf listesinin resimde kalan adı hiçbir görünümde, aramada ve önbellekte yoktur", async () => {
      const site = (resim: string): Duzen =>
        reklamDuzeni({
          374: () => word(yaz(...BASLIK(374), ...karar(1, "").slice(1, 3)), resim, yaz("Şikayet Edilen Reklam: bir gönderi", `Tespitler: Gönderi ${KISI} tarafından paylaşılmıştır.`, ...karar(2, "mobilya satışı").slice(1))),
        });
      const acik = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", depth: "full" }, site(LOGO).baglam));
      expect(JSON.stringify(acik)).toContain("satışı hakkında idari para cezası"); // resim sayılmasa gerekçe çıkardı
      for (const girdi of [{}, { depth: "full" }, { sorgu: "gönderi" }, { sorgu: "2026/1001" }]) {
        const d = site(GENIS);
        for (let i = 0; i < 2; i++) {
          const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", ...girdi }, d.baglam));
          eksik(z);
          await d.bitir();
          d.saat.now += 60_000;
          expect(JSON.stringify([z, [...d.kv.depo]])).not.toMatch(/Uydurmaad|DENEMESOY|para cezası/iu);
          expect(notlar(z)).toContain("kararların yalnız dosya numarası verildi, metinlerinde arama yapılmadı");
        }
      }
      const arama = zarfOku(await kurumKarariAra({ kurum: "reklam", sorgu: "gönderi" }, site(GENIS).baglam));
      expect(arama).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi" });
      expect(JSON.stringify(arama)).not.toMatch(/Uydurmaad|DENEMESOY/iu);
    });

    test("konu taraması ve toplu_sorgu resimli, taranmış ve bozuk bülteni ayırır", async () => {
      const dortlu = (): Duzen => reklamDuzeni({ 374: bulten(374, LOGO), 373: bulten(373, GENIS), 372: () => word(p(cizim(17, 24))) });
      const girdi = { kurum: "reklam", sorgu: "gıda takviyesi" };
      const SOZ = "arandı: 374. 373, 372: en az bir sayfasında yazının yerinde resim olabilir, kararlarının metni verilmedi; konu orada aranamadı, «yok» denemez.";
      const z = zarfOku(await kurumKarariAra(girdi, dortlu().baglam));
      expect(z).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: "reklam:374" }] });
      const t = await toplu(dortlu(), { aramalar: [{ ad: "k", arac: "kurum_karari_ara", girdi }], belgeler: [{ ad: "b", kimlik: "reklam:373" }] });
      for (const [uyari, metin] of [[z.uyari, notlar(z)], [satiri(t, "k").uyari, satiri(t, "k").notlar.join("\n")]] as const) {
        expect(uyari).toContain("govde_resim_olabilir");
        expect(metin).toContain(SOZ);
      }
      expect(satiri(t, "b").uyari).toContain("govde_resim_olabilir");
      expect(satiri(t, "b").notlar).toContain(GOVDE_RESIM_NOTU);
      expect(t.agent_action_hint).toBe("proceed_with_caveat");

      const bozuk = zarfOku(await kurumKarariAra(girdi, reklamDuzeni({ 374: bulten(374, LOGO), 373: () => bayt(docxYap(["metin"]).slice(0, 200)) }).baglam));
      expect(bozuk.uyari).not.toContain("govde_resim_olabilir");
      expect(notlar(bozuk)).toContain("373 okunamadı (pdf_donusturulemedi)");
    });

    test("yalnız resim taşıyan belge: künye, bağlantı ve resim uyarısı döner; yalnız logo taşıyan boş belgede uyarı yoktur", async () => {
      const RESIMDE = "metni okunamadı: yazısı resimde kalmış olabilir; resmî bağlantıdan açın";
      const HALLER = [["reklam", "374", (g: string) => reklamDuzeni({ 374: () => word(g) })], ["rekabet", KARAR_NO, (g: string) => kararli(g)]] as const;
      for (const [kurum, no, d] of HALLER) {
        const kimlik = `${kurum}:${no.replace("/", "-")}`;
        for (const [yol, ac] of YOLLAR) {
          const z = await ac(d(p(cizim(17, 24))), kurum, no);
          expect(z, yol).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik }], agent_action_hint: "proceed_with_caveat" });
          expect(z.uyari, yol).toContain("govde_resim_olabilir");
          expect(z.sorgu_yorumu.notlar, yol).toContain(RESIMDE);
        }
        const t = await toplu(d(p(cizim(17, 24))), { belgeler: [{ ad: "b", kimlik }] });
        expect(satiri(t, "b")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik }] });
        for (const uyari of [t.uyari, satiri(t, "b").uyari]) expect(uyari).toContain("govde_resim_olabilir");
        const logolu = zarfOku(await kurumKarariGetir({ kurum, karar_id: no }, d(LOGO).baglam));
        expect(logolu.uyari).not.toContain("govde_resim_olabilir");
        expect(logolu.sorgu_yorumu.notlar).toContain("metni okunamadı; resmî bağlantıdan açın");
      }
    });
  });

  test("resimsiz bültenden kararların gerekçesi gelir", async () => {
    const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", depth: "full" }, reklamDuzeni({ 374: () => tamBulten(374) }).baglam));
    expect(z.belgeler[0]!.metin).toBe(
      ["kozmetik ürün tanıtımı", "gıda takviyesi"]
        .map((konu, i) => `## 2026/${1001 + i}\n${konu} hakkında idari para cezası verilmesine karar verilmiştir.`)
        .join("\n\n"),
    );
    expect(notlar(z)).not.toContain("yalnız dosya numarası verildi");
  });

  test("kapağı resim olan bültende numaranın doğrulanmadığı da yazar", async () => {
    const kapaksiz = (): Duzen => reklamDuzeni({ 374: () => pdf(RESIM_SAYFA, yazi(...karar(1, "kozmetik ürün tanıtımı"))) });
    for (const girdi of [{}, { depth: "full" }, { sorgu: "kozmetik" }]) {
      const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", ...girdi }, kapaksiz().baglam));
      eksik(z);
      expect(notlar(z)).toContain("Bülten numarası doğrulanmadı: Bu bültenin toplantı numarası metinde okunamadı");
      expect(notlar(z)).toContain("kararların yalnız dosya numarası verildi");
    }
  });

  // Belge başka bülten olabilir ama bu kesin değildir: reddedilmez, okunan numara her yolda aynı sözle yazılır.
  describe.each([
    ["yalın Sayı uyuşmuyor", ["REKLAM KURULU BASIN BÜLTENİ", "Sayı : 373"]],
    ["yalın Sayı uyuşuyor, 373 sayılı toplantı yazıyor", ["REKLAM KURULU BASIN BÜLTENİ", "Sayı : 374", "373 sayılı Reklam Kurulu toplantısı"]],
  ])("numara doğrulanmadı: %s", (_hal, ust) => {
    const SOZ = "Bülten numarası doğrulanmadı: Belgede okunan numara: 373, istenen: 374. Belge başka bir bülten olabilir (okunan, evrak sayısı ya da anılan başka bir toplantı da olabilir); resmî belgeden denetleyin.";
    const site = (): Duzen => reklamDuzeni({ 374: () => pdf(yazi(...ust, ...karar(1, "kozmetik ürün tanıtımı"), ...karar(2, "gıda takviyesi"))) });
    const tek = (gelen: readonly string[], soz = SOZ): void => {
      expect(gelen.filter((n) => n.includes("doğrulanmadı"))).toEqual([soz]);
      expect(gelen.join("\n")).not.toContain("numarası metinde okunamadı");
    };

    test.each([{}, { depth: "full" }, { depth: "skeleton" }, { sorgu: "gıda" }, { sorgu: "alkollü içki" }, { depth: "full", max_tokens: 100 }])("kurum_karari_getir %j; önbellekten de", async (girdi) => {
      const d = site();
      for (let i = 0; i < 2; i++) {
        const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", ...girdi }, d.baglam));
        expect(z.durum).toBe("sonuc_var");
        tek(z.sorgu_yorumu.notlar);
        await d.bitir();
        d.saat.now += 60_000;
      }
    });
    test.each(YOLLAR)("%s", async (_ad, ac) => tek((await ac(site(), "reklam", "374")).sorgu_yorumu.notlar));
    test("konu taraması ve toplu_sorgu", async () => {
      const girdi = { kurum: "reklam", sorgu: "gıda takviyesi" };
      const TARAMA_SOZU = `reklam: 374: ${SOZ}`;
      tek(zarfOku(await kurumKarariAra(girdi, site().baglam)).sorgu_yorumu.notlar, TARAMA_SOZU);
      const t = await toplu(site(), { aramalar: [{ ad: "k", arac: "kurum_karari_ara", girdi }], belgeler: [{ ad: "b", kimlik: "reklam:374" }] });
      tek(satiri(t, "k").notlar, TARAMA_SOZU);
      tek(satiri(t, "b").notlar);
    });
  });

  test("resimsiz belge başka numara taşıyorsa eskisi gibi reddedilir", async () => {
    const z = zarfOku(await kurumKarariGetir({ kurum: "reklam", karar_id: "374" }, reklamDuzeni({ 374: () => tamBulten(336) }).baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma", sonuclar: [] });
    expect(notlar(z)).toContain("kimlik_uyusmazligi");
  });

  describe("metni resim yüzünden verilemeyen belge", () => {
    const NUMARASIZ = "metni okunamadı: belgenin numarası resimde kalmış olabilir ya da bağlantı başka bir belgeyi açıyor; resmî bağlantıdan açın";
    const bultenli = (...sayfalar: Sayfa[]): Duzen => reklamDuzeni({ 374: () => pdf(...sayfalar) });
    const kararli = (...sayfalar: Sayfa[]): Duzen => duzen((url) => (url.pathname === "/Karar" ? pdf(...sayfalar) : html(REKABET_LISTESI)));

    const RESIMDE = "metni okunamadı: yazısı resimde kalmış olabilir; resmî bağlantıdan açın";
    const bozuk = (): Response => bayt(new TextEncoder().encode("%PDF-1.7 bozuk"), 200, { "content-type": "application/pdf" });
    const bosPdf = (): Response => pdf({});

    test.each<[string, () => Duzen, string, string, string]>([
      ["Reklam: taranmış bülten", () => bultenli(RESIM_SAYFA, RESIM_SAYFA), "reklam", "374", RESIMDE],
      ["Rekabet: taranmış karar", () => kararli(RESIM_SAYFA), "rekabet", KARAR_NO, RESIMDE],
      ["Reklam: başka numara anılıyor", () => bultenli(RESIM_SAYFA, yazi("336 sayılı Reklam Kurulu toplantısında alınan karar uyarınca", ...karar(1, "kozmetik ürün tanıtımı"))), "reklam", "374", NUMARASIZ],
      ["Reklam: bağlantı 373 sayılı bülteni açıyor", () => bultenli(yazi(...BASLIK(373), ...karar(1, "kozmetik ürün tanıtımı")), RESIM_SAYFA), "reklam", "374", NUMARASIZ],
      ["Reklam: numara tutuyor, kararlar resimde", () => bultenli(yazi(...BASLIK(374)), RESIM_SAYFA), "reklam", "374", RESIMDE],
      ["Rekabet: başka numara anılıyor", () => kararli(RESIM_SAYFA, yazi("Daha önce verilen karar (Karar Sayısı : 25-01/1-1) uyarınca", "sentetik gövde metni.")), "rekabet", KARAR_NO, NUMARASIZ],
      ["Rekabet: bağlantı başka kararı açıyor", () => kararli(yazi("REKABET KURULU KARARI", "Karar Sayısı : 25-01/1-1", "sentetik gövde metni."), RESIM_SAYFA), "rekabet", KARAR_NO, NUMARASIZ],
      ["Rekabet: numara okunan yazıda yok", () => kararli(yazi("T.C.", "REKABET KURUMU"), RESIM_SAYFA), "rekabet", KARAR_NO, NUMARASIZ],
    ])("%s: künyesi, bağlantısı ve resim uyarısı döner", async (_ad, d, kurum, no, not) => {
      const kimlik = `${kurum}:${no.replace("/", "-")}`;
      for (const [yol, ac] of YOLLAR) {
        const z = await ac(d(), kurum, no);
        expect(z, yol).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik }], agent_action_hint: "proceed_with_caveat" });
        expect(z.uyari, yol).toContain("govde_resim_olabilir");
        expect(z.sorgu_yorumu.notlar, yol).toContain(not);
      }
      const t = await toplu(d(), { belgeler: [{ ad: "b", kimlik }] });
      expect(satiri(t, "b")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik }] });
      expect(satiri(t, "b").uyari).toContain("govde_resim_olabilir");
      expect(satiri(t, "b").notlar).toContain(not);
      expect(t.uyari).toContain("govde_resim_olabilir");
      expect(t.dokum!.satirlar.join("\n")).toMatch(/b: metni okunamadı, resmî bağlantısı satırında\./);
    });

    test.each([["bozuk", bozuk], ["yazısız ve resimsiz", bosPdf]])("resim bulunmayan %s PDF'te uyarı yoktur", async (_ad, yanit) => {
      for (const [d, kurum, no] of [
        [() => reklamDuzeni({ 374: yanit }), "reklam", "374"],
        [() => duzen((url) => (url.pathname === "/Karar" ? yanit() : html(REKABET_LISTESI))), "rekabet", KARAR_NO],
      ] as const) {
        const z = zarfOku(await kurumKarariGetir({ kurum, karar_id: no }, d().baglam));
        const t = await toplu(d(), { belgeler: [{ ad: "b", kimlik: `${kurum}:${no.replace("/", "-")}` }] });
        expect(z.sorgu_yorumu.notlar).toContain("metni okunamadı; resmî bağlantıdan açın");
        for (const uyari of [z.uyari, t.uyari, satiri(t, "b").uyari]) expect(uyari).not.toContain("govde_resim_olabilir");
      }
    });

    test("konu taraması taranmış bülteni bozuk olandan ayırır; toplu_sorgu'da da", async () => {
      const uclu = (): Duzen => reklamDuzeni({ 374: () => tamBulten(374), 373: () => pdf(RESIM_SAYFA), 372: bozuk });
      const girdi = { kurum: "reklam", sorgu: "gıda takviyesi" };
      const z = zarfOku(await kurumKarariAra(girdi, uclu().baglam));
      const satir = satiri(await toplu(uclu(), { aramalar: [{ ad: "k", arac: "kurum_karari_ara", girdi }] }), "k");
      for (const y of [z, satir]) {
        expect(y.uyari).toContain("govde_resim_olabilir");
        const metin = ("sorgu_yorumu" in y ? y.sorgu_yorumu.notlar : y.notlar).join("\n");
        expect(metin).toContain("arandı: 374. 373: en az bir sayfasında yazının yerinde resim olabilir");
        expect(metin).toContain("372 okunamadı (pdf_donusturulemedi)");
      }
      const yalnizBozuk = zarfOku(await kurumKarariAra(girdi, reklamDuzeni({ 374: () => tamBulten(374), 373: bozuk }).baglam));
      expect(yalnizBozuk.uyari).not.toContain("govde_resim_olabilir");
    });
  });
});

// --- ikinci dilim (Tur 17) -----------------------------------------------------------------------------------------------------

/** `tcmb` ve `bddk` (bölümlü liste, kendi araması) ile `sayistay` (liste iki istekle okunur, kimliği satır numarasıdır) burada yoktur: `kaynak/kurumlar/{tcmb,bddk,sayistay}.test.ts`. */
type YeniKurum = Exclude<ListeKurumu, (typeof ILK_DILIM)[number] | "tcmb" | "bddk" | "sayistay">;
const YENILER = LISTE_KURUMLARI.filter((k): k is YeniKurum => !(ILK_DILIM as readonly string[]).includes(k) && k !== "tcmb" && k !== "bddk" && k !== "sayistay");

describe("ikinci dilim: bütün kurumlar etkin sayılınca", () => {
  const satir = (href: string, onceki: string, metin: string): string => `<li>${onceki} <a href="${href}">${metin}</a></li>`;
  const dosya = (ad: string, no: string): string => satir(`/Resimler/SayfaDokuman/${no}.pdf`, "", ad);
  const rtukSatiri = (karar: number, konu: string): string => satir(`/UstKurulKarar/Detay/${karar}`, `Toplantı No : 2026/45 Toplantı Tarihi : 08.10.2026 Karar No : ${karar}`, konu);
  const tbbSatiri = (esas: string, karar: string, konu: string): string => satir(`/disiplin-kararlari/${karar.split("/")[1]}`, `Tarih : 8 Ekim 2026 Esas No : ${esas} Karar No : ${karar} ${konu}`, "Karar metni");
  // Belediyelerin satırları `satir_sayaci`nın saydığı yapıdadır.
  const bursaSatiri = (kod: string, ad: string): string => `<li data-hizmet-oge><a href="/yonetmelikler/dosya/${kod}"><strong>${ad}</strong> <small>${kod} · 10.12.2025</small></a></li>`;
  const kayseriSatiri = (ad: string, no: string): string =>
    `<tr><td><div class="table-column column-name"><b>${ad}</b></div><div class="table-column column-action"><a href="uploads/yonetmelikler/${no}.pdf">Dosyayı İndir</a></div></td></tr>`;
  const GAZIANTEP = "https://dosya.gaziantep.bel.tr/uploads/";
  const gaziantepSatiri = (ad: string, no: string): string =>
    `<li><span>PDF</span> <span class="min-w-0 leading-snug">${ad}</span> <a href="${GAZIANTEP}${no}.PDF">Görüntüle</a> <a href="${GAZIANTEP}${no}.PDF" download>İndir</a></li>`;
  const DENIZLI = "https://www2.denizli.bel.tr/userfiles/file/yonergeler/";
  const denizliSatiri = (ad: string, no: string): string => `<li><a target="_blank" rel="noopener noreferrer nofollow" href="${DENIZLI}${no}.pdf?v11">${ad}</a></li>`;
  /** Kimliği dosya adından üretilen belge. */
  const adli = <K extends YeniKurum>(kurum: K, adres: string, konu: string): { kimlik: string; no: string; konu: string } => {
    const kimlik = `${kurum}:b${dosyaKimligi(adres)}`;
    return { kimlik, no: kimlik, konu };
  };
  // Valiliklerin satırları `satir_sayaci`nın saydığı yapıdadır.
  const TARIH_KUTUSU = '<div class="announce-date">08 Eki</div>';
  const emirSatiri = (no: string, konu: string): string => `<tr><td>${no}</td> <td>15.05.2026 - 123</td> <td><a href="/kurumlar/ornek/${no.replace("/", "_")}.pdf">${konu}</a></td></tr>`;
  const emirKutusu = (dosya: string, ad: string): string => `<a href="/kurumlar/ornek/${dosya}.pdf"><div class="title">${ad}</div></a>`;
  const LISTELER: Record<YeniKurum, readonly string[]> = {
    btk: [],
    rtuk: [rtukSatiri(5, "Örnek Kanal hakkında şiddet içeriği kararı"), rtukSatiri(6, "Deneme TV hakkında reklam süresi kararı")],
    tbb: [tbbSatiri("2026/11", "2026/907", "Örnek ücret uyuşmazlığı"), tbbSatiri("2026/115", "2026/40", "Örnek özen yükümlülüğü")],
    hsk: [satir("/Eklentiler/202610081201ornek-ilke-karari.pdf", "", "Hâkim Adaylarının Stajı Hakkında İlke Kararı"), satir("/Eklentiler/202610081201deneme-ilke-karari.pdf", "", "Nakil Esasları Hakkında İlke Kararı"), satir("/Eklentiler/202610081202duyuru.pdf", "", "Örnek Kararname")].map((s) => `<div class=icicerik>${s}<div class=temizle></div></div>`),
    csgb: [satir("/Media/a.pdf", "2026 - 2027 Dönemi Örnek Kamu Toplu Sözleşme *.XLS", ""), satir("/Media/b.pdf", "2024 - 2025 Dönemi Örnek Kamu Toplu Sözleşme *.XLS", "")],
    cigm: [dosya("169 Nolu Genelge (Uzlaştırma)", "20261008120001"), dosya("5/2 Nolu Genelge (Adli Kontrol Kararları)", "20261008120002")],
    higm: [dosya("Adli yardım konulu genelge", "20261008120003"), dosya("109 Nolu Genelge (Tebligat)", "20261008120004")].map((s) => `<div class="document-baslik">${s}</div>`),
    arabuluculuk: [dosya("2026 Yılı Arabuluculuk Asgari Ücret Tarifesi", "20261008120005"), dosya("2025 Yılı Arabuluculuk Asgari Ücret Tarifesi", "20261008120006")],
    bilirkisilik: [dosya("2025/1 Nolu Genelge (Temel Eğitim)", "20261008120007"), dosya("2024/2 Nolu Genelge (Sicil)", "20261008120008")],
    yuksekogretim: [satir("/documents/documents/0123456789abc.pdf", "", "Yatay Geçişe İlişkin Usul ve Esaslar"), satir("/documents/documents/0123456789abd.pdf", "", "Doktora Usul ve Esasları")],
    // Listesi sayfada değil, JSON veren uçtadır.
    tihek: [["95", "Örnek işyerinde engellilik temelinde ayrımcılık iddiası."], ["94", "Örnek kurumda kötü muamele iddiası."]].map(([no, aciklama]) => JSON.stringify({ baslik: `2026/${no} Sayılı Kurul Kararı`, konu: "İhlal Yapıldığına", aciklama, yil: "2026", sayi: Number(no), karar: `a${no}b.pdf` })),
    kgk: [satir("/Portalv2Uploads/files/Duyurular/v2/ornek.pdf", "18 ARA. 2026", "Örnek Şeffaflık Raporlarına İlişkin Duyuru"), satir("/ContentAssignmentDetail/7/ornek", "3 KAS. 2026", "Örnek Taslak Metin"), satir("/Portalv2Uploads/files/Duyurular/v2/sinav.pdf", "2 KAS. 2026", "Örnek Sınav İlanı")],
    bedk: [satir("/Resimler/SayfaDokuman/20260101101112999.pdf", '"BEDK Kararları Işığında Örnek Kanunu" isimli yayınımız', "")],
    bursabelediye: [bursaSatiri("İ00.Y.001", "Örnek İtfaiye Yönetmeliği"), bursaSatiri("K050.Y.001", "Örnek Zabıta Yönetmeliği")],
    kayseribelediye: [kayseriSatiri("Örnek İtfaiye Yönetmeliği", "itfaiye_2023"), kayseriSatiri("Örnek Zabıta Yönetmeliği", "zabita")],
    gaziantepbelediye: [gaziantepSatiri("Örnek İmar Yönetmeliği", "imar"), gaziantepSatiri("Örnek Mali Hizmetler Yönetmeliği", "mali")],
    denizlibelediye: [denizliSatiri("Örnek Zabıta Müdürlüğü", "zabita"), denizliSatiri("Örnek Mali Hizmetler Müdürlüğü", "mali")],
    sanliurfavalilik: [satir("/ornek-gurultu-genel-emir-20265", TARIH_KUTUSU, "Örnek Gürültü Genel Emir (2026-5)"), satir("/ornek-satis-genel-emir-20264", TARIH_KUTUSU, "Örnek Satış Genel Emir (2026-4)")],
    mersinvalilik: [emirSatiri("2026/2", "Örnek Alanlara Giriş Yasağı"), emirSatiri("2025/4", "Örnek Yerlerde Satış")],
    giresunvalilik: [emirKutusu("emir4", "Genel Emir (Örnek Yerlerde Satış) - 2026/04"), emirKutusu("emir3", "Genel Emir (Örnek Avlanma) - 2026/03")],
  };
  LISTELER.btk = ["2026/DK-YED/289|Örnek numara taşıma kararı|1", "2026/İK-THD/04|Örnek tüketici hakları kararı|2"].map((s) => {
    const [no, konu, n] = s.split("|");
    return `<h3>${konu}</h3><span>Karar tarihi ve no</span><span>08.10.2026 - ${no}</span><a href="https://www.btk.gov.tr/s3/web-btk-site/00000000-0000-4000-8000-000000000000/2026/10/00000000-0000-4000-8000-00000000000${n}.pdf">İndir</a>`;
  });
  const KGK_KIMLIGI = `kgk:b${dosyaKimligi("https://www.kgk.gov.tr/Portalv2Uploads/files/Duyurular/v2/ornek.pdf")}`;
  /** TBB'nin metni bölümlerinden süzülür: bölümsüz sayfanın metni verilmez, sözlükte olmayan söz gizlenir. */
  const TBB_BOLUMLERI = ["Konu : Ücret uyuşmazlığı", "Gereği düşünüldü:"];
  const TBB_SONUCU = "İtirazın reddine karar verildi.";
  /** Belgenin künye kimliği, elle yazılan numarası (numarasızda kimliği), konusu ve metnin başı. Metinler kurumun numarasını da taşır: kimlik denetimi eklenince de geçerlidir. */
  const BELGELER: Record<YeniKurum, { kimlik: string; no: string; konu: string; metin?: string[]; toplam?: number }> = {
    rtuk: { kimlik: "rtuk:2026-45-5", no: "2026/45-5", konu: "şiddet" },
    tbb: { kimlik: "tbb:2026-907", no: "2026/907", konu: "ücret", metin: ["Esas No : 2026/11", "Karar No : 2026/907", ...TBB_BOLUMLERI] },
    hsk: { kimlik: "hsk:b202610081201ornek-ilke-karari", no: "hsk:b202610081201ornek-ilke-karari", konu: "aday staj", metin: ["İLKE KARARI"] },
    csgb: { kimlik: "csgb:2026-2027", no: "2026-2027", konu: "2026 toplu sözleşme" },
    cigm: { kimlik: "cigm:5-2", no: "5/2", konu: "adli kontrol", metin: ["GENELGE", "No: 5/2"] },
    higm: { kimlik: "higm:b20261008120003", no: "higm:b20261008120003", konu: "adli yardım", metin: ["GENELGE"] },
    arabuluculuk: { kimlik: "arabuluculuk:2026", no: "2026", konu: "2026 ücret tarifesi", metin: ["2026 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ"] },
    bilirkisilik: { kimlik: "bilirkisilik:2025-1", no: "2025/1", konu: "temel eğitim", metin: ["GENELGE", "No: 2025/1"] },
    yuksekogretim: { kimlik: "yuksekogretim:b0123456789abc", no: "yuksekogretim:b0123456789abc", konu: "yatay geçiş", metin: ["USUL VE ESASLAR"] },
    tihek: { kimlik: "tihek:2026-95", no: "2026/95", konu: "engellilik temelinde", metin: ["Karar Numarası : 2026/95", "I. BAŞVURU KONUSU", "1. Başvuru, ayrımcılık yasağına ilişkindir.", "II. DEĞERLENDİRME VE GEREKÇE", "2. Başvuru incelenmiştir.", "III. KARAR"] },
    kgk: { kimlik: KGK_KIMLIGI, no: KGK_KIMLIGI, konu: "şeffaflık raporu", metin: ["DUYURU"] },
    btk: { kimlik: "btk:2026-dk-yed-289", no: "2026/DK-YED/289", konu: "numara taşıma", metin: ["KURUL KARARI", "Karar Sayısı : 2026/DK-YED/289"] },
    bedk: { kimlik: "bedk:b20260101101112999", no: "bedk:b20260101101112999", konu: "örnek kanun", toplam: 1 },
    bursabelediye: { kimlik: "bursabelediye:İ00.Y.001", no: "i00.y.001", konu: "Bursa itfaiye yönetmeliği", metin: ["YÖNETMELİK"] },
    kayseribelediye: adli("kayseribelediye", "https://kayseri.bel.tr/uploads/yonetmelikler/itfaiye_2023.pdf", "Kayseri itfaiye yönetmeliği"),
    gaziantepbelediye: adli("gaziantepbelediye", `${GAZIANTEP}imar.PDF`, "Gaziantep imar yönetmeliği"),
    denizlibelediye: adli("denizlibelediye", `${DENIZLI}zabita.pdf`, "Denizli zabıta yönergesi"),
    sanliurfavalilik: { kimlik: "sanliurfavalilik:2026-5", no: "2026/5", konu: "gürültü genel emri", metin: ["GENEL EMİR", "2026-5", "Örnek hüküm sözü. ".repeat(70)] },
    mersinvalilik: { kimlik: "mersinvalilik:2026-2", no: "2026/2", konu: "giriş yasağı" },
    giresunvalilik: { kimlik: "giresunvalilik:2026-4", no: "2026/4", konu: "yerlerde satış" },
  };
  const GOVDE = "Sentetik gövde metni.";
  const govdesi = (kurum: YeniKurum): string => (kurum === "tbb" ? TBB_SONUCU : kurum === "tihek" ? "Başvurunun REDDİNE, karar verildi." : GOVDE);
  const ayari = (kurum: YeniKurum) => listeAyari(kurum, gercekManifestler)!;
  const KURUMU: ReadonlyMap<string, YeniKurum> = new Map(YENILER.flatMap((k) => [new URL(ayari(k).adres).hostname, ...(ayari(k).belge_ana_makineleri ?? [])].map((ad) => [ad, k] as const)));
  const UC_YOLU = "/dinamik/ajax_kararlar.php";
  const listeMi = (url: URL): boolean => url.pathname === UC_YOLU || url.pathname === new URL(ayari(KURUMU.get(url.hostname)!).adres).pathname;

  /** Sitelerin araması: TBB sözü satırın her yerinde arar (esas numarası dâhil), RTÜK'ün formu metni, konuyu ve numarayı ayrı arar. */
  function bulunanlar(kurum: YeniKurum, url: URL, { yontem, govde }: SahteIstek): readonly string[] {
    const form = new URLSearchParams(yontem === "POST" ? new TextDecoder().decode(govde!) : url.search);
    const gecen = (soz: string): readonly string[] => LISTELER[kurum].filter((s) => s.toLocaleLowerCase("tr").includes(soz.toLocaleLowerCase("tr")));
    if (kurum === "tbb") return gecen(form.get("arama") ?? "");
    if (kurum === "btk") return gecen(form.get("search") ?? "");
    if (kurum === "tihek") return gecen(form.get("kelime") ?? "");
    if (yontem !== "POST") return LISTELER[kurum];
    const [toplanti = "", karar = form.get("KararNo") ?? ""] = (form.get("ToplantiNo") ?? "").split("-");
    return gecen(form.get("KararMetin") || form.get("KararKonu") || "").filter((s) => s.includes(`Toplantı No : ${toplanti}`) && s.includes(`Karar No : ${karar}`));
  }
  const belgesi = (kurum: YeniKurum): Response => {
    const satirlar = [...(BELGELER[kurum].metin ?? []), govdesi(kurum)];
    const paragraflar = satirlar.map((s) => `<div><p>${s}</p></div>`).join("");
    if (kurum === "sanliurfavalilik") return html(`<html><body><nav>Menü</nav><div><div><div class="icerik" id="w1">${paragraflar}</div></div></div><script></script></body></html>`);
    return kurum === "tbb"
      ? html(`<html><body><nav>Menü</nav><article class="dk-doc">${paragraflar}</article></body></html>`)
      : bayt(pdfKur([{ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) }]), 200, { "content-type": "application/pdf" });
  };
  const site = (url: URL, istek: SahteIstek): Response => {
    const kurum = KURUMU.get(url.hostname)!;
    if (url.pathname === UC_YOLU) {
      const satirlar = bulunanlar(kurum, url, istek);
      return html(`{"recordsFiltered":${satirlar.length},"data":[${satirlar.join(",")}]}`);
    }
    return listeMi(url) ? html(`<html><body><ul>${bulunanlar(kurum, url, istek).join("")}</ul></body></html>`) : belgesi(kurum);
  };
  const hepsi = (): Duzen => duzen(site, YENILER);
  const ara = async (d: Duzen, g: Record<string, unknown>): Promise<Zarf> => zarfOku(await kurumKarariAra(g, d.baglam));
  const kimlikler = (z: Pick<Zarf, "sonuclar">): unknown[] => z.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : null));
  const adresi = (kimlik: string): string => `tr://kurul/${kimlik.replace(":", "/").replaceAll("İ", "i").toLowerCase().replaceAll(".", "-")}`;

  /** Metni verilen belgenin metni, verilmeyenin künyesi, bağlantısı ve nedeni; belge sayfasına yalnız metni verilende gidilir. */
  function acildi(kurum: YeniKurum, z: Zarf, istekler: readonly URL[]): void {
    const { kimlik } = BELGELER[kurum];
    const metinli = ayari(kurum).metin !== "yok";
    expect(z.durum, JSON.stringify(z.sorgu_yorumu.notlar)).toBe("sonuc_var");
    if (metinli) {
      expect(z.belgeler).toMatchObject([{ kunye: { kimlik } }]);
      expect(z.belgeler[0]!.metin).toContain(govdesi(kurum));
    } else {
      expect(z).toMatchObject({ belgeler: [], sonuclar: [{ kimlik, resmi_link: expect.stringContaining("https://") }] });
      expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
    }
    expect(istekler.filter((url) => !listeMi(url))).toHaveLength(metinli ? 1 : 0);
  }
  afterEach(() => expect(console.error).not.toHaveBeenCalled()); // beklenmeyen istisna `arac_hatasi` yazar

  test.each(YENILER)("%s: kurum_karari_ara listeler; numarasıyla, kimliğiyle, adresiyle ve konusuyla bulur", async (kurum) => {
    const { kimlik, no, konu, toplam = 2 } = BELGELER[kurum];
    const liste = await ara(hepsi(), { kurum });
    expect(liste).toMatchObject({ durum: "sonuc_var", toplam });
    expect(kimlikler(liste)).toContain(kimlik);
    for (const sorgu of [no, kimlik, adresi(kimlik), konu]) {
      const z = await ara(hepsi(), { kurum, sorgu });
      expect(kimlikler(z), `${sorgu}\n${notlar(z)}`).toEqual([kimlik]);
      expect(z.uyari, sorgu).toEqual([]);
    }
  });

  test.each(YENILER)("%s: kurum_karari_getir ve karar_getir belgeyi açar", async (kurum) => {
    const { kimlik, no } = BELGELER[kurum];
    for (const karar_id of [no, kimlik, adresi(kimlik)]) {
      const d = hepsi();
      acildi(kurum, zarfOku(await kurumKarariGetir({ kurum, karar_id }, d.baglam)), await d.bitir());
    }
    for (const g of [{ kimlik }, { tr_uri: adresi(kimlik) }]) {
      const d = hepsi();
      acildi(kurum, await kararGetirZarfi(d.baglam, { ...g, depth: "full" }), await d.bitir());
    }
    const d = hepsi();
    acildi(kurum, Zarf.parse(await trKaynaginiOku(adresi(kimlik), d.baglam)), await d.bitir());
    // Listeden gelen künye saklandı: ikinci okuma siteye gitmez.
    expect((await kararGetirZarfi(d.baglam, { kimlik })).durum).toBe("sonuc_var");
    expect(await d.bitir()).toEqual([]);
  });

  test.each(YENILER)("%s: toplu_sorgu arar ve açar", async (kurum) => {
    const { kimlik, no, konu } = BELGELER[kurum];
    const isi = (ad: string, sorgu: string) => ({ ad, arac: "kurum_karari_ara", girdi: { kurum, sorgu } });
    const z = await toplu(hepsi(), { aramalar: [isi("no", no), isi("konu", konu)], belgeler: [{ ad: "b", kimlik }] });
    expect(z).toMatchObject({ kalanlar: null, dokum: { istenen: 3, tam: 3, yarim: 0, yapilamayan: 0 } });
    for (const ad of ["no", "konu"]) expect(satiri(z, ad).kayitlar, ad).toMatchObject([{ kimlik }]);
    if (ayari(kurum).metin === "yok") expect(satiri(z, "b")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik }], belge_sirasi: null });
    else expect(z.belgeler).toMatchObject([{ kunye: { kimlik } }]);
  });

  test("numaralı genelgesi de olan kurumda numara da kimlik de açılır", async () => {
    for (const karar_id of ["109", "higm:109"]) expect(zarfOku(await kurumKarariGetir({ kurum: "higm", karar_id }, hepsi().baglam)), karar_id).toMatchObject({ belgeler: [{ kunye: { kimlik: "higm:109", sayi: "109" } }] });
  });

  test("listede olmayan numara ve kimlik dört yolda da «yok» der, başka belge açılmaz", async () => {
    for (const [kurum, kimlik] of [["cigm", "cigm:170"], ["csgb", "csgb:2020-2021"], ["arabuluculuk", "arabuluculuk:2027"], ["hsk", "hsk:b202610081201baska-ilke-karari"], ["yuksekogretim", "yuksekogretim:b0123456789fff"],
      ["bursabelediye", "bursabelediye:Z00.Y.001"],
      ["kayseribelediye", "kayseribelediye:bzabita-00000000"],
      ["gaziantepbelediye", "gaziantepbelediye:bimar-00000000"],
      ["denizlibelediye", "denizlibelediye:bzabita-00000000"],
      ["mersinvalilik", "mersinvalilik:2019-9"],
      ["giresunvalilik", "giresunvalilik:2019-9"],
    ] as const) {
      const d = hepsi();
      const aranan = await ara(d, { kurum, sorgu: kimlik });
      expect(aranan, kimlik).toMatchObject({ durum: "sonuc_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(aranan)).toContain(`${kimlik}: listede yok`);
      for (const z of [zarfOku(await kurumKarariGetir({ kurum, karar_id: kimlik }, d.baglam)), await kararGetirZarfi(d.baglam, { kimlik })]) {
        expect(z, kimlik).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
        expect(notlar(z)).toContain(`${kimlik}: listede yok`);
      }
      const t = await toplu(hepsi(), { belgeler: [{ ad: "b", kimlik }] });
      expect(t).toMatchObject({ belgeler: [], dokum: { tam: 0, yarim: 1 } });
      expect((await d.bitir()).filter((url) => !listeMi(url))).toEqual([]);
    }
  });

  test("esas_numarasi_karar_numarasi_sanilmaz: TBB'nin araması esas numarasıyla başka karar getirir", async () => {
    const NOT = "2026/115 bir kararın esas numarası: tbb:2026-40";
    for (const z of [await ara(hepsi(), { kurum: "tbb", sorgu: "2026/115" }), zarfOku(await kurumKarariGetir({ kurum: "tbb", karar_id: "tbb:2026-115" }, hepsi().baglam)), await kararGetirZarfi(hepsi().baglam, { tr_uri: "tr://kurul/tbb/2026-115" })]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
      expect(notlar(z)).toContain(NOT);
    }
    const t = await toplu(hepsi(), { aramalar: [{ ad: "a", arac: "kurum_karari_ara", girdi: { kurum: "tbb", sorgu: "2026/115" } }], belgeler: [{ ad: "b", kimlik: "tbb:2026-115" }] });
    expect(t).toMatchObject({ belgeler: [], dokum: { tam: 0, yarim: 2 } });
    expect(notlar(t)).toContain(NOT);
  });

  test("numaranın olağan yazımları aramada, getirmede ve toplu_sorgu'da aynı belgeyi bulur", async () => {
    for (const [kurum, yazimlar] of [
      ["cigm", ["5/2 sayılı genelge", "5/2 no'lu genelge", "Genelge No: 5/2"]],
      ["bilirkisilik", ["2025/1 numaralı genelge", "2025/1 nolu genelge"]],
      ["arabuluculuk", ["2026 tarifesi", "2026 yılı tarifesi"]],
      ["tbb", ["2026/907 sayılı karar", "K. 2026/907"]],
      ["rtuk", ["2026/45-5 sayılı karar"]],
      ["tihek", ["2026/95 sayılı Kurul Kararı", "TİHEK 2026/95 sayılı karar"]],
      ["bursabelediye", ["İ00.Y.001 kodlu yönetmelik", "Bursa Büyükşehir Belediyesi Yönetmelik No: i00.y.001"]],
    ] as const) {
      const { kimlik } = BELGELER[kurum];
      for (const sorgu of yazimlar) {
        expect(kimlikler(await ara(hepsi(), { kurum, sorgu })), sorgu).toEqual([kimlik]);
        const d = hepsi();
        acildi(kurum, zarfOku(await kurumKarariGetir({ kurum, karar_id: sorgu }, d.baglam)), await d.bitir());
      }
      const t = await toplu(hepsi(), { aramalar: [{ ad: "a", arac: "kurum_karari_ara", girdi: { kurum, sorgu: yazimlar[0] } }] });
      expect(satiri(t, "a"), kurum).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik }] });
    }
    expect(kimlikler(await ara(hepsi(), { kurum: "rtuk", sorgu: "2026/45" }))).toEqual(["rtuk:2026-45-5", "rtuk:2026-45-6"]); // toplantının kararları
    expect(kimlikler(await ara(hepsi(), { kurum: "tbb", sorgu: "E. 2026/115" }))).toEqual(["tbb:2026-40"]);
  });

  test("ana numarası yazılan genelgenin bölümleri aday olarak verilir, belge açılmaz", async () => {
    const SOZ = "5 numaralı genelge listede yok; 5/2 var";
    const aranan = await ara(hepsi(), { kurum: "cigm", sorgu: "5 genelgesi" });
    expect(kimlikler(aranan)).toEqual(["cigm:5-2"]);
    const d = hepsi();
    const okunanlar = [zarfOku(await kurumKarariGetir({ kurum: "cigm", karar_id: "5" }, d.baglam)), await kararGetirZarfi(d.baglam, { kimlik: "cigm:5" })];
    for (const z of okunanlar) expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", belgeler: [] });
    expect((await d.bitir()).filter((url) => !listeMi(url))).toEqual([]);
    const t = await toplu(hepsi(), { aramalar: [{ ad: "a", arac: "kurum_karari_ara", girdi: { kurum: "cigm", sorgu: "5 genelgesi" } }] });
    expect(satiri(t, "a")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik: "cigm:5-2" }] });
    expect(satiri(t, "a").uyari).toContain("eslesme_belirsiz");
    expect(satiri(t, "a").notlar.join("\n")).toContain(SOZ);
    for (const z of [aranan, ...okunanlar]) expect(notlar(z)).toContain(SOZ);
    for (const z of [aranan, ...okunanlar, t]) expect(z.agent_action_hint).toBe("proceed_with_caveat");
    for (const sorgu of ["E. 2026/115 K. 2026/40", "2026/115 E., 2026/40 K."]) expect(await ara(hepsi(), { kurum: "tbb", sorgu }), sorgu).toMatchObject({ sonuclar: [{ kimlik: "tbb:2026-40" }], uyari: [] });
  });

  test("numara bir kararın karar, öbürünün esas numarasıysa ikisi de söylenir", async () => {
    const satirlar = [tbbSatiri("2026/115", "2026/40", "Örnek özen yükümlülüğü"), tbbSatiri("2025/9", "2026/115", "Örnek ücret uyuşmazlığı")];
    const kur = (): Duzen => duzen((url) => (listeMi(url) ? html(`<html><body><ul>${satirlar.join("")}</ul></body></html>`) : html(`<html><body><article class="dk-doc">${["Esas No : 2025/9", "Karar No : 2026/115", ...TBB_BOLUMLERI, TBB_SONUCU].map((s) => `<p>${s}</p>`).join("")}</article></body></html>`)), YENILER);
    const NOT = "2026/115 aynı zamanda tbb:2026-40 kararının esas numarası";
    const aranan = await ara(kur(), { kurum: "tbb", sorgu: "2026/115" });
    expect(kimlikler(aranan)).toEqual(["tbb:2026-115"]);
    const okunan = zarfOku(await kurumKarariGetir({ kurum: "tbb", karar_id: "2026/115" }, kur().baglam));
    // Metin verilmiyorsa (bugün) künye `sonuclar`dadır.
    expect(kimlikler({ sonuclar: [...okunan.sonuclar, ...okunan.belgeler.flatMap((b) => b.kunye ?? [])] })).toEqual(["tbb:2026-115"]);
    const t = await toplu(kur(), { aramalar: [{ ad: "a", arac: "kurum_karari_ara", girdi: { kurum: "tbb", sorgu: "2026/115" } }] });
    expect(satiri(t, "a").uyari).toContain("eslesme_belirsiz");
    expect(satiri(t, "a").notlar.join("\n")).toContain(NOT);
    for (const z of [aranan, okunan]) {
      expect(z.uyari).toContain("eslesme_belirsiz");
      expect(notlar(z)).toContain(NOT);
    }
    for (const z of [aranan, okunan, t]) expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("listede numarası yazmayan belge varsa bulunamayan numara «yok» değildir", async () => {
    const NOT = "listedeki 1 belgede numara yazmıyor; sorgusuz çağrı hepsini verir";
    for (const z of [await ara(hepsi(), { kurum: "higm", sorgu: "105 sayılı genelge" }), zarfOku(await kurumKarariGetir({ kurum: "higm", karar_id: "105" }, hepsi().baglam)), await kararGetirZarfi(hepsi().baglam, { kimlik: "higm:105" })]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
      expect(notlar(z)).toContain(NOT);
    }
  });

  test.each([
    ["tbb", "Av. Uydurmaad Örneksoy’un ücret uyuşmazlığı", "ücret uyuşmazlığı"],
    ["tihek", "İhlal Yapıldığına: Uydurmaad Örneksoy tarafından yapılan başvuru", "İhlal Yapıldığına: […] tarafından yapılan başvuru"],
  ] as const)("%s: süzgeçten önce saklanmış künyenin konusu hiçbir okuma yolunda açık çıkmaz", async (kurum, daire, kalan) => {
    const { kimlik, no } = BELGELER[kurum];
    const tr_uri = adresi(kimlik);
    const eski = { tip: "karar", kaynak: kurum, kimlik, tur: ayari(kurum).belge_turu, mahkeme: ayari(kurum).kurum, daire, esas_no: "2026/11", karar_no: no, karar_tarihi: "2026-10-08", resmi_link: kurum === "tbb" ? "https://www.barobirlik.org.tr/disiplin-kararlari/907" : "https://www.tihek.gov.tr/public/images/kararlar/a95b.pdf", tr_uri };
    const yollar: Record<string, (b: Duzen["baglam"]) => Promise<Zarf>> = {
      karar_getir: (b) => kararGetirZarfi(b, { kimlik }),
      "karar_getir, adresle": (b) => kararGetirZarfi(b, { tr_uri }),
      kurum_karari_getir: async (b) => zarfOku(await kurumKarariGetir({ kurum, karar_id: kimlik }, b)),
      toplu_sorgu: async (b) => Zarf.parse(await topluSorguZarfi(b, { belgeler: [{ ad: "b", kimlik }] })),
    };
    for (const [ad, yol] of Object.entries(yollar)) {
      const d = hepsi();
      d.kv.depo.set(`k:${kimlik}`, { deger: JSON.stringify(eski) } as never);
      d.kv.depo.set(`u:${tr_uri}`, { deger: JSON.stringify([kimlik]) } as never);
      const yazi = JSON.stringify(await yol(d.baglam));
      expect(yazi, ad).toContain(kalan);
      expect(yazi, ad).not.toMatch(/Uydurmaad|Örneksoy/iu);
    }
  });

  test("liste düşünce «yok» denmez", async () => {
    for (const kurum of YENILER) {
      const d = duzen(() => html("hata", 503), YENILER);
      for (const g of [{}, { sorgu: BELGELER[kurum].no }, { sorgu: BELGELER[kurum].konu }]) expect((await ara(d, { kurum, ...g })).durum, `${kurum} ${JSON.stringify(g)}`).toBe("kaynak_erisilemedi");
      expect((await kararGetirZarfi(d.baglam, { kimlik: BELGELER[kurum].kimlik })).durum, kurum).toBe("kaynak_erisilemedi");
    }
  });
});
