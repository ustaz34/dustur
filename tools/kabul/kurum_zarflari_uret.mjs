// `test_kurum_kabul.py`nin kullandığı GERÇEK kapı yanıtları (`kurum_zarflari.json`). Resimli bülten ve aynı numaralı iki belge gibi hâllerde kapının ne döndürdüğü elle taklit edilmez: araç, federasyon ve
// uyarlayıcı kodu burada sahte bir siteye karşı koşar. Ağ yok; sayfalar ve belgeler sentetik, adlar uydurmadır, saat sabittir.
//
//   node tools/kabul/kurum_zarflari_uret.mjs <boş geçici dizin> > tools/kabul/kurum_zarflari.json
//
// Kapının yanıtı değişirse `test_kurum_zarflari_kapinin_bugunku_yaniti` düşer: dosyayı yenileyin, sonra betiğin yeni yanıta verdiği hükme bakın. Yalnız dosyayı yenileyip geçmeyin.
// Derleme `gateway/node_modules`teki esbuild ile yapılır; derlenen dosya verilen dizine yazılır.

import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const gateway = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "gateway");
const gecici = process.argv[2];
if (gecici === undefined) throw new Error("kullanım: node kurum_zarflari_uret.mjs <boş geçici dizin>");

const KAYNAK = /* ts */ `
import { kurumKarariAra, kurumKarariGetir } from "../src/araclar/kurum-karari";
import { kaynakCagirAyrintili } from "../src/kaynak/cagir";
import { manifestler as gercek } from "../src/manifestler";
import { pdfKur, type Sayfa } from "./kaynak/pdf-kur";
import "./yardimci/reklam-metni"; // yanıtlar metin açıkken üretilir

type Belge = "tam" | "resim_sayfa" | "karma" | "kapaksiz" | "kararsiz" | "baska" | "taranmis" | "bozuk";
const RESIM = { Govde: { en: 1937, boy: 2600 } };
const RESIM_SAYFA: Sayfa = { resimler: [["Govde", 40, 60, 515, 700]] };
const yazi = (...satirlar: string[]): Sayfa => ({ metin: satirlar.map((s, i) => [50, 800 - 11 * i, s] as const) });
const kapak = (no: number): string[] => ["BASIN BÜLTENİ", "Toplantı Tarihi : 8 Ekim 2026", "Toplantı Sayısı : " + no];
const karar = (no: number, sira: number, konu: string): string[] => [
  sira + ")",
  "Dosya No: 2026/" + (no * 10 + sira),
  "Şikayet Edilen: Örnekil Ticaret A.Ş.",
  "Şikayet Edilen Reklam: " + konu,
  "Değerlendirme/Karar: " + konu + " hakkında idari para cezası verilmesine karar verilmiştir.",
];
// Yazısı bol sayfa (1.000 harften çok): genel ölçüt böyle sayfadaki resme bakmaz, Reklam Kurulu'nunki bakar.
const DOLGU = Array.from({ length: 14 }, (_, i) => i + 10 + ". satırda tanıtımların incelendiği ve ilgili belgelerin istendiği sentetik biçimde yazmaktadır.");
const SAYFALAR: Record<Exclude<Belge, "bozuk">, (no: number) => Sayfa[]> = {
  tam: (no) => [yazi(...kapak(no), ...karar(no, 1, "kozmetik ürün tanıtımı")), yazi(...karar(no, 2, "gıda takviyesi tanıtımı"))],
  resim_sayfa: (no) => [yazi(...kapak(no), ...karar(no, 1, "kozmetik ürün tanıtımı")), RESIM_SAYFA, yazi(...karar(no, 3, "gıda takviyesi tanıtımı"))],
  karma: (no) => [{ ...yazi(...kapak(no), ...karar(no, 1, "kozmetik ürün tanıtımı"), ...DOLGU), resimler: [["Govde", 40, 60, 515, 300]] }, yazi(...karar(no, 2, "gıda takviyesi tanıtımı"))],
  kapaksiz: (no) => [RESIM_SAYFA, yazi(...karar(no, 1, "gıda takviyesi tanıtımı"))],
  kararsiz: (no) => [yazi(...kapak(no)), RESIM_SAYFA],
  taranmis: () => [RESIM_SAYFA, RESIM_SAYFA],
  baska: (no) => [yazi(...kapak(no - 1), ...karar(no - 1, 1, "kozmetik ürün tanıtımı")), RESIM_SAYFA], // bağlantı bir önceki bülteni açıyor
};
const pdf = (sayfalar: Sayfa[]): Response => new Response(pdfKur(sayfalar, RESIM) as never, { status: 200, headers: { "content-type": "application/pdf" } });
const bozukPdf = (): Response => new Response("%PDF-1.7 bozuk", { status: 200, headers: { "content-type": "application/pdf" } });
const html = (m: string): Response => new Response("<html><body>" + m + "</body></html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

const KARAR_NO = "26-32/939-397";
type Kararin = "resimli" | "baska" | "taranmis" | "bozuk";
const KARARLAR: Record<Exclude<Kararin, "bozuk">, Sayfa[]> = {
  resimli: [yazi("REKABET KURULU KARARI", "Karar Sayısı : " + KARAR_NO, "Başvuru hakkında sentetik gövde metni."), RESIM_SAYFA],
  taranmis: [RESIM_SAYFA],
  baska: [yazi("REKABET KURULU KARARI", "Karar Sayısı : 25-01/1-1", "Başvuru hakkında sentetik gövde metni."), RESIM_SAYFA],
};
function reklam(url: URL, bultenler: readonly (readonly [number, Belge])[]): Response {
  const m = /\\/data\\/[0-9a-f]+([0-9])\\/([0-9]+)\\.pdf$/.exec(url.pathname);
  if (m !== null) {
    const belge = bultenler[Number(m[1])]![1];
    return belge === "bozuk" ? bozukPdf() : pdf(SAYFALAR[belge](Number(m[2])));
  }
  return html(bultenler.map(([no], i) => "<p>08 Ekim 2026 tarihli " + no + ' Sayılı Reklam Kurulu Toplantısı Basın Bülteni için <a href="/data/6a000000000000000000000' + i + "/" + no + '.pdf">tıklayınız.</a></p>').join(""));
}
function rekabet(url: URL, kararin: Kararin): Response {
  if (url.pathname === "/Karar") return kararin === "bozuk" ? bozukPdf() : pdf(KARARLAR[kararin]);
  return html(
    "<table><tbody><tr><th>Yayımlanma Tarihi :</th><td>5.12.2026</td><th>Karar Sayısı :</th><td>" + KARAR_NO + "</td></tr><tr><th>Karar Tarihi :</th><td>3.10.2026</td><th>Karar Türü :</th><td>Muafiyet</td></tr>" +
      '<tr><td><a href="/Karar?kararId=11111111-2222-3333-4444-555555555555">Örnekil A.Ş. başvurusu</a></td></tr></tbody></table><div>Toplam : 1</div>',
  );
}

async function sor(arac: typeof kurumKarariAra | typeof kurumKarariGetir, girdi: Record<string, unknown>, bultenler: readonly (readonly [number, Belge])[] = [], kararin: Kararin = "resimli"): Promise<unknown> {
  const manifestler = structuredClone(gercek) as unknown as { kaynaklar: Record<string, object> };
  for (const k of ["reklam", "rekabet"]) Object.assign(manifestler.kaynaklar[k]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const kv = new Map<string, { value: string; metadata: unknown }>();
  const fetchFn = (async (adres: unknown) => {
    const url = new URL(String(adres));
    return url.hostname === "ticaret.gov.tr" ? reklam(url, bultenler) : rekabet(url, kararin);
  }) as typeof fetch;
  const r = await (arac as (g: unknown, c: unknown) => Promise<{ isError?: boolean; structuredContent?: unknown }>)(girdi, {
    env: {
      KUNYE_KV: {
        get: async (a: string) => kv.get(a)?.value ?? null,
        getWithMetadata: async (a: string) => kv.get(a) ?? { value: null, metadata: null },
        put: async (a: string, value: string, s?: { metadata?: unknown }) => void kv.set(a, { value, metadata: s?.metadata ?? null }),
      },
      HAM: { head: async () => null, put: async () => ({}) },
    },
    manifestler,
    bekci: () => ({
      cagir: async (i: { kaynak: string; islem: string; govde: never }) =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem as never, i.govde, { fetchFn, manifestler: manifestler as never, gunluk: () => undefined })).sonuc,
      durum: async () => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat: {
      simdi: () => Date.UTC(2026, 11, 25, 6, 5, 9),
      bekle: (_ms: number, iptal?: AbortSignal) => new Promise<void>((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true }))),
    },
    arkaPlan: () => undefined,
    arsiv: null,
  });
  if (r.isError || r.structuredContent === undefined) throw new Error("araç hatası: " + JSON.stringify(girdi));
  return r.structuredContent;
}

const uc = (a: Belge, b: Belge, c: Belge) => [[374, a], [373, b], [372, c]] as const;
const konu = { kurum: "reklam", sorgu: "gıda takviyesi" };
const bulten = { kurum: "reklam", karar_id: "374" };
export const zarflar = async (): Promise<Record<string, unknown>> => ({
  arama_biri_resimli: await sor(kurumKarariAra, konu, uc("karma", "tam", "tam")),
  arama_ucu_resimli: await sor(kurumKarariAra, konu, uc("resim_sayfa", "karma", "resim_sayfa")),
  arama_baska_numara: await sor(kurumKarariAra, konu, uc("baska", "tam", "tam")),
  arama_ayni_numara: await sor(kurumKarariAra, konu, [[374, "tam"], [373, "tam"], [373, "tam"], [372, "tam"]]),
  bulten_resimli: await sor(kurumKarariGetir, { ...bulten, depth: "full" }, uc("resim_sayfa", "tam", "tam")),
  bulten_karma: await sor(kurumKarariGetir, { ...bulten, depth: "full" }, uc("karma", "tam", "tam")),
  bulten_kapaksiz: await sor(kurumKarariGetir, { ...bulten, depth: "full" }, uc("kapaksiz", "tam", "tam")),
  bulten_kararsiz: await sor(kurumKarariGetir, { ...bulten, depth: "full" }, uc("kararsiz", "tam", "tam")),
  arama_taranmis_ve_bozuk: await sor(kurumKarariAra, konu, uc("taranmis", "bozuk", "tam")),
  bulten_taranmis: await sor(kurumKarariGetir, { ...bulten, depth: "full" }, uc("taranmis", "tam", "tam")),
  bulten_bozuk: await sor(kurumKarariGetir, { ...bulten, depth: "full" }, uc("bozuk", "tam", "tam")),
  rekabet_taranmis: await sor(kurumKarariGetir, { kurum: "rekabet", karar_id: KARAR_NO, depth: "full", max_tokens: 1000 }, [], "taranmis"),
  rekabet_bozuk: await sor(kurumKarariGetir, { kurum: "rekabet", karar_id: KARAR_NO, depth: "full", max_tokens: 1000 }, [], "bozuk"),
  bulten_baska_numara: await sor(kurumKarariGetir, { ...bulten, depth: "full" }, uc("baska", "tam", "tam")),
  rekabet_baska_numara: await sor(kurumKarariGetir, { kurum: "rekabet", karar_id: KARAR_NO, depth: "full", max_tokens: 1000 }, [], "baska"),
  rekabet_resimli: await sor(kurumKarariGetir, { kurum: "rekabet", karar_id: KARAR_NO, depth: "full", max_tokens: 1000 }),
  rekabet_resimli_konu: await sor(kurumKarariGetir, { kurum: "rekabet", karar_id: KARAR_NO, sorgu: "çimento" }),
});
`;

const esbuild = createRequire(join(gateway, "package.json"))("esbuild");
const cikti = join(resolve(gecici), "uretici.mjs");
await esbuild.build({
  stdin: { contents: KAYNAK, resolveDir: join(gateway, "test"), sourcefile: "kurum-zarflari.ts", loader: "ts" },
  outfile: cikti,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["cloudflare:*", "node:*"],
  absWorkingDir: gateway,
  logLevel: "error",
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
for (const ad of ["log", "error", "warn"]) console[ad] = () => undefined; // kapının günlüğü çıktıya karışmasın
const { zarflar } = await import(pathToFileURL(cikti).href);
process.stdout.write(`${JSON.stringify(await zarflar(), null, 1)}\n`);
