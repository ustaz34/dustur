// Araçların ortak parçaları (Task 15): araç sonucu kurma, hata eşleme, araç kaydı, zarf kurma ve derinlik uygulama.
//
// --- Girdi doğrulaması ---------------------------------------------------------------------------------------------------
// Her araç girdisini KENDİ strict zod şemasıyla doğrular (`girdiDogrula`: Türkçe, değer yansıtmaz). MCP SDK'sına ise `aracKaydet` aynı şemadan
// türetilmiş bir "geçiş" şeması verir: alanlar `z.unknown()` + `.meta(<JSON Schema>)` olur. Böylece (1) istemciye giden JSON Schema gerçek şemayla
// birebir aynıdır (tür, sınırlar, açıklamalar, `required`), (2) SDK'nın İngilizce doğrulama iletisi hiç görünmez, (3) bilinmeyen alanlar SDK
// tarafından sessizce SİLİNMEZ (`z.looseObject`): bizim strict şemamız bunları `bilinmeyen alan: <ad>` diye reddeder. Yanlış yazılmış bir süzgeç
// adının (örn. `tarih_baslangic`) sessizce yok sayılması, projenin "sessizce yok sayılan filtre" yasağına aykırı olurdu.
// Geçiş şemasında HER alan isteğe bağlıdır; zorunlu alanlar yalnız yayımlanan JSON Schema'da `required` olarak (`.meta`) bildirilir. Böylece eksik zorunlu alan da
// SDK'nın İngilizce iletisiyle değil, bizim strict şemamızın Türkçe iletisiyle (`Geçersiz girdi: …`) reddedilir.
//
// --- Hata eşlemesi -------------------------------------------------------------------------------------------------------
// `GirdiHatasi` ve `DerinlikHatasi` (4 kod) → `isError` + kısa Türkçe ileti (alan adı var, değer yok). Beklenmeyen her istisna → sabit ileti;
// günlüğe yalnız `{zaman, olay:"arac_hatasi", islem}` yazılır (ileti, yığın, girdi ve sorgu asla). Kaynak sorunları hata DEĞİL zarftır.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { DerinlikHatasi, derinlikUygula, type Derinlik, type DerinlikHatasiKodu, type MaddeSecimi } from "../derinlik";
import { GirdiHatasi } from "../federasyon";
import { sunulanKunye } from "../govde-resim";
import { istanbulZamani, type Belge, type KaynakSonucu, type Sebep, type Sonuc } from "../tipler";
import { ajanIpucu, KAYNAKLAR_ARASI_TEKRAR_NOTU, zarflariBirlestir, Zarf, type BelgeGorunumu, type KapsamNotuDegeri, type Sayfalama } from "../zarf";

export const ANOTASYONLAR = { readOnlyHint: true, idempotentHint: true, openWorldHint: true } as const;

export const benzersiz = <T>(liste: Iterable<T>): T[] => [...new Set(liste)];

// --- araç sonucu ----------------------------------------------------------------------------------------------------------

export function aracHatasi(mesaj: string): CallToolResult {
  return { content: [{ type: "text", text: mesaj }], isError: true };
}

/** Yanıt boyut hedefi (bayt; zarfın JSON'u, tek kopya). Gerekçesi `uyum.ts` başındadır ("Yanıt boyutu"). */
export const YANIT_BAYT_HEDEFI = 24 * 1024;
/** JSON'un UTF-8 bayt sayısı (yanıt hedefi bayt cinsindendir; Türkçe harfler 2 bayttır). */
export const jsonBayt = (deger: unknown): number => new TextEncoder().encode(JSON.stringify(deger)).length;

/** Zarf araç sonucudur: içerik JSON metin, `structuredContent` aynı nesne. */
export function zarfSonucu(zarf: Zarf): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(zarf) }], structuredContent: zarf };
}

const DERINLIK_MESAJLARI: Readonly<Record<DerinlikHatasiKodu, string>> = {
  max_tokens_gecersiz: "max_tokens: 1 ile 20000 arasında bir tamsayı olmalı",
  devam_imleci_gecersiz: "devam_imleci: geçersiz ya da bozuk; önceki yanıttaki devam_imleci değeri olduğu gibi verilmeli",
  devam_imleci_baska_belge: "devam_imleci: bu belgeye ait değil; imleci üreten çağrıdaki kimlik/tr_uri (ve madde) ile birlikte kullanılmalı",
  devam_imleci_baska_istek: "devam_imleci: farklı bir depth, sorgu, atıf listesi ya da eski sürümle üretilmiş; aynı depth ve sorgu ile devam edilmeli, olmuyorsa imleçsiz yeniden istenmeli",
};

const SORUN_AZAMI = 5;

/**
 * İstisnayı araç hatasına çevirir. `GirdiHatasi`/`DerinlikHatasi` bilinen girdi hatalarıdır; geri kalan her şey beklenmeyendir
 * (sabit ileti, ayrıntı günlüğe de yazılmaz).
 */
export function hataSonucu(hata: unknown, arac: string): CallToolResult {
  if (hata instanceof GirdiHatasi) return aracHatasi(`Geçersiz girdi: ${hata.sorunlar.slice(0, SORUN_AZAMI).join("; ")}`);
  if (hata instanceof DerinlikHatasi) return aracHatasi(`Geçersiz girdi: ${DERINLIK_MESAJLARI[hata.kod] ?? "devam_imleci ya da max_tokens geçersiz"}`);
  try {
    console.error(JSON.stringify({ zaman: istanbulZamani(), olay: "arac_hatasi", islem: arac }));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
  return aracHatasi("Beklenmeyen hata: istek işlenemedi. Biraz sonra yeniden deneyin.");
}

/** Araç işlevini sarar: işlev hiçbir zaman istisna fırlatmaz, hepsi `isError` sonucuna çevrilir. */
export function guvenli<C>(arac: string, islev: (girdi: unknown, ctx: C) => Promise<CallToolResult>): (girdi: unknown, ctx: C) => Promise<CallToolResult> {
  return async (girdi, ctx) => {
    try {
      return await islev(girdi, ctx);
    } catch (hata) {
      return hataSonucu(hata, arac);
    }
  };
}

// --- araç kaydı -----------------------------------------------------------------------------------------------------------

/** `alanAciklamalari`: JSON Schema'daki alan açıklamalarını (şemada `.describe` yoksa ya da değiştirilecekse) üzerine yazar; doğrulamayı etkilemez. */
export type AracTanimi = {
  title: string;
  description: string;
  sema: z.ZodObject;
  /** Varsayılan (`ANOTASYONLAR`) salt okunurdur; kayıt tutan araç kendininkini verir. */
  anotasyonlar?: Readonly<Record<string, boolean>>;
  alanAciklamalari?: Readonly<Record<string, string>>;
  /**
   * Yayımlanan JSON Schema'nın en üst düzeyine EKLENEN anahtarlar (zod'un ifade edemediği nesne düzeyi kısıtlar, ör. "şu alanlardan en az biri"). Yalnız yayımlanan şemayı
   * etkiler; girdiyi yine zod şeması doğrular. Claude API araç şemalarının en üst düzeyinde `anyOf`/`oneOf`/`allOf` kabul etmediği bilindiğinden bu anahtarlar `not` gibi
   * başka bir yapıyla yazılmalıdır.
   */
  jsonSemaEki?: Readonly<Record<string, unknown>>;
};

/**
 * Yayımlanan şemada bundan çok üyeli bir `enum`, üyelerin hepsi aynı uzunlukta büyük harfli koddan (ISO 3166-1 alpha-2 ülke kodu gibi) oluşuyorsa `pattern`e çevrilir:
 * model karar için 249 kodluk listeye ihtiyaç duymaz ve her araç çağrısında istemci bağlamına yüklenmesi pahalıdır (iki araçta dört kez ≈ 5 KB). Geçerli üye kümesi
 * sunucuda (zod) doğrulanır; geçersiz kod "Geçersiz girdi" ile reddedilir.
 */
export const BUYUK_ENUM_ESIGI = 40;
function buyukEnumuKalibaCevir(js: Record<string, unknown>): void {
  const uyeler = js["enum"];
  if (!Array.isArray(uyeler) || uyeler.length <= BUYUK_ENUM_ESIGI) return;
  const uzunluk = typeof uyeler[0] === "string" ? uyeler[0].length : 0;
  if (uzunluk === 0 || !uyeler.every((u) => typeof u === "string" && u.length === uzunluk && /^[A-Z]+$/.test(u))) return;
  delete js["enum"];
  js["type"] = "string";
  js["pattern"] = `^[A-Z]{${uzunluk}}$`;
}

/** Sabit tanımların şeması bir kez kurulur: MCP 2026-07-28 yolunda araçlar her istekte yeniden kaydedilir (`index.ts` `yeniYol`). */
const semalar = new WeakMap<AracTanimi, z.ZodType>();

/** Gerçek şemadan SDK'ya verilecek geçiş şeması (bkz. dosya başı). */
function sdkSemasi(tanim: AracTanimi): z.ZodType {
  const hazir = semalar.get(tanim);
  if (hazir !== undefined) return hazir;
  const alanlar: Record<string, z.ZodType> = {};
  const zorunlu: string[] = [];
  for (const [ad, alan] of Object.entries(tanim.sema.shape)) {
    const tur = alan as z.ZodType;
    const js = z.toJSONSchema(tur, {
      target: "draft-7",
      io: "input",
      unrepresentable: "any",
      override: (ctx) => buyukEnumuKalibaCevir(ctx.jsonSchema as Record<string, unknown>),
    }) as Record<string, unknown>;
    delete js["$schema"];
    const aciklama = tanim.alanAciklamalari?.[ad];
    if (aciklama !== undefined) js["description"] = aciklama;
    if (!tur.safeParse(undefined).success) zorunlu.push(ad);
    alanlar[ad] = z.unknown().meta(js).optional();
  }
  const sema = z.looseObject(alanlar).meta({ additionalProperties: false, ...(zorunlu.length === 0 ? {} : { required: zorunlu }), ...tanim.jsonSemaEki });
  semalar.set(tanim, sema);
  return sema;
}

export function aracKaydet(server: McpServer, ad: string, tanim: AracTanimi, islev: (girdi: unknown) => Promise<CallToolResult>): void {
  server.registerTool(
    ad,
    { title: tanim.title, description: tanim.description, inputSchema: sdkSemasi(tanim), annotations: { title: tanim.title, ...(tanim.anotasyonlar ?? ANOTASYONLAR) } },
    async (girdi) => islev(girdi),
  );
}

// --- ortak girdi alanları -------------------------------------------------------------------------------------------------

export const DERINLIKLER = ["skeleton", "extract", "full"] as const;
export const MAX_TOKEN_AZAMI = 20_000;
/** `sorgu`, `metin`, `ifade`: en çok 250 karakter (Yargıtay ve AYM adaptörleri 250'de reddeder). */
export const METIN_AZAMI = 250;

/** `karar_getir` ve `mevzuat_getir` ortak alanları (kademeli okuma, spec §6.4). */
export const DerinlikAlanlari = {
  depth: z
    .enum(DERINLIKLER)
    .optional()
    .describe(
      "Okuma derinliği; genellikle yazmaya gerek yoktur. Yazılmazsa: tek madde istendiyse full, sorgu varsa extract, ikisi de yoksa skeleton. " +
        "skeleton: künye, kararda hüküm özeti, içindekiler (~150 token). extract: sorguyla ilgili bölümler (kanunda maddeler, kararda paragraflar; en çok 2.100 karakter). full: metnin tamamı.",
    ),
  sorgu: z.string().max(METIN_AZAMI).optional().describe('Belgenin içinde aranacak konu, örn. "kira bedelinin tespiti" (en çok 250 karakter). depth yazılmadıysa yalnız ilgili bölümler döner (extract); full ve skeleton sorguyu kullanmaz.'),
  max_tokens: z
    .number()
    .int()
    .min(1)
    .max(MAX_TOKEN_AZAMI)
    .optional()
    .describe("Yanıtın en çok kaç token olacağı (1–20000). Metin kesilirse yanıttaki devam_imleci ile devam edilir."),
  devam_imleci: z
    .string()
    .min(1)
    .max(512)
    .optional()
    .describe("Önceki yanıttaki devam_imleci değeri (aynı kimlik/tr_uri, depth ve sorgu ile verilmeli)."),
};

/** `depth` yazılmadıysa: tek madde istendiyse metnin kendisi, `sorgu` varsa ilgili bölümler, ikisi de yoksa özet. İmleçle devam ederken de aynı kural aynı derinliği verir. */
export const derinlikSec = (g: { depth?: Derinlik | undefined; sorgu?: string | undefined }, tekMadde = false): Derinlik =>
  g.depth ?? (tekMadde ? "full" : (g.sorgu ?? "").trim() === "" ? "skeleton" : "extract");

/** Yalnız iskelet döndüyse yazılır (`BelgeCiktisi.iskelet`). */
export const TAM_METIN_IPUCU = 'ipucu: yalnız künye ve özet döndü; metin için aranan konuyu sorgu ile, mevzuatta maddeyi madde ile isteyin ya da depth="full" yazın';

// --- zarf kurma -----------------------------------------------------------------------------------------------------------

export type KaynakDurumuGirdisi = { kaynak: string; durum: "tamam" | "erisilemedi"; sebep?: Sebep | null; toplam?: number | null };

export type ZarfGirdisi = {
  durum: Zarf["durum"];
  sebep?: Sebep | null;
  uyari?: readonly string[];
  kaynaklarDurumu: readonly KaynakDurumuGirdisi[];
  sorgu: Record<string, unknown>;
  notlar?: readonly string[];
  maddeler?: readonly string[] | null;
  toplam: number | null;
  kapsamNotu?: KapsamNotuDegeri | null;
  sonuclar?: readonly Sonuc[];
  belgeler?: readonly BelgeGorunumu[];
  /** Uyarı adı olmayan, yalnız notta söylenen bir bilgi ihtiyat gerektiriyor (iptal bildiren dipnot): ipucu `auto_proceed` olamaz. */
  ihtiyat?: boolean;
  simdi: number;
};

/** Zarfı kurar: `kaynak` kaynaklar_durumu'ndan, `agent_action_hint` `ajanIpucu`dan (ve `ihtiyat`tan) gelir ve zarf şemaya karşı doğrulanır (geçmezse istisna). */
export function zarfKur(g: ZarfGirdisi): Zarf {
  const kaynaklarDurumu = g.kaynaklarDurumu.map((k) => ({ kaynak: k.kaynak, durum: k.durum, sebep: k.sebep ?? null, toplam: k.toplam ?? null }));
  const uyari = benzersiz(g.uyari ?? []);
  const kapsamNotu = g.kapsamNotu ?? null;
  const durum = g.durum;
  const ipucu = ajanIpucu({ durum, uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: kapsamNotu });
  return Zarf.parse({
    durum,
    sebep: durum === "kaynak_erisilemedi" ? (g.sebep ?? null) : null,
    uyari,
    kaynak: benzersiz(kaynaklarDurumu.map((k) => k.kaynak)).join(","),
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu: g.sorgu,
    sorgu_yorumu: { terimler: null, maddeler: g.maddeler == null ? null : [...g.maddeler], notlar: benzersiz(g.notlar ?? []) },
    toplam: g.toplam,
    kapsam_notu: kapsamNotu,
    sonuclar: g.sonuclar ?? [],
    belgeler: g.belgeler ?? [],
    agent_action_hint: g.ihtiyat === true && ipucu === "auto_proceed" ? "proceed_with_caveat" : ipucu,
    olcum_zamani: istanbulZamani(g.simdi),
  });
}

/** Bu sürümde bağlı olmayan kaynak (Aşama 2 türleri, `uyusmazlik` …): `kaynak_erisilemedi(kaynak_aktif_degil)`; içerik yok. */
export function aktifDegilZarfi(g: { kaynak: string; sorgu: Record<string, unknown>; notlar?: readonly string[]; simdi: number }): Zarf {
  return zarfKur({
    durum: "kaynak_erisilemedi",
    sebep: "kaynak_aktif_degil",
    kaynaklarDurumu: [{ kaynak: g.kaynak, durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }],
    sorgu: g.sorgu,
    ...(g.notlar === undefined ? {} : { notlar: g.notlar }),
    toplam: null,
    simdi: g.simdi,
  });
}

// --- parça değerlendirmesi --------------------------------------------------------------------------------------------------

/**
 * Zincir adımının tek parçasının değerlendirmesi. Kural `zarflariBirlestir`le AYNIDIR (tek kural kaynağı): öğe vermeyen başarılı parça yokluğun kanıtı
 * sayılmaz; `toplam > 0`, `sonuc_tavani_kesildi`, `istemci_tarafi_suzme`, kovada yakın engel ve bozuk kanarya `hata` olur.
 *   - `dolu`: en az bir öğe var. `bos`: öğe yok VE yokluğu çürüten bir işaret yok (kanıtlı boş). `hata`: başarısız ya da kanıtsız boş.
 * `uyarilar` parçanın kendi uyarıları (+ bozuk kanaryada `ayristirma_kaymasi_olasi`); `notlar` hata ayrıntılarıdır (`ayrinti.<kaynak>: …`, `toplam.<kaynak>: …`).
 */
export type ParcaKarari =
  | { tur: "dolu" | "bos"; uyarilar: string[]; notlar: string[] }
  | { tur: "hata"; sebep: Sebep; ayrinti?: string; uyarilar: string[]; notlar: string[] };

export function parcaKarari(
  parca: KaynakSonucu,
  engeller: Readonly<Record<string, string | undefined>>,
  bozukKanaryalar: ReadonlySet<string>,
  simdi: number,
  sayfalama?: Sayfalama,
): ParcaKarari {
  const z = zarflariBirlestir([parca], engeller, bozukKanaryalar, { simdi, ...(sayfalama === undefined ? {} : { sayfalama: [sayfalama] }) });
  const uyarilar = [...z.uyari];
  const notlar = z.sorgu_yorumu.notlar.filter((n) => n !== KAYNAKLAR_ARASI_TEKRAR_NOTU);
  if (z.durum === "sonuc_var") return { tur: "dolu", uyarilar, notlar };
  if (z.durum === "sonuc_yok") return { tur: "bos", uyarilar, notlar };
  const onek = `ayrinti.${parca.kaynak}: `;
  const ayrinti = notlar.find((n) => n.startsWith(onek))?.slice(onek.length);
  return { tur: "hata", sebep: z.sebep ?? "ayristirma", ...(ayrinti === undefined ? {} : { ayrinti }), uyarilar, notlar };
}

// --- derinlik -------------------------------------------------------------------------------------------------------------

/**
 * `atiflar`: skeleton özetindeki "Atıflar" satırının girdileri (`atifMetni` çıktıları); yalnız skeleton (ve skeleton'a düşen extract) kullanır.
 * İşlev (tembel sağlayıcı) verilirse yalnız atıflar çıktıya girecekse çağrılır (bkz. `DerinlikSecenekleri.atiflar`).
 */
export type DerinlikIstegi = {
  depth: Derinlik;
  sorgu?: string | undefined;
  max_tokens?: number | undefined;
  devam_imleci?: string | undefined;
  atiflar?: string[] | (() => string[]) | undefined;
  /** Görünümün (künyesi ve metni) JSON'unun en çok boyu: `FederasyonBaglami.gorunumAzami`. */
  json_azami?: number | undefined;
};

/** Görünümde künye ve metin dışındaki alanların (imleç, tür, token sayısı) JSON'daki payı ve künyesi uzun belgenin metnine yine de kalacak en az yer. */
const GORUNUM_PAYI = 300;
const GORUNUM_METNI_ASGARI = 500;

/** `iskelet`: dönen metin künye ve özettir (`skeleton` ya da sorgusu eşleşmeyen `extract`). */
export type BelgeCiktisi = { gorunum: BelgeGorunumu; uyarilar: string[]; iskelet: boolean; secim: MaddeSecimi };

/**
 * `belge`yi istenen derinlikte `BelgeGorunumu`ne çevirir. Gövdesi resim olan belgenin künyesi `tamlik: "kismi"` taşır (`sunulanKunye`). Çıktı metni asla boş değildir: imleç belgenin tam sonunu gösterirse (okunacak bir şey
 * kalmadı) girdi hatası verilir. `DerinlikHatasi` olduğu gibi yayılır (`hataSonucu` Türkçe ileti üretir).
 */
export function belgeGorunumu(belge: Belge, rol: BelgeGorunumu["rol"], istek: DerinlikIstegi): BelgeCiktisi {
  const kunye = sunulanKunye(belge);
  const sonuc = derinlikUygula(belge, istek.depth, {
    gerekce: rol === "gerekce",
    ...(istek.sorgu === undefined ? {} : { sorgu: istek.sorgu }),
    ...(istek.max_tokens === undefined ? {} : { max_tokens: istek.max_tokens }),
    ...(istek.devam_imleci === undefined ? {} : { devam_imleci: istek.devam_imleci }),
    ...(istek.atiflar === undefined ? {} : { atiflar: istek.atiflar }),
    ...(istek.json_azami === undefined ? {} : { json_azami: Math.max(GORUNUM_METNI_ASGARI, istek.json_azami - JSON.stringify(kunye).length - GORUNUM_PAYI) }),
  });
  if (sonuc.metin.trim() === "") throw new GirdiHatasi(["devam_imleci: belgenin sonuna ulaşıldı; okunacak metin kalmadı"]);
  return {
    gorunum: { kunye, mime: belge.mime, metin: sonuc.metin, token_tahmini: sonuc.token_tahmini, devam_imleci: sonuc.devam_imleci ?? null, rol },
    uyarilar: sonuc.uyarilar,
    iskelet: istek.depth === "skeleton" || sonuc.uyarilar.includes("extract_sorgusuz") || sonuc.uyarilar.includes("extract_eslesme_yok"),
    secim: { madde: sonuc.madde, ekte: sonuc.ekte, ayniAdli: sonuc.ayniAdli, numarayla: sonuc.numarayla, bolumNotu: sonuc.bolumNotu },
  };
}
