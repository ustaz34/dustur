// İlk dilimin (reklam, rekabet, spk) araç yanıtları bayt bayt sabittir: yeni kurumlar eklenirken bu üç kurumun yanıtı değişmez. Düzen `kurum-uctan-uca.test.ts`inkidir: gerçek uyarlayıcı, sahte `fetch`.
// Kayıt `fixtures/kurullar/arac-yanitlari.json`dadır. Yanıt bilerek değiştiyse `KURUM_YANITLARI_YAZ=1` ile yeniden yazılır; farkı commit'te görünür.
// Sayfalar ve belgeler sentetiktir, adlar uydurmadır; ağ yok.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../src/araclar/baglam";
import { kurumKarariAra, kurumKarariGetir } from "../src/araclar/kurum-karari";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../src/kaynak/cagir";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import type { CagriSonucu } from "../src/tipler";
import { bayt, html, sahteAg } from "./kaynak/yardimci";
import { docxYap } from "./yardimci/docx-yap";
import "./yardimci/reklam-metni";
import { spkMetni } from "./yardimci/spk-metni";

spkMetni("tam");

const KURULLAR = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "kurullar");
const KAYIT = join(KURULLAR, "arac-yanitlari.json");
const YAZ = process.env["KURUM_YANITLARI_YAZ"] === "1";
const AN = Date.UTC(2026, 11, 24, 6, 5, 9);

const sayfasi = (kurum: string): string => readFileSync(join(KURULLAR, `${kurum}-liste.html`), "utf8");
const REKABET_LISTESI = sayfasi("rekabet").replace("</body>", "<div>Toplam : 2</div></body>");

const bulten = (no: number): Response =>
  bayt(
    docxYap([
      "BASIN BÜLTENİ",
      "Toplantı Tarihi : 8 Ekim 2026",
      `Toplantı Sayısı : ${no}`,
      ...["kozmetik ürün tanıtımı", "gıda takviyesi"].flatMap((konu, i) => [
        `${i + 1})`,
        `Dosya No: 2026/${1001 + i}`,
        "Şikayet Edilen: Örnek Ticaret A.Ş.",
        `Şikayet Edilen Reklam: ${konu}`,
        `Değerlendirme/Karar: ${konu} hakkında idari para cezası verilmesine karar verilmiştir.`,
      ]),
    ]),
  );
const KARAR = (): Response => bayt(docxYap(["REKABET KURULU KARARI", "Karar Sayısı : 26-32/939-397", "Karar Tarihi : 03.10.2026", "I. TARAFLAR", "Başvuru hakkında sentetik gövde metni.", "SONUÇ", "Devralmaya izin verilmesine karar verilmiştir."]));

const SPK_BULTENI = (): Response =>
  bayt(
    docxYap([
      "SERMAYE PİYASASI KURULU",
      "BÜLTENİ",
      "2026/92 22/12/2026",
      "C. SUÇ DUYURUSU, İDARİ PARA CEZASI İLE DİĞER YAPTIRIM VE TEDBİRLER",
      "1. Örnek KİŞİ hakkında 6362 sayılı Sermaye Piyasası Kanunu’nun 101 inci maddesi uyarınca altı ay süreyle işlem yasağı uygulanmasına karar verilmiştir.",
    ]),
  );

/** Listedeki belgelerin adresi → bültenin numarası. */
const BULTENLER: Readonly<Record<string, number>> = { b1: 374, b2: 373, b3: 336 };
function site(url: URL): Response {
  if (url.hostname === "ticaret.gov.tr") {
    const klasor = /^\/data\/6a0+(b[0-9])\//.exec(url.pathname)?.[1];
    return klasor === undefined ? html(sayfasi("reklam")) : bulten(BULTENLER[klasor]!);
  }
  if (url.hostname === "spk.gov.tr") return url.pathname.endsWith(".pdf") ? SPK_BULTENI() : html(sayfasi("spk"));
  return url.pathname === "/Karar" ? KARAR() : html(REKABET_LISTESI);
}

const saat: Saat = {
  simdi: () => AN,
  bekle: (_ms, iptal) => new Promise((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true }))),
};

/** Her çağrı boş önbellekle başlar: yanıt önceki çağrıya bağlı değildir. */
function baglam(): AracBaglami {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; hiz: object }> };
  for (const kurum of ["reklam", "rekabet", "spk"]) Object.assign(m.kaynaklar[kurum]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const manifestler = m as unknown as Manifestler;
  const ag = sahteAg(({ url }) => site(new URL(url)));
  return {
    env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined }, HAM: { head: async () => null, put: async () => ({}) } },
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat,
    arkaPlan: () => undefined,
    arsiv: null,
  } as unknown as AracBaglami;
}

const CAGRILAR = {
  "reklam liste": () => kurumKarariAra({ kurum: "reklam" }, baglam()),
  "reklam konu": () => kurumKarariAra({ kurum: "reklam", sorgu: "gıda takviyesi" }, baglam()),
  "reklam numara": () => kurumKarariAra({ kurum: "reklam", sorgu: "373" }, baglam()),
  "reklam getir": () => kurumKarariGetir({ kurum: "reklam", karar_id: "374" }, baglam()),
  "rekabet liste": () => kurumKarariAra({ kurum: "rekabet" }, baglam()),
  "rekabet konu": () => kurumKarariAra({ kurum: "rekabet", sorgu: "çimento" }, baglam()),
  "rekabet numara": () => kurumKarariAra({ kurum: "rekabet", sorgu: "26-32/939-397" }, baglam()),
  "rekabet getir": () => kurumKarariGetir({ kurum: "rekabet", karar_id: "26-32/939-397" }, baglam()),
  "spk liste": () => kurumKarariAra({ kurum: "spk" }, baglam()),
  "spk konu": () => kurumKarariAra({ kurum: "spk", sorgu: "halka arz" }, baglam()),
  "spk numara": () => kurumKarariAra({ kurum: "spk", sorgu: "2026/91" }, baglam()),
  "spk getir": () => kurumKarariGetir({ kurum: "spk", karar_id: "2026/92" }, baglam()),
} as const;
type Ad = keyof typeof CAGRILAR;

const yaz = (deger: unknown): string => JSON.stringify(deger, null, 1);
const kayitli = YAZ ? {} : (JSON.parse(readFileSync(KAYIT, "utf8")) as Record<string, unknown>);
const yeni: Record<string, unknown> = {};

beforeEach(() => {
  vi.useFakeTimers({ now: AN, toFake: ["Date"] }); // yıl sayfası (SPK) bugünden seçilir
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => {
  if (YAZ) writeFileSync(KAYIT, `${yaz(yeni)}\n`, "utf8");
});

describe("ilk dilimin yanıtları kayıtlı olanla bayt bayt aynıdır", () => {
  test.each(Object.keys(CAGRILAR) as Ad[])("%s", async (ad) => {
    const yanit = await CAGRILAR[ad]();
    expect(yanit.isError ?? false, yaz(yanit)).toBe(false);
    yeni[ad] = JSON.parse(JSON.stringify(yanit));
    if (!YAZ) expect(yaz(yeni[ad])).toBe(yaz(kayitli[ad]));
  });

  test.skipIf(YAZ)("kayıtta fazla ya da eksik çağrı yok; hiçbiri boş yanıt değil", () => {
    expect(Object.keys(kayitli)).toEqual(Object.keys(CAGRILAR));
    for (const [ad, y] of Object.entries(kayitli)) expect((y as { structuredContent: { durum: string } }).structuredContent.durum, ad).toBe("sonuc_var");
  });
});
