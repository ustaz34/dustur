// Yetenek metinleri (`yetenekler/<ad>/SKILL.md`): ön bilgi, sabit iç yapı ve metnin araçlarla bağı.
//
// Metin elle yazılır, araçlar değişir. Sessizce eskimesin diye her örnek çağrı aracın kendi girdi şemasından geçirilir, ters tırnak içindeki her ad kodda aranır.
// Yetenek hukuki bilgi taşımaz: süre, ceza ve tutar metne yazılmaz, araçtan okunur. Yayımlanan özet ve boy `yeni-protokol.workers.test.ts`tedir. Ağ yok.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, test } from "vitest";
import { parse as yamlCoz } from "yaml";
import type { z } from "zod";

import { araclariKaydet } from "../src/araclar";
import { HesaplaGirdisi } from "../src/araclar/hesapla";
import { KararGetirGirdisi } from "../src/araclar/karar";
import { KarsiTezGirdisi } from "../src/araclar/karsi-tez";
import { KaynakSaglikGirdisi } from "../src/araclar/kaynak-saglik";
import { KurumKarariAraGirdisi, KurumKarariGetirGirdisi } from "../src/araclar/kurum-karari";
import { MevzuatAraGirdisi, MevzuatGetirGirdisi } from "../src/araclar/mevzuat";
import { MevzuatTakipGirdisi } from "../src/araclar/mevzuat-takip";
import { ProjeTakipGirdisi } from "../src/araclar/proje-takip";
import { ResmiGazeteAraGirdisi } from "../src/araclar/resmi-gazete";
import { ResmiVeriGirdisi } from "../src/araclar/resmi-veri";
import { MevzuatTarihceGirdisi } from "../src/araclar/tarihce";
import { TopluSorguGirdisi } from "../src/araclar/toplu-sorgu";
import { SemaTaraGirdisi, UyumKontrolGirdisi } from "../src/araclar/uyum";
import { yetenekGetir, YetenekGetirGirdisi } from "../src/araclar/yetenek";
import { konuIfadeleri } from "../src/arama-ifadesi";
import type { Env } from "../src/env";
import { KararAraGirdisi } from "../src/federasyon";
import { KunyeDogrulaGirdisi } from "../src/kunye-dogrula";
import { manifestler } from "../src/manifestler";
import { KARAR_PAYI } from "../src/toplu/pay";
import { ayristir } from "../src/tr-uri";
import { YETENEKLER } from "../src/yetenekler";
import { cagrilar, DIZGE } from "./yardimci/cagrilar";

type Json = any;

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOZLESME = JSON.parse(readFileSync(join(GATEWAY, "..", "contract", "araclar.json"), "utf-8")) as { araclar: { name: string; inputSchema: { properties: Json } }[] };

const ADLAR = ["hukukcu-gibi-dusun", "dustur-kullanimi", "hukuk-arastirma", "emsal-karar", "atif-denetimi", "karsi-gorus", "sure-hesabi", "yazilim-uyumu", "kvkk-incelemesi", "sozlesme-inceleme", "mevzuat-degisikligi", "proje-aboneligi", "idari-ceza-itiraz", "son-kontrol"];
const BASLIKLAR = ["Ne zaman", "Önce sorun", "Düşünme sırası", "Araç sırası", "Son denetim", "Çıktı"];

/**
 * BİRLEŞTİRMEDE GELECEK (26 Aralık 2026): `mevzuat-degisikligi` bu iki aracı ve bu alanı anar, tanımları başka dallardadır. O dallar birleşince aşağıdaki sınama düşer: liste boşaltılır ve araçların
 * şemaları `SIKI_SEMALAR`a eklenir, böylece örnekler gerçek şemadan geçer. Dallardan biri birleşmezse yetenekteki cümlesi çıkarılır.
 */
const BIRLESTIRMEDE_GELECEK = { araclar: [] as string[], alanlar: [] as string[], ciktilar: [] as string[] };

const SIKI_SEMALAR: Readonly<Record<string, z.ZodType>> = {
  hesapla: HesaplaGirdisi,
  karar_ara: KararAraGirdisi,
  karar_getir: KararGetirGirdisi,
  karsi_tez_tara: KarsiTezGirdisi,
  kaynak_saglik: KaynakSaglikGirdisi,
  kunye_dogrula: KunyeDogrulaGirdisi,
  kurum_karari_ara: KurumKarariAraGirdisi,
  kurum_karari_getir: KurumKarariGetirGirdisi,
  mevzuat_ara: MevzuatAraGirdisi,
  mevzuat_getir: MevzuatGetirGirdisi,
  mevzuat_takip: MevzuatTakipGirdisi,
  mevzuat_tarihce: MevzuatTarihceGirdisi,
  proje_takip: ProjeTakipGirdisi,
  resmi_gazete_ara: ResmiGazeteAraGirdisi,
  resmi_veri: ResmiVeriGirdisi,
  sema_tara: SemaTaraGirdisi,
  toplu_sorgu: TopluSorguGirdisi,
  uyum_kontrol: UyumKontrolGirdisi,
  yetenek_getir: YetenekGetirGirdisi,
};

/** Kapının kaydettiği araçların işleyicileri. Aşağıda yalnız ağa çıkmayanlar çağrılır. */
const ISLEYICILER = new Map<string, (girdi: Json) => Promise<Json>>();
araclariKaydet({ registerTool: (ad: string, _tanim: unknown, isle: (girdi: Json) => Promise<Json>) => ISLEYICILER.set(ad, isle), registerResource: () => undefined } as unknown as McpServer, { env: {} as Env, manifestler });

/** Metnin örnek çağrıları yerine «…» yazılmış hâli. */
const cagrisiz = (metin: string): string => cagrilar(metin).reduce((m, c) => m.replace(c.ham, "…"), metin);

/** Kodun kullandığı adlar: kapının kaynak dosyaları (yorumlar ve yetenek modülü hariç) ile yayımlanan şemalar. */
const KOD_ADLARI: ReadonlySet<string> = (() => {
  const src = join(GATEWAY, "src");
  const dosyalar = readdirSync(src, { recursive: true, encoding: "utf-8" }).filter((d) => d.endsWith(".ts") && !/yetenek|yeni-protokol|yonerge/.test(d));
  const kod = dosyalar.map((d) => readFileSync(join(src, d), "utf-8").replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gmu, ""));
  const semalar = ["contract/araclar.json", "contract/schemas/zarf.schema.json"].map((d) => readFileSync(join(GATEWAY, "..", d), "utf-8"));
  return new Set([...kod, ...semalar].flatMap((m) => m.match(/[a-z0-9_]+/g) ?? []));
})();

test("on dört yetenek bu sıradadır ve her dizin yayımlanır", () => {
  expect(YETENEKLER.map((y) => y.ad)).toEqual(ADLAR);
  expect(readdirSync(join(GATEWAY, "yetenekler")).sort()).toEqual([...ADLAR].sort());
});

test("birleştirmede gelecek araçlar ve alan sözleşmede henüz yoktur (düşerse: listeyi boşaltın, şemalarını ekleyin)", () => {
  expect(SOZLESME.araclar.map((a) => a.name).filter((ad) => BIRLESTIRMEDE_GELECEK.araclar.includes(ad))).toEqual([]);
  expect(SOZLESME.araclar.flatMap((a) => Object.keys(a.inputSchema.properties)).filter((alan) => BIRLESTIRMEDE_GELECEK.alanlar.includes(alan))).toEqual([]);
});

describe.each(YETENEKLER.map((y) => [y.ad, y] as const))("%s", (ad, { aciklama, metin, govde }) => {
  test("ön bilgi yalnız ad ve açıklamadır, dizinle ve dosyayla aynıdır", () => {
    expect(metin).toBe(readFileSync(join(GATEWAY, "yetenekler", ad, "SKILL.md"), "utf-8"));
    expect(metin).not.toContain("\r");
    const [, onBilgi, kalan] = /^---\n([\s\S]*?)\n---\n+([\s\S]*)$/.exec(metin)!;
    expect(yamlCoz(onBilgi!)).toEqual({ name: ad, description: aciklama });
    expect(kalan).toBe(govde);
    expect(ad).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/); // komut adı olur: `/<sunucu>:<ad>`
    expect(aciklama.length).toBeLessThanOrEqual(400);
  });

  test("altı bölüm bu sıradadır; çıktı hukukçu incelemesinden geçmediğini söyler, denetim atıfları doğrulatır", () => {
    expect([...govde.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual(BASLIKLAR);
    const bolum = Object.fromEntries(govde.split(/^## /m).slice(1).map((b) => [b.slice(0, b.indexOf("\n")), b]));
    expect(bolum["Çıktı"]).toContain("hukukçu incelemesinden geçmedi");
    expect(bolum["Son denetim"]).toContain("kunye_dogrula");
    for (const b of ["Düşünme sırası", "Çıktı"]) expect(bolum[b], b).toMatch(/^1\. /m);
  });

  test("her örnek çağrı aracın girdi şemasından geçer, her `tr://` adresi çözülür", () => {
    const hepsi = cagrilar(govde);
    expect(hepsi.length).toBeGreaterThan(2);
    for (const { ad: arac, ham, girdi } of hepsi) {
      if (BIRLESTIRMEDE_GELECEK.araclar.includes(arac)) continue;
      const bilinen = Object.fromEntries(Object.entries(girdi).filter(([alan]) => !BIRLESTIRMEDE_GELECEK.alanlar.includes(alan)));
      expect(SIKI_SEMALAR[arac], `${ham}: bilinmeyen araç`).toBeDefined();
      const sonuc = SIKI_SEMALAR[arac]!.safeParse(bilinen);
      expect(sonuc.success, `${ham}: ${sonuc.success ? "" : sonuc.error.message}`).toBe(true);
      for (const adres of ham.match(/tr:\/\/[^"]+/g) ?? []) expect(ayristir(adres), adres).not.toBeNull();
    }
  });

  // Şemadan geçen örnek yine de sonuçsuz kalabilir (süre, kanununu ya da tebliğ biçimini ister): `hesapla` örnekleri gün verir.
  test("ağa çıkmayan örnekler sonuç verir", async () => {
    for (const { ad: arac, ham, girdi } of cagrilar(govde).filter((c) => ["hesapla", "uyum_kontrol", "sema_tara"].includes(c.ad))) {
      const yanit = await ISLEYICILER.get(arac)!(girdi);
      expect(yanit.isError ?? false, `${ham}: ${yanit.content[0].text.slice(0, 300)}`).toBe(false);
      const { durum, sonuclar } = JSON.parse(yanit.content[0].text);
      expect(durum, ham).toBe("sonuc_var");
      if (arac === "hesapla" && girdi.sure !== "listede_yok") expect(sonuclar[0].durum, `${ham}: ${JSON.stringify(sonuclar[0]).slice(0, 500)}`).toMatch(/^(?:tek|iki)_tarih$/);
    }
  });

  test("ters tırnaktaki ve alt çizgili her ad gerçektir", () => {
    const kalan = cagrisiz(govde);
    const tirnakli = [...kalan.matchAll(/`([^`]+)`/g)].map((m) => m[1]!).filter((s) => !["…", "[…]"].includes(s));
    const altCizgili = kalan.replace(DIZGE, "").match(/[a-z0-9]+(?:_[a-z0-9]+)+/g) ?? [];
    const bilinen = (s: string): boolean => KOD_ADLARI.has(s) || ADLAR.includes(s) || Object.values(BIRLESTIRMEDE_GELECEK).flat().includes(s);
    expect([...tirnakli, ...altCizgili].filter((s) => !bilinen(s))).toEqual([]);
  });

  // Ezberden yazılan süre ya da tutar, kanun değişince yanlış olur ve ajan onu araçtan okumaz.
  test("süre, ceza ve tutar yazılmaz; üstün güvence verilmez", () => {
    const kalan = cagrisiz(govde);
    expect(kalan.match(/(?:\d+|\b(?:iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|altmış|doksan|yüz)(?:\s+(?:beş|dört))?)\s*(?:iş\s+|takvim\s+)?(?:gün|hafta|ay|yıl|saat|TL|lira)(?![\p{L}])|%\s*\d|\d\s*%/giu) ?? []).toEqual([]);
    expect(kalan).not.toMatch(/(?:TBK|TMK|HMK|CMK|TCK|KVKK|TTK)(?:\s|')*m(?:\.|adde)\s*\d/u); // örnek çağrıların dışında madde numarası yok
    expect(kalan).not.toMatch(/garanti|yüzde yüz|hukukçu onaylı/iu);
  });
});

test("yöntem yeteneği öbürlerinin hepsine yönlendirir", () => {
  const { govde } = YETENEKLER[0]!;
  for (const ad of ADLAR.slice(1)) expect(govde, ad).toContain(`\`${ad}\``);
});

test("kullanım yeteneği öbürlerinin hepsine yollar, bakılamayanı boş sonuçtan ayırır, sınırları söyler", () => {
  const { govde, aciklama } = YETENEKLER.find((y) => y.ad === "dustur-kullanimi")!;
  for (const ad of ADLAR.filter((a) => a !== "dustur-kullanimi")) expect(govde, ad).toContain(`\`${ad}\``);
  for (const c of [
    "boş sonuç yokluk kanıtı değildir",
    "`kaynak_erisilemedi`: bakılamadı, var mı yok mu bilinmiyor",
    "yanıt hukuki görüş değildir",
    "yazılmazsa yalnız Yargıtay ve Danıştay'a bakar",
    "Araç atfın varlığına bakar",
    // Koşut alt ajanlar (canlı, 28 Aralık 2026): karar sınırı ortaktır, arşiv konu aramasında canlının yerini tutmaz.
    "dakikada yaklaşık üç istek, birikmişse en çok beş",
    "Bu işi tek ajana verin ya da ajanlara sırayla yaptırın",
    "Bir çağrıda en çok üç canlı karar isteği gider",
    "Arşiv, konu aramasında canlının yerine geçmez",
    "Yarım kalan arama «karar yok» diye yazılmaz",
  ])
    expect(govde).toContain(c);
  // Çizelgedeki «ilk araç», planın «Araç sırası»ndaki ilk çağrının aracıdır. Çizelgede olmayan tek plan `son-kontrol`dür: iş değil, teslim adımıdır.
  const satirlar = govde.split("\n").filter((s) => s.startsWith("| ") && s.includes("`")).map((s) => ({ plan: /\| `([a-z-]+)` \|/.exec(s)?.[1], arac: cagrilar(s)[0]?.ad }));
  expect(satirlar.map((s) => s.plan).sort()).toEqual(ADLAR.filter((a) => !["dustur-kullanimi", "son-kontrol"].includes(a)).sort());
  for (const { plan, arac } of satirlar) expect(arac, plan).toBe(cagrilar(YETENEKLER.find((y) => y.ad === plan)!.govde.split("## Araç sırası")[1]!)[0]!.ad);
  for (const c of ["neler yapabilirsin", "Düstur nasıl kullanılır", "Belli bir hukuk işi varsa bunu değil, o işin planını açın"]) expect(aciklama).toContain(c);
});

test("kullanım yeteneğinin yazdığı sınırlar manifestteki ve toplu çağrıdaki sayılardır", () => {
  const { kapasite, dolum_sn, islemler } = manifestler.kaynaklar.bedesten.hiz.jeton;
  expect([kapasite, Math.round(60 / dolum_sn), islemler, KARAR_PAYI]).toEqual([5, 3, ["ara", "getir"], 3]);
});

test("emsal planı tek söz öbeğiyle başlatır, az sonuçta sözcük azaltır, alt düzeylere bakmadan «karar yok» dedirtmez", () => {
  const { govde } = YETENEKLER.find((y) => y.ad === "emsal-karar")!;
  for (const c of ["Önce tek söz öbeğiyle arayın, çok karar gelirse sözcük ekleyip daraltın", "Az karar çıkarsa sözcük azaltın, sonra istinaf ve ilk dereceye bakın", "İkisi de yapılmadan «karar yok» demeyin"]) expect(govde).toContain(c);
  expect(cagrilar(govde).filter((c) => c.ad === "karar_ara").map((c) => c.girdi["mahkeme_duzeyi"]).filter(Boolean)).toEqual([["istinaf", "ilk_derece"]]);
});

// Karar sınırı bütün oturumlarda ortaktır (28 Aralık 2026): numarası bilinen karar arşivden istenir. `nereden` yazılmazsa arşivle birlikte canlıya da gidilir, pay yine harcanır.
test.each(["emsal-karar", "hukuk-arastirma", "dustur-kullanimi"])("%s: numarası bilinen kararı daire sormadan arşivden istetir, karar işini koşut dağıttırmaz", (ad) => {
  const { govde } = YETENEKLER.find((y) => y.ad === ad)!;
  const numarali = cagrilar(govde).filter((c) => c.ad === "karar_ara" && c.girdi["esas_no"] !== undefined);
  expect(numarali.map((c) => c.girdi)).toEqual([{ esas_no: "2020/1234", nereden: "arsiv" }]);
  for (const c of ["ortak karar sınırından harcamaz", "Daire bilinmese de olur", "Aynı numara birçok dairede bulunabilir: karar numarasını ya da tarihini künyeden eşleştirin", "Orada yoksa nereden yazmadan yineleyin"]) expect(govde).toContain(c);
  expect(govde).toMatch(/Karar işini aynı anda birden çok alt ajana dağıtmayın|Bu işi tek ajana verin ya da ajanlara sırayla yaptırın/);
});

test("örnek karar aramalarının konusu tırnaklı ya da + işaretlidir: işaretsiz konu iki istek harcayabilir", () => {
  const konular = YETENEKLER.flatMap((y) => cagrilar(y.govde).filter((c) => c.ad === "karar_ara" && c.girdi["metin"] !== undefined).map((c) => String(c.girdi["metin"])));
  expect(konular.length).toBeGreaterThan(8);
  expect(konular.filter((k) => konuIfadeleri(k) !== null || !/["+]/.test(k))).toEqual([]);
  for (const ad of ["emsal-karar", "dustur-kullanimi"]) expect(YETENEKLER.find((y) => y.ad === ad)!.govde).toContain("işaretsiz konu iki istek harcayabilir");
});

test("KVKK incelemesi GDPR'ı ezberden yazdırmaz, metnini okutur", () => {
  const { govde } = YETENEKLER.find((y) => y.ad === "kvkk-incelemesi")!;
  expect(cagrilar(govde).find((c) => c.ad === "resmi_veri")?.girdi).toEqual({ kaynak: "cellar", kimlik: "cellar:32016R0679", sorgu: "Article 17" });
  expect(govde).toContain("Türkiye'de kendiliğinden bağlayıcı değildir");
  expect(govde).toContain("mal ya da hizmet sunuyorsa uygulanıp uygulanmadığını Article 3'ten okuyun");
});

test("proje aboneliği kendiliğinden kurulur, dışarıya dokunan her iş evet ister; tek iletide sorar", () => {
  const { govde, aciklama } = YETENEKLER.find((y) => y.ad === "proje-aboneligi")!;
  expect(aciklama).toContain("istenmeden");
  const satir = (bas: string): string => govde.split("\n").find((s) => s.startsWith(bas))!;
  expect(satir("- **Sormadan yapın:**")).toMatch(/\.gitignore satırı.*abonelik\.json \(çalışılan dizin varsa fikir aşamasında da\).*`esitle`.*commit etmeden/);
  for (const c of ["depoya iş dosyası", "depo değişkeni", "`depo_ekle`", "`adres_ekle`", "commit, push", "talimat dosyasına satır", "`kaldir`"]) expect(satir("- **Yalnız kullanıcının evetiyle:**"), c).toContain(c);
  for (const c of [
    "Salt görsel ya da iç yapı işinde açmayın",
    "«Bu projede mevzuat aboneliği istenmiyor.» yazıyorsa ya da kullanıcı «abone olma» dediyse istenmeden abone olmayın, konuyu yeniden açmayın",
    "bu satırı eklemek için evet isteyin",
    "ÖNCE .gitignore dosyasına docs/hukuk/abonelik.yerel.json satırını ekleyin, SONRA",
    "Dosya varsa liste her zaman dosyadan alınır",
    "yanıttaki `cikan` satırlarından kullanıcının çıkarmadığı varsa geri ekleyip yeniden yollayın",
    "TEK iletide, en çok dört soru",
    "Bu liste örnektir, kapsam değildir",
    "«varsayım: …»",
    "Satır kalmadıysa abone olmayın, bunu söyleyin",
    "`esitle` listenin tamamını değiştirir",
    "sessiz abonelik olmaz",
    "TEK soru iletisi",
    "Yanıt gelmezse yalnız burası geçerlidir",
    "geri alınamadığını söyleyip evet alın",
  ])
    expect(govde, c).toContain(c);
  // Kurulum komutunun sırası (tasarım 2026-12-27 etkileşimli bağlama §7): önce gösterir, sonra yapar; kaldırırken önce projedeki dosyalar gider.
  const sirali = (s: string, l: string[]) => expect(l.map((x) => s.indexOf(x)).every((y, i, a) => y >= 0 && (i === 0 || y > a[i - 1]!)), s).toBe(true);
  sirali(satir("- **GitHub"), ["git clone --depth 1 https://github.com/ustaz34/dustur", "bagla.mjs bilgi", 'islem:"depo_ekle"', "bagla.mjs kur (", "bagla.mjs kur --adres HEDEF_KITLE --evet", "commit ve push", "bagla.mjs dene"]);
  sirali(satir("- **Kaldırma"), ["evet alın", "bagla.mjs kaldir (", "bagla.mjs kaldir --evet", "commit ve push", 'islem:"kaldir"', "«Oturum başında proje_takip yeni…» satırını da evetle çıkarın"]);
});

test("proje aboneliği sınırlarını söyler, sınama yanıtını anlatır, kurulumu denemeyle bitirir", () => {
  const { govde } = YETENEKLER.find((y) => y.ad === "proje-aboneligi")!;
  for (const c of [
    "Kurallar bütün hukuku kapsamaz",
    "o kanuna dayanan bir yönetmeliğin değişikliğini her zaman yakalamaz",
    "haber aynı gün hedeflidir, dakikasında değil; haber ne yapılacağını söylemez",
    "Kaynakta bulamadığınızı eklemeyin",
    "uç kimliği + nokta + mesajdaki `deger` metninin SHA-256 özetidir, base64 yazılır. Uç kimliği mesajda gelmez.",
    "listeyi ana dala alın, iş yeniler",
    "tools/proje-takip/README.md",
    "MEVZUAT_NABIZ=kapali",
    "Adres doğrulanınca son 30 günün haberleri de gönderilir",
  ])
    expect(govde).toContain(c);
  // Sıra: kayıt var mı, öneri, eşitleme, kanallar, deneme. Depo eşitlemeden önce eklenirse `esitle` reddedilir.
  expect(cagrilar(govde).filter((c) => c.ad === "proje_takip").map((c) => c.girdi["islem"])).toEqual(["durum", "oner", "esitle", "depo_ekle", "adres_ekle", "dene", "yeni", "kaldir"]);
});

test("mevzuat değişikliği Resmî Gazete metnini siteye göndermeden, kalemin adresiyle ve bölüm bölüm okutur", () => {
  const { govde } = YETENEKLER.find((y) => y.ad === "mevzuat-degisikligi")!;
  const satir = govde.split("\n").find((s) => s.includes("Fihrist yalnız başlık verir"))!;
  expect(satir).toMatch(/`tr_uri`.*`sonraki_bolum`/);
  expect(satir).not.toContain("metin `resmi_link` üzerinden okunur");
  const adresler = satir.match(/tr:\/\/[^\s"`),]+/g) ?? [];
  expect(adresler.map((a) => ayristir(a)?.tur)).toEqual(["rg"]);
  });

test("KVKK planları, katalogda olmayan VERBİS kaydına ayrıca baktırır", () => {
  for (const ad of ["yazilim-uyumu", "kvkk-incelemesi"]) {
    const { govde } = YETENEKLER.find((y) => y.ad === ad)!;
    expect(govde.split("\n").filter((s) => s.includes("VERBİS")), ad).toHaveLength(1);
    expect(cagrilar(govde).filter((c) => c.ad === "mevzuat_getir").map((c) => c.girdi["tr_uri"]), ad).toContain("tr://kanun/6698/m16");
  }
});

describe("yetenek_getir", () => {
  const metni = async (girdi: Json): Promise<string> => ((await yetenekGetir(girdi, undefined)).content[0] as { text: string }).text;

  test("ad yazılmazsa hepsinin adı ve ne zaman kullanılacağı döner", async () => {
    expect(await metni({})).toBe(YETENEKLER.map((y) => `- ${y.ad}: ${y.aciklama}`).join("\n"));
  });

  test("adla istenen yetenek ön bilgisiz ve eksiksiz döner", async () => {
    for (const y of YETENEKLER) expect(await metni({ ad: y.ad })).toBe(y.metin.slice(y.metin.indexOf("\n---\n") + 5).trimStart());
  });

  test("bilinmeyen ad ve fazla alan reddedilir", async () => {
    for (const girdi of [{ ad: "emsal" }, { isim: "emsal-karar" }]) expect((await yetenekGetir(girdi, undefined)).isError, JSON.stringify(girdi)).toBe(true);
  });
});
