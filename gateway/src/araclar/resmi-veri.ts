// `resmi_veri` (Tur 18): kanun ve karar olmayan resmî veri (antlaşma metni, istatistik dosyası). Kaynağın türü, tanımı, kimlik kalıbı ve atfı manifestin `veri` bloğundadır (`resmi-veri/kaynaklar.ts`); araç kaynağa özgü
// kod taşımaz. Etkin veri kaynağı yoksa araç KAYDEDİLMEZ.
//
// NOT. «Hukuki dayanak değildir» notu, ögelerin kaçında tarih yazmadığı ve kaynağın istediği atıf her yanıtta yazar: liste, belge, boş sonuç, erişilemeyen kaynak. Hiç tanınmayan ad girdi hatasıdır.
//
// LİSTE. Listesi tek sayfa olan kaynakta (`genel_adaptor`) sayfa bir kez okunur, sözler yalnız başlık ve kimliklerde aranır, 20'şer verilir. Başka kaynakta sorgu ve sayfa kaynağa gider.
//
// SAYFALI LİSTE (`sayfa_satiri` dolu; sırası yeniden eskiye). Bir çağrı yalnız istenen sayfayı okur, ikinci sayfa kendiliğinden istenmez. Söz de kimlik de o sayfada aranır, yanıt hangi sayfaya bakıldığını yazar;
// çıkmayan öge «yok» değildir: `indeks_yok`. Kimlik yalnız burada `sayfa` ile birlikte verilir. Kaynak hiçbir özeti vermiyorsa sözle arama yapılmaz, yalnız numara ve gün aranır.
//
// BELGE. Kimliğin satırı listeden bulunur, belge O satırın adresinden açılır; listede yoksa başka belge açılmaz. Metni verilmeyen, okunamayan ve çok büyük belgede künye ve resmî bağlantı döner.
// Sorgu madde numarası taşıyorsa o madde bütün verilir, antlaşmada konu da maddelerden seçilir (`derinlik.ts: ozutMetni`); neyin verildiği nottadır.
//
// ÖNBELLEK. Liste ve belge 12 saat önbellekten gelebilir (`kaynak-onbellek.ts` KURAL): listede çıkmayan söz ya da kimlik, «yok» denmeden önce bir kez canlı listede aranır. Yanıt alınma anını yazar.
//
// YOKLUK. Listede okunamayan satır olabilirse çıkmayan öge «yok» değildir: `indeks_yok`.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { girdiDogrula, GirdiHatasi, parcalariCalistir, saatAl, tekCagri, yeniButce, type Butce, type ParcaSonuclari } from "../federasyon";
import { GOVDE_RESIM_NOTU, GOVDE_RESIM_UYARISI, govdeEksikMi, resimdenMi } from "../govde-resim";
import { alinmaYaz, canlidan, yanitOnbellegi, type YanitOnbellegi } from "../kaynak-onbellek";
import { KAYMA_UYARISI, okunamadiNotu, VERILMIYOR_NOTU } from "../kurum-getir";
import { listeAyari, type ListeBelgeAyari } from "../kurumlar";
import type { Manifestler } from "../manifestler";
import { abGerekceIsterMi, abIcindekiler } from "../resmi-veri/ab-bolumleri";
import { aydaYaz, tufeSecimi } from "../resmi-veri/tufe-sorgu";
import { AB_HUKUKU, abUyarilari, belgeKuskulari, BUTUN_LISTE, GENEL_VERI_NOTU, HARF_UYARISI, METIN_NOTU, NUMARA_UYARISI, numarasiCeliskili, OZET_GIZLI, OZET_KAPALI, sabitNotlar, veriAyari, veriKaynaklari, veriKimligiCoz, type VeriAyari } from "../resmi-veri/kaynaklar";
import { istanbulZamani, sebepGecerliMi, type Belge, type KaynakSonucu, type ResmiVeri, type Sebep, type Sonuc, type VeriTuru } from "../tipler";
import { zarflariBirlestir, type Sayfalama, type Zarf } from "../zarf";
import type { AracBaglami } from "./baglam";
import { aranacakSozVar, tekHarfNotu } from "./konu-terimleri";
import { kapaliNotlari } from "./kurum-karari";
import { kimlikBul } from "../kurum-takma-adlari";
import { basligaUyanlar, eksikSatir, okunanAdres } from "./kurum-liste";
import { listeyiSigdir, metniSigdir } from "../yanit-boyu";
import { aracKaydet, belgeGorunumu, benzersiz, DerinlikAlanlari, guvenli, MAX_TOKEN_AZAMI, METIN_AZAMI, zarfKur, zarfSonucu, type AracTanimi, type BelgeCiktisi } from "./ortak";

/** Listenin yanıttaki sayfası. */
const SAYFA_BOYU = 20;
/** Sınır yazılmadıysa metnin en çok boyu: ilerleme raporu yüzlerce sayfadır, sürdüren imleç verilir. */
const VARSAYILAN_TOKEN = 5_000;

export const ResmiVeriGirdisi = z.strictObject({
  kaynak: z.string().min(1).max(64).regex(/\S/, "kaynak boş olamaz"),
  sorgu: z.string().min(1).max(METIN_AZAMI).optional().describe(`kimlik yoksa öge adında ya da kimliğinde aranacak 1–3 söz (hepsi geçmeli); kimlik varsa belgenin metninde aranacak konu ya da madde (madde 6), yalnız ilgili bölümler döner. En çok ${METIN_AZAMI} karakter.`),
  kimlik: z.string().min(1).max(200).optional(),
  sayfa: z.number().int().min(1).max(2_000).optional().describe(`Listenin sayfası (1'den başlar, sayfada ${SAYFA_BOYU} öge); kimlik ile birlikte verilmez.`),
  max_tokens: z.number().int().min(200).max(MAX_TOKEN_AZAMI).optional().describe(`Metnin en çok kaç token olacağı (200–${MAX_TOKEN_AZAMI}, yazılmazsa ${VARSAYILAN_TOKEN}). Kesilirse yanıttaki devam_imleci ile sürer.`),
  devam_imleci: DerinlikAlanlari.devam_imleci.describe("Önceki yanıttaki devam_imleci değeri (aynı kimlik ve sorgu ile)."),
});
type Girdi = z.infer<typeof ResmiVeriGirdisi>;

type Is = {
  ctx: AracBaglami;
  g: Girdi;
  kaynak: string;
  ayar: VeriAyari;
  /** Listesi araçta aranan kaynakta listenin ayarı; aramayı kaynağın kendisi yapıyorsa `null`. */
  liste: ListeBelgeAyari | null;
  sorgu: string;
  onbellek: YanitOnbellegi;
  butce: Butce;
  notlar: string[];
  uyarilar: string[];
  /** Son liste isteğinin kova durumu (yakın engel, kanarya). */
  son: ParcaSonuclari | null;
};
type HataliParca = Extract<KaynakSonucu, { tamam: false }>;

// --- zarf --------------------------------------------------------------------------------------------------------------------

/** Kaynağın her yanıtındaki notlar: kendi ya da türünün notu başta durur, manifestin `sabit_not`u ardındadır. */
function kaynakNotlari(a: Is, ogeler: readonly Sonuc[]): string[] {
  const not = listeAyari(a.kaynak, a.ctx.manifestler)?.sabit_not ?? null;
  return [...sabitNotlar(a.kaynak, a.ayar, ogeler), ...(not === null ? [] : [not])];
}

/** Verilen ögelerden birinin numarası çelişkiliyse uyarısı. */
const numaraUyarisi = (ogeler: readonly Sonuc[]): string[] => (numarasiCeliskili(ogeler).length === 0 ? [] : [NUMARA_UYARISI]);

/** Yalnız künyeli yanıt ve hata. */
function bitir(a: Is, parca: KaynakSonucu, sayfalama?: Sayfalama): Zarf {
  return zarflariBirlestir([parca], a.son?.engeller ?? {}, a.son?.bozukKanaryalar ?? new Set(), {
    simdi: saatAl(a.ctx).simdi(),
    sorgu: { ...a.g },
    notlar: [...kaynakNotlari(a, parca.tamam ? parca.ogeler : []), ...a.notlar],
    uyarilar: benzersiz([...a.uyarilar, ...numaraUyarisi(parca.tamam ? parca.ogeler : [])]),
    kapsamNotu: null,
    ...(sayfalama === undefined ? {} : { sayfalama: [sayfalama] }),
  });
}
const hatali = (a: Is, sebep: Sebep, ayrinti?: string): HataliParca => ({ kaynak: a.kaynak, tamam: false, sebep, ...(ayrinti === undefined ? {} : { ayrinti }) });
const kunyeyle = (a: Is, kunye: Sonuc, not: string): Zarf => {
  a.notlar.push(not, ...(a.sorgu === "" ? [] : ["belgenin metninde arama yapılmadı"]));
  return bitir(a, { kaynak: a.kaynak, tamam: true, ogeler: [kunye], toplam: 1, uyarilar: [] });
};

const BUTUN_METIN = "bütün metin için sorgusuz isteyin";
/** `geçici 2` → `geçici Madde 2`. */
const maddeAdi = (no: string): string => no.replace(/(?=\S+$)/, "Madde ");

/** Sorguyla okunan belgede neyin verildiği. PDF'te satır sonu dizgiden gelir: maddesi seçilemeyen ve paragrafı ayrılmamış metinde sözün geçtiği satır yarım cümledir. Başka metinde satır kaydın ya da paragrafın kendisidir. */
function bolumNotlari({ mime, metin }: Belge, iskelet: boolean, { madde, ekte, ayniAdli, numarayla, bolumNotu = [] }: BelgeCiktisi["secim"]): { notlar: string[]; uyarilar: string[] } {
  const { bulunan, olmayan, yinelenen } = numarayla ?? { bulunan: [], olmayan: [], yinelenen: [] };
  const satirKesimi = madde === undefined && bulunan.length === 0 && !iskelet && mime === "application/pdf" && !/\n[ \t]*\r?\n/.test(metin.trim());
  return {
    notlar: [
      ...(bulunan.length === 0 ? [] : [`${bulunan.map(maddeAdi).join(", ")} bütün olarak verildi, sorgunun öbür sözleri aranmadı; ${BUTUN_METIN}`]),
      ...yinelenen.map(({ no, sayi }) => `«${maddeAdi(no)}» başlığı belgede ${sayi} kez geçiyor (ek ya da protokol olabilir), ilki verildi`),
      ...(olmayan.length === 0 ? [] : [`belgede ${olmayan.map((no) => `«${maddeAdi(no)}»`).join(", ")} başlığı bulunamadı`]),
      ...(madde === undefined ? [] : [`en ilgili madde ${madde} verildi${ayniAdli === undefined ? "" : ` (bu numarayı taşıyan ${ayniAdli.sayi} başlık daha var)`}; ${BUTUN_METIN}`]),
      ...(ekte === true ? ["sorgu maddelerden sonraki bölümde de geçiyor, burada verilmedi"] : []),
      ...(satirKesimi ? [`yalnız sorgunun geçtiği satırlar verildi, cümle yarım kalabilir; ${BUTUN_METIN}`] : []),
      ...bolumNotu,
    ],
    uyarilar: [...(yinelenen.length > 0 || ayniAdli?.belirsiz === true ? ["eslesme_belirsiz"] : []), ...(olmayan.length > 0 || satirKesimi ? ["sorgu_dar_olabilir"] : [])],
  };
}

const metinNotu = (kunye: Sonuc | null): string | undefined => (kunye?.tip === "resmi_veri" ? kunye.bilgi[METIN_NOTU] : undefined);

function metinle(a: Is, belge: Belge): Zarf {
  const metninNotu = metinNotu(belge.kunye);
  if (metninNotu !== undefined) a.notlar.push(metninNotu);
  if (a.kaynak === AB_HUKUKU) {
    if (belge.kunye?.tip === "resmi_veri") a.uyarilar = benzersiz([...a.uyarilar, ...abUyarilari(belge.kunye, true)]);
    if (a.sorgu === "" && a.g.devam_imleci === undefined) a.notlar.push(`içindekiler (bölümü sorguya yazın: article 5, chapter II, annex I, recital 3): ${abIcindekiler(belge.metin)}`);
  }
  const cikti = belgeGorunumu(belge, "ana", {
    tamami: BUTUN_METIN,
    depth: a.sorgu === "" ? "full" : "extract",
    sorgu: a.sorgu,
    max_tokens: a.g.max_tokens ?? VARSAYILAN_TOKEN,
    devam_imleci: a.g.devam_imleci,
  });
  const { gorunum, uyarilar, notlar: ozutNotlari, iskelet, secim } = cikti;
  // Listeli kaynakta belgenin kayma uyarısını yalnız metnini işleyen adım yazar: okunamayan karakter kaldı.
  const kuskular = belgeKuskulari(belge.kunye, belge.metin, a.liste !== null && belge.uyarilar.includes(HARF_UYARISI));
  const kunyesi = belge.kunye === null ? [] : [belge.kunye];
  const bolum = a.sorgu === "" ? { notlar: [], uyarilar: [] } : bolumNotlari(belge, iskelet, secim);
  const zarf = zarfKur({
    durum: "sonuc_var",
    uyari: [...a.uyarilar, ...belge.uyarilar, ...kuskular.map((k) => k.uyari), ...numaraUyarisi(kunyesi), ...bolum.uyarilar, ...uyarilar, ...(a.son?.bozukKanaryalar.has(a.kaynak) === true ? [KAYMA_UYARISI] : [])],
    kaynaklarDurumu: [{ kaynak: a.kaynak, durum: "tamam", toplam: 1 }],
    sorgu: { ...a.g },
    notlar: [
      ...kaynakNotlari(a, kunyesi),
      ...a.notlar,
      ...kuskular.map((k) => k.not),
      ...ozutNotlari,
      ...bolum.notlar,
      ...(govdeEksikMi(belge) ? [GOVDE_RESIM_NOTU] : []),
      ...(iskelet ? ["sorgudaki sözler belgenin metninde bulunmadı, künye ve başlıklar döndü; metin için sorgusuz isteyin"] : []),
    ],
    toplam: 1,
    belgeler: [gorunum],
    simdi: saatAl(a.ctx).simdi(),
  });
  return metniSigdir(zarf, [cikti], undefined, { sorgu: a.sorgu === "" });
}

// --- liste -------------------------------------------------------------------------------------------------------------------

type Liste = { parca: KaynakSonucu; ogeler: ResmiVeri[]; onbellekten: number | undefined };

async function listeOku(a: Is, govde: Record<string, unknown>, canli = false): Promise<Liste> {
  a.son = await parcalariCalistir({ ...a.ctx, yanitOnbellegi: canli ? canlidan(a.onbellek) : a.onbellek }, [{ kaynak: a.kaynak, islem: "ara", parametreler: govde }], a.butce);
  const parca = a.son.parcalar[0]!;
  return { parca, ogeler: parca.tamam ? parca.ogeler.filter((o) => o.tip === "resmi_veri") : [], onbellekten: a.son.onbellekten?.[a.kaynak] };
}

const alinmaNotu = (a: Is, ne: "liste" | "belge", alinma: number | undefined): void => {
  if (alinma !== undefined) a.notlar.push(`${a.kaynak}: ${ne} önbellekten, ${alinmaYaz(alinma)}`);
};
/** Listenin eksik satırı varsa söylenir. `true`: listede çıkmayan öge için «yok» denemez. */
function eksikMi(a: Is, liste: ListeBelgeAyari, parca: KaynakSonucu): boolean {
  if (!parca.tamam || !parca.uyarilar.includes(KAYMA_UYARISI)) return false;
  const eksik = eksikSatir({ kurum: a.kaynak, ayar: liste, adres: okunanAdres(a.kaynak, liste, sayfaGovdesi(a.g.sayfa ?? 1), [], saatAl(a.ctx).simdi()) }, parca);
  a.uyarilar.push(KAYMA_UYARISI, ...(eksik === null ? [] : [eksik.uyari]));
  if (eksik !== null) a.notlar.push(eksik.not);
  return true;
}
const okunamadi = (a: Is, liste: ListeBelgeAyari, parca: KaynakSonucu): Zarf => {
  a.notlar.push(`resmî sayfa: ${liste.adres}`);
  return bitir(a, parca);
};

/** Aynı sözün üç yazımı. ÖLÇÜLDÜ (25 Aralık 2026): Dışişleri listesi «Anlaşma» yazıyor, «Lozan Antlaşması» sorgusu hiçbir başlığa uymuyordu. */
const tekYazim = (s: string): string => s.replace(/an[td]la([sş]ma)/giu, "anla$1");

/** Verilenler toplamın kaçıncı ögeleri; sonrası yoksa yazılmaz. */
const aralikNotu = (a: Is, toplam: number | null): void => {
  const { sayfa = 1 } = a.g;
  const son = sayfa * SAYFA_BOYU;
  if (toplam !== null && son < toplam) a.notlar.push(`${a.kaynak}: ${toplam} ögeden ${son - SAYFA_BOYU + 1}–${son} arası verildi; sonrası için sayfa: ${sayfa + 1}`);
};

/** Listenin uyarıları; aynı kimlikli iki satır listenin başka yerindeyse gösterilenler belirsiz değildir. */
const belirsizlik = (ogeler: readonly ResmiVeri[], uyarilar: readonly string[]): string[] => [...uyarilar.filter((u) => u !== "eslesme_belirsiz"), ...(new Set(ogeler.map((o) => o.kimlik)).size < ogeler.length ? ["eslesme_belirsiz"] : [])];

/** Kaynağın neyi kapsadığı ve nerede arandığı (`payda_notu`). */
const kapsamNotu = (a: Is): string[] => {
  const kapsam = (a.ctx.manifestler.kaynaklar as Record<string, { payda_notu?: string | null }>)[a.kaynak]?.payda_notu;
  return kapsam ? [`kapsam: ${kapsam}`] : [];
};

/** Aranan yazı: başlık ve kimliğin kaynak adından sonrası. ÖLÇÜLDÜ (25 Aralık 2026): AB arşivinin başlığa «1/76» yazdığı kararın kendi numarası 2/76'dır, yalnız dosya adında (kimlikte) doğru yazar. */
const arananYazi = (o: ResmiVeri): string => tekYazim(`${o.baslik} ${o.kimlik.slice(o.kimlik.indexOf(":") + 1)}`);

/** Tek sayfalık listenin ögeleri; sorgu varsa başlığı ya da kimliği uyanlar. Hiçbiri uymuyorsa ve liste yanıtın tek sayfasına sığıyorsa listenin kendisi: seçmek okura kalır, ikinci çağrı gerekmez. */
async function listede(a: Is, liste: ListeBelgeAyari): Promise<Zarf> {
  const { kaynak, sorgu } = a;
  const { sayfa = 1 } = a.g;
  const suz = (ogeler: ResmiVeri[]): ResmiVeri[] => (sorgu === "" ? ogeler : basligaUyanlar(ogeler, tekYazim(sorgu), arananYazi));
  let l = await listeOku(a, {});
  if (l.onbellekten !== undefined && suz(l.ogeler).length === 0) l = await listeOku(a, {}, true);
  if (!l.parca.tamam) return okunamadi(a, liste, l.parca);

  let uyan = suz(l.ogeler);
  if (sorgu !== "") {
    const harfNotu = tekHarfNotu(sorgu);
    a.notlar.push(`${kaynak}: yalnız başlık ve kimliklerde arandı; belgelerin metnine bakılmadı`, ...(harfNotu === null ? [] : [harfNotu]));
  }
  const eksik = eksikMi(a, liste, l.parca);
  if (uyan.length === 0) {
    a.uyarilar.push("sorgu_dar_olabilir");
    if (eksik) {
      a.notlar.push(`${kaynak}: hiçbir başlık ya da kimlikte bulunmadı, ama listede okunamayan satır olabilir: okunan ${l.ogeler.length} ögeye bakıldı, bu, böyle bir belge olmadığını göstermez`);
      return okunamadi(a, liste, hatali(a, "indeks_yok"));
    }
    if (l.ogeler.length <= SAYFA_BOYU) {
      uyan = l.ogeler;
      a.notlar.push(`${kaynak}: sorgu hiçbir başlık ya da kimlikte bulunmadı; liste kısa ${sayfa === 1 ? `olduğundan tamamı (${uyan.length} öge) verildi, eşleşme sayılmaz` : `(${uyan.length} öge), hepsi ilk sayfadadır`}`);
    } else {
      a.notlar.push(`${kaynak}: hiçbir başlık ya da kimlikte bulunmadı; listede ${l.ogeler.length} öge var, sorgusuz çağrı sayfa sayfa verir (sayfada ${SAYFA_BOYU})`, ...kapsamNotu(a));
    }
  }
  const bas = (sayfa - 1) * SAYFA_BOYU;
  const ogeler = uyan.slice(bas, bas + SAYFA_BOYU);
  aralikNotu(a, uyan.length);
  alinmaNotu(a, "liste", l.onbellekten);
  return bitir(a, { ...l.parca, ogeler, toplam: uyan.length, uyarilar: belirsizlik(ogeler, l.parca.uyarilar) }, { sayfa, boyut: SAYFA_BOYU });
}

const sayfaliMi = (liste: ListeBelgeAyari | null): boolean => liste !== null && liste.arama === null && liste.sayfa_satiri !== null;
/** İlk sayfanın gövdesi sayfasız çağrınınkiyle aynıdır: önbellekte iki kez durmaz. */
const sayfaGovdesi = (sayfa: number): Record<string, unknown> => (sayfa === 1 ? {} : { sayfa });
/** Ögelerin günleri: ` (09.10.2026–11.12.2026)`; hiçbirinin tarihi yazmıyorsa boş. */
function gunleri(ogeler: readonly ResmiVeri[]): string {
  const gunler = benzersiz(ogeler.flatMap((o) => o.tarih ?? [])).sort();
  return gunler.length === 0 ? "" : ` (${benzersiz([gunler[0]!, gunler.at(-1)!]).map((g) => g.split("-").reverse().join(".")).join("–")})`;
}

/** Sayfalı listenin istenen sayfası; sorgu varsa o sayfada adı ya da numarası uyanlar. */
async function sayfada(a: Is, liste: ListeBelgeAyari): Promise<Zarf> {
  const { kaynak, sorgu } = a;
  const { sayfa = 1 } = a.g;
  const [oge, ogenin, ozeti, ozetinde] = a.ayar.tur === "meclis_karari" ? ["karar", "kararın", "özeti", "özetinde"] : ["öge", "ögenin", "adı", "adında"];
  const konusuz = (ogeler: ResmiVeri[]): boolean => ogeler.length > 0 && ogeler.every((o) => o.bilgi["ozet"] === OZET_KAPALI);
  // Rakamsız sorgu numara da gün de değildir: bütün kararların adında geçen söz («günlü») hepsini buldurmasın.
  const aranmaz = (ogeler: ResmiVeri[]): boolean => sorgu !== "" && !/[0-9]/.test(sorgu) && konusuz(ogeler);
  const suz = (ogeler: ResmiVeri[]): ResmiVeri[] => (sorgu === "" ? ogeler : aranmaz(ogeler) ? [] : basligaUyanlar(ogeler, tekYazim(sorgu), (o) => `${arananYazi(o)} sayılı ${oge}`));
  let l = await listeOku(a, sayfaGovdesi(sayfa));
  // Tutmayan söz her çağrıda bir canlı istek demektir: saklanan sayfa yalnız içinde DURANA kanıttır, o gün yayımlanan karar yalnız canlıda görünür. Sınırı çağrı başına bir istek ve kovanın hızıdır.
  if (l.onbellekten !== undefined && !aranmaz(l.ogeler) && suz(l.ogeler).length === 0) l = await listeOku(a, sayfaGovdesi(sayfa), true);
  if (!l.parca.tamam) return okunamadi(a, liste, l.parca);

  const [boy, gunler, ogeler] = [l.ogeler.length, gunleri(l.ogeler), suz(l.ogeler)];
  let [toplam, uyarilar] = [l.parca.toplam, belirsizlik(ogeler, l.parca.uyarilar)];
  eksikMi(a, liste, l.parca);
  const kapali = konusuz(l.ogeler);
  if (kapali) a.notlar.push(`${kaynak}: konu araması yok, özet verilmiyor (kişi adı geçebilir); sorguya yalnız ${oge} numarası ya da gün (11.12.2026) yazın`);
  const gizli = l.ogeler.filter((o) => o.bilgi["ozet"] === OZET_GIZLI).length;
  if (gizli > 0) a.notlar.push(`${kaynak}: ad verme kararlarının ve kişi adı geçebilecek öbür kararların özeti gösterilmiyor, sayfada ${gizli} tane; konuyla aranamazlar, numarayla bulunurlar`);
  if (sorgu === "") {
    const surer = uyarilar.includes("sonuc_tavani_kesildi");
    a.notlar.push(`${kaynak}: ${sayfa}. sayfa, ${boy} ${oge}${gunler}` + (surer ? `; sıra yeniden eskiye, toplam alt sınırdır; daha eskisi için sayfa: ${sayfa + 1}` : ""));
  } else {
    const ozetsiz = kapali ? 0 : l.ogeler.filter((o) => o.bilgi["ozet"] !== undefined).length - gizli;
    const kesik = l.ogeler.filter((o) => o.baslik.endsWith("…")).length; // uyarlayıcının kısalttığı ad
    const harfNotu = tekHarfNotu(sorgu);
    a.notlar.push(
      ...(aranmaz(l.ogeler) ? [] : [`${kaynak}: yalnız ${sayfa}. sayfadaki ${boy} ${ogenin} ${kapali ? "gününde" : ozetinde} ve numarasında arandı${gunler}; eski ${oge} için sayfa numarasını büyütün`]),
      ...(ozetsiz === 0 ? [] : [`${kaynak}: ${ozetsiz} ${ogenin} özeti yok: onlar konuyla aranamaz`]),
      ...(kesik === 0 ? [] : [`${kaynak}: ${kesik} ${ogenin} ${ozeti} uzun, sonu kesik: kesilen yerde aranmadı`]),
      ...(harfNotu === null ? [] : [harfNotu]),
    );
    // Okunan tek sayfa süzüldü: boş kalırsa zarf bunu `indeks_yok` sayar.
    [toplam, uyarilar] = [ogeler.length, [...uyarilar.filter((u) => u !== "sonuc_tavani_kesildi"), "istemci_tarafi_suzme"]];
    if (ogeler.length === 0) {
      a.uyarilar.push("sorgu_dar_olabilir");
      a.notlar.push(...kapsamNotu(a));
    }
  }
  alinmaNotu(a, "liste", l.onbellekten);
  return bitir(a, { ...l.parca, ogeler, toplam, uyarilar });
}

/** Kütüphane arşivi: aramayı sitenin kendisi yapar, sözün geçtiği yer yanıtta görünmeyebilir. */
const sitedeAranirMi = (ayar: VeriAyari): boolean => ayar.tur === "yayin";
/** Uyarlayıcının «sorgudaki numaranın kendisi kaynakta yok» uyarısı; ardında numara yazar. */
const NUMARA_YOK = "numara_bulunamadi:";

/** Sorgu ve sayfa kaynağa gider; aramanın neye baktığını kapsam notu söyler. */
async function kaynakta(a: Is): Promise<Zarf> {
  const l = await listeOku(a, { ...(a.sorgu === "" ? {} : { metin: a.sorgu }), ...(a.g.sayfa === undefined ? {} : { sayfa: a.g.sayfa }) });
  if (l.parca.tamam && l.parca.toplam === 0 && a.sorgu !== "") a.uyarilar.push("sorgu_dar_olabilir");
  a.notlar.push(...kapsamNotu(a));
  if (l.parca.tamam && l.parca.uyarilar.includes("sonuc_tavani_kesildi")) a.notlar.push(`${a.kaynak}: toplam alt sınırdır; sonrası için sayfa: ${(a.g.sayfa ?? 1) + 1}`);
  else if (l.parca.tamam && sitedeAranirMi(a.ayar)) aralikNotu(a, l.parca.toplam);
  if (l.parca.tamam) {
    const { toplam, uyarilar } = l.parca;
    if (uyarilar.includes("filtre_yok_sayildi")) a.notlar.push("ayırt edici söz yok, liste süzülmeden verildi");
    const verilen = toplam === 0 ? "başlıklarda da geçmiyor" : "başlığında bu numara geçenler verildi, hiçbiri işlemin kendisi değildir";
    a.notlar.push(...uyarilar.flatMap((u) => (u.startsWith(NUMARA_YOK) ? [`${a.kaynak}: ${u.slice(NUMARA_YOK.length)} numaralı işlem bulunamadı; ${verilen}`] : [])));
  }
  alinmaNotu(a, "liste", l.onbellekten);
  return bitir(a, l.parca);
}

// --- belge -------------------------------------------------------------------------------------------------------------------

/** Bugünün ay sırası (İstanbul). */
const buAy = (simdi: number): number => Number(istanbulZamani(simdi).slice(0, 4)) * 12 + Number(istanbulZamani(simdi).slice(5, 7)) - 1;
/** Ayın 10'undan sonra bir önceki ayın, öncesinde iki önceki ayın satırı beklenir: yoksa tablo eskimiş görünür. */
function eskimeNotu(son: number, simdi: number): string | null {
  const beklenen = buAy(simdi) - (Number(istanbulZamani(simdi).slice(8, 10)) > 10 ? 1 : 2);
  return son < beklenen ? `tablo ${aydaYaz(`${Math.floor(son / 12)}-${String((son % 12) + 1).padStart(2, "0")}`)} bitiyor, daha yeni ay eksik görünüyor` : null;
}
/** `bilgi.ay` (`2026-11`) → ayın sıra numarası. */
const aySirasi = (o: ResmiVeri): number => Number(o.bilgi["ay"]!.slice(0, 4)) * 12 + Number(o.bilgi["ay"]!.slice(5)) - 1;

/** Her satırı tek sayfada duran kaynak (`BUTUN_LISTE`): liste sorgusuz okunur (tek kayıt olarak saklanır), ay seçmek ve yirmişer vermek burada yapılır. Metni yoktur, değerleri künyesindedir. */
async function butunListede(a: Is, kimlik: string | undefined): Promise<Zarf> {
  let l = await listeOku(a, {});
  // Bir ayın verisi izleyen ay açıklanır: ay değiştiyse saklanan listenin yenisi çıkmış olabilir. Canlıdan okunamazsa saklanan kalır.
  if (l.onbellekten !== undefined && l.ogeler.length > 0 && buAy(saatAl(a.ctx).simdi()) >= aySirasi(l.ogeler[0]!) + 2) {
    const [saklanan, son] = [l, a.son];
    l = await listeOku(a, {}, true);
    if (!l.parca.tamam) {
      [l, a.son] = [saklanan, son];
      a.notlar.push("yeni ay çıkmış olabilir, kaynak şu an okunamadı: saklanan liste verildi");
    }
  }
  if (!l.parca.tamam) {
    a.notlar.push(`resmî sayfa: ${BUTUN_LISTE[a.kaynak]}`);
    return bitir(a, l.parca);
  }
  const { sayfa = 1 } = a.g;
  const { secilen, notlar, uyarilar } = tufeSecimi(l.ogeler.map(aySirasi), a.sorgu, kimlik ?? null, buAy(saatAl(a.ctx).simdi()));
  const uyan = l.ogeler.filter((o) => secilen.includes(aySirasi(o)));
  const eskime = eskimeNotu(aySirasi(l.ogeler[0]!), saatAl(a.ctx).simdi());
  a.notlar.push(...notlar, ...(eskime === null ? [] : [eskime]), ...(uyan.length === 0 ? [`resmî sayfa: ${BUTUN_LISTE[a.kaynak]}`] : []), ...kapsamNotu(a));
  aralikNotu(a, uyan.length);
  alinmaNotu(a, "liste", l.onbellekten);
  return bitir(a, { ...l.parca, ogeler: uyan.slice((sayfa - 1) * SAYFA_BOYU, sayfa * SAYFA_BOYU), toplam: uyan.length, uyarilar: [...l.parca.uyarilar, ...uyarilar] }, { sayfa, boyut: SAYFA_BOYU });
}

/** Belgenin metni okunamıyorsa nedeni: künye yine verilir. Geçici olabilecek hatada (süre, hız, engel) `null`. */
function okunamamaNotu({ sebep, ayrinti }: { sebep: Sebep; ayrinti?: string }): string | null {
  if (ayrinti === "govde_cok_buyuk") return "belge çok büyük, metni alınamadı; resmî bağlantıdan açın";
  return sebep === "pdf_donusturulemedi" || ayrinti === "bos_metin" ? okunamadiNotu(ayrinti) : null;
}

/** Ögenin belgesi. `http_404` çağırana döner: önbellekteki listenin adresi ölmüş olabilir. */
async function belgeAc(a: Is, kimlik: string, oge: ResmiVeri | null, canli = false): Promise<Zarf | HataliParca> {
  if (oge?.metin_durumu === "verilmiyor") return kunyeyle(a, oge, VERILMIYOR_NOTU);
  if (oge?.metin_durumu === "okunamadi") return kunyeyle(a, oge, okunamadiNotu());
  const r = await tekCagri({ ...a.ctx, yanitOnbellegi: canli ? canlidan(a.onbellek) : a.onbellek }, a.butce, a.kaynak, "getir", { kimlik, ...(oge === null ? {} : { adres: oge.resmi_link }), ...(a.kaynak === AB_HUKUKU && abGerekceIsterMi(a.sorgu) ? { ilk_metin: true } : {}) });
  if (r.tamam) {
    alinmaNotu(a, "belge", r.alinma);
    if (r.islem === "getir") return metinle(a, { ...r.veri, kunye: r.veri.kunye ?? oge });
    a.uyarilar.push(...r.veri.uyarilar);
    const [kunye] = r.veri.ogeler;
    if (a.kaynak === AB_HUKUKU && kunye?.tip === "resmi_veri") a.uyarilar.push(...abUyarilari(kunye, false));
    return kunyeyle(a, kunye!, metinNotu(kunye!) ?? VERILMIYOR_NOTU);
  }
  if (resimdenMi(r)) a.uyarilar.push(GOVDE_RESIM_UYARISI);
  const not = oge === null ? null : okunamamaNotu(r);
  return not === null ? hatali(a, r.sebep, r.ayrinti) : kunyeyle(a, { ...oge!, metin_durumu: "okunamadi" }, not);
}

async function kimlikle(a: Is, kimlik: string): Promise<Zarf> {
  const { liste } = a;
  if (liste === null) {
    const s = await belgeAc(a, kimlik, null);
    if ("durum" in s) return s;
    a.notlar.push(...kapsamNotu(a));
    return bitir(a, s);
  }
  for (let canli = false; ; canli = true) {
    [a.notlar, a.uyarilar] = [[], []];
    const { sayfa = 1 } = a.g; // yalnız sayfalı listede yazılabilir
    const l = await listeOku(a, sayfaGovdesi(sayfa), canli);
    if (!l.parca.tamam) return okunamadi(a, liste, l.parca);
    const [oge, ...oburleri] = l.ogeler.filter((o) => o.kimlik === kimlik);
    const eski = l.onbellekten !== undefined;
    if (oge === undefined) {
      if (eski) continue;
      const eksik = eksikMi(a, liste, l.parca);
      if (sayfaliMi(liste)) {
        a.notlar.push(
          `${kimlik} ${sayfa}. sayfada yok; yalnız bu sayfaya bakıldı: ${l.ogeler[0]!.kimlik} … ${l.ogeler.at(-1)!.kimlik}${gunleri(l.ogeler)}`,
          "kimliğin bulunduğu sayfayı sayfa alanına yazın: daha eskisi daha büyük sayfadadır, yenileri eklendikçe sayfası ileri kayar",
        );
        return okunamadi(a, liste, hatali(a, "indeks_yok"));
      }
      if (eksik) {
        a.notlar.push(`${kimlik} okunan ögeler arasında yok, ama listede okunamayan satır olabilir`);
        return okunamadi(a, liste, hatali(a, "indeks_yok"));
      }
      a.notlar.push(`${kimlik} listede yok: belge kaldırılmış ya da yeni kimlikle yüklenmiş olabilir; listeyi yeniden isteyin (kimlik yazmadan)`);
      return okunamadi(a, liste, hatali(a, "http_404"));
    }
    alinmaNotu(a, "liste", l.onbellekten);
    const s = await belgeAc(a, kimlik, oge, canli);
    if (!("durum" in s)) {
      if (s.sebep === "http_404" && eski) continue;
      a.notlar.push(`resmî bağlantı: ${oge.resmi_link}`);
      return bitir(a, s);
    }
    if (oburleri.length === 0) return s;
    const uyari = benzersiz([...s.uyari, "eslesme_belirsiz"]);
    const notlar = [...s.sorgu_yorumu.notlar, `${kimlik}: listede aynı kimlikle ${oburleri.length + 1} belge var, ilki verildi; öbürü: ${oburleri[0]!.resmi_link}`];
    return { ...s, uyari, sorgu_yorumu: { ...s.sorgu_yorumu, notlar }, agent_action_hint: s.agent_action_hint === "auto_proceed" ? "proceed_with_caveat" : s.agent_action_hint };
  }
}

// --- araç --------------------------------------------------------------------------------------------------------------------

const etkinNotu = (m: Manifestler): string[] => {
  const adlar = veriKaynaklari(m);
  return adlar.length === 0 ? [] : [`etkin kaynaklar: ${adlar.join(", ")}; kaynak alanına birini aynen yazın`];
};
const BASKA_ARACLAR = "kanun için mevzuat_ara, yargı kararı için karar_ara, kurul kararı ve genelge için kurum_karari_ara";

/** Okunamayan kaynak: henüz açılmamış, kapalı (`sources/kapali.yaml`: adı ve resmî sayfası verilir) ya da veri kaynağı olmayan bilinen ad. Hiçbirine istek gitmez. */
function okunmayanKaynak(ctx: AracBaglami, g: Girdi, ayar: VeriAyari | null): Zarf {
  const m = ctx.manifestler;
  const kapali = ayar === null ? m.kapali.find((k) => k.kimlik === g.kaynak) : undefined;
  if (kapali !== undefined && !sebepGecerliMi(kapali.sebep)) throw new Error(`Manifest kaydı geçersiz: ${kapali.kimlik}`);
  const sebep: Sebep = kapali === undefined ? "kaynak_aktif_degil" : (kapali.sebep as Sebep);
  const liste = ayar === null ? null : listeAyari(g.kaynak, m);
  return zarfKur({
    durum: "kaynak_erisilemedi",
    sebep,
    kaynaklarDurumu: [{ kaynak: g.kaynak, durum: "erisilemedi", sebep }],
    sorgu: { ...g },
    notlar: [...(ayar === null ? [GENEL_VERI_NOTU] : sabitNotlar(g.kaynak, ayar, [])), ...(liste === null ? [] : [`resmî sayfa: ${liste.adres}`]), ...(kapali === undefined ? [...etkinNotu(m), ...(ayar === null ? [BASKA_ARACLAR] : [])] : kapaliNotlari(kapali))],
    toplam: null,
    kapsamNotu: kapali === undefined ? null : "kaynak_kapali",
    simdi: saatAl(ctx).simdi(),
  });
}

/** Aracın zarfı. Geçersiz girdi `GirdiHatasi` fırlatır, istek atılmaz. */
export async function resmiVeriZarfi(ctx: AracBaglami, girdi: unknown): Promise<Zarf> {
  const yazilan = girdiDogrula(ResmiVeriGirdisi, girdi);
  const kaynak = kaynakAdiniCoz(yazilan.kaynak, ctx.manifestler);
  if (kaynak === yazilan.kaynak) return kaynakZarfi(ctx, yazilan);
  const z = await kaynakZarfi(ctx, { ...yazilan, kaynak });
  return { ...z, sorgu: { ...z.sorgu, kaynak: yazilan.kaynak }, sorgu_yorumu: { ...z.sorgu_yorumu, notlar: [...z.sorgu_yorumu.notlar, `kaynak: «${yazilan.kaynak.trim()}» → ${kaynak}`] } };
}

/** Harf farkı giderilmiş kaynak adı. Hiç tanınmayan ad geçersiz girdidir (kaynak sorunu değildir); bilinen ama kapalı ya da veri kaynağı olmayan ad zarfla yanıtlanır. */
function kaynakAdiniCoz(ad: string, m: AracBaglami["manifestler"]): string {
  const bulunan = kimlikBul(ad, [...Object.keys(m.kaynaklar), ...m.kapali.map((k) => k.kimlik)]);
  if (bulunan !== undefined) return bulunan;
  const etkin = veriKaynaklari(m);
  const gdpr = /^gdpr$/i.test(ad.trim()) && etkin.includes(AB_HUKUKU) ? [`GDPR ayrı bir kaynak değildir: resmi_veri(kaynak:"${AB_HUKUKU}", kimlik:"${AB_HUKUKU}:32016R0679") çağırın`] : [];
  throw new GirdiHatasi([...gdpr, `kaynak: tanınmayan ad; yazılabilecekler: ${etkin.join(", ")}; ${BASKA_ARACLAR}`]);
}

async function kaynakZarfi(ctx: AracBaglami, g: Girdi): Promise<Zarf> {
  const { kaynak } = g;
  const sorgu = (g.sorgu ?? "").trim();
  const ayar = veriAyari(kaynak, ctx.manifestler);
  if (ayar === null || !veriKaynaklari(ctx.manifestler).includes(kaynak)) return okunmayanKaynak(ctx, g, ayar);

  const kimlik = g.kimlik === undefined ? undefined : veriKimligiCoz(kaynak, ayar, g.kimlik);
  const l = listeAyari(kaynak, ctx.manifestler);
  const sorunlar = [
    ...(kimlik === null ? [`kimlik: ${kaynak} kimliği değil; önceki yanıttaki kimliği aynen yazın (örn. ${ayar.ornek})`] : []),
    ...(g.kimlik !== undefined && g.sayfa !== undefined && !sayfaliMi(l) ? ["sayfa: kimlik ile birlikte verilmez"] : []),
    ...(g.kimlik === undefined && g.devam_imleci !== undefined ? ["devam_imleci: yalnız kimlik ile verilir"] : []),
    ...(sorgu !== "" && !aranacakSozVar(sorgu) ? ["sorgu: aranacak söz yok"] : []),
    ...(g.kimlik === undefined && sorgu === "" && ayar.sorgu === "zorunlu" ? [`sorgu: ${kaynak} için zorunlu, kaynağın listesi yok`] : []),
  ];
  if (sorunlar.length > 0) throw new GirdiHatasi(sorunlar);

  const butce = yeniButce(ctx);
  const a: Is = { ctx, g, kaynak, ayar, liste: l !== null && l.arama === null ? l : null, sorgu, onbellek: yanitOnbellegi(), butce, notlar: [], uyarilar: [], son: null };
  if (g.kimlik === undefined && g.max_tokens !== undefined) {
    a.uyarilar.push("filtre_yok_sayildi");
    a.notlar.push("max_tokens yok sayıldı: yalnız kimlik ile istenen metni sınırlar");
  }
  try {
    if (Object.hasOwn(BUTUN_LISTE, kaynak)) return await butunListede(a, kimlik ?? undefined);
    if (kimlik != null) return await kimlikle(a, kimlik);
    return await (a.liste === null ? kaynakta(a) : sayfaliMi(a.liste) ? sayfada(a, a.liste) : listede(a, a.liste));
  } finally {
    butce.birak();
  }
}

export const resmiVeri = guvenli("resmi_veri", async (girdi: unknown, ctx: AracBaglami) =>
  zarfSonucu(listeyiSigdir(await resmiVeriZarfi(ctx, girdi), () => "sorgu ile daraltın")),
);

const TUR_ADI: Readonly<Record<VeriTuru, string>> = { istatistik: "istatistik", acik_veri: "açık veri", meclis_karari: "belediye meclisi kararı", uluslararasi_belge: "antlaşma ve uluslararası belge", sicil_kaydi: "sicil kaydı", yayin: "kütüphane yayını" };

/** Açıklama yalnız etkin kaynakları anar: kapanan kaynak ajanın önünden kendiliğinden düşer. */
function aracTanimi(m: Manifestler, kaynaklar: readonly string[]): AracTanimi {
  const ayarlar = kaynaklar.map((ad) => ({ ad, ayar: veriAyari(ad, m)! }));
  const sayfalilar = kaynaklar.filter((ad) => sayfaliMi(listeAyari(ad, m))).join(", ");
  const sitede = ayarlar.filter(({ ayar }) => sitedeAranirMi(ayar)).map(({ ad }) => ad).join(", ");
  const siteNotu = sitede === "" ? "" : ` ${sitede} aramasını sitenin kendisi yapar: söz ögenin adında geçmeyebilir.`;
  return {
    title: "Resmî veri",
    description:
      `Türk kanunu, Türk mahkemesi ve kurul kararı için kullanmayın (${BASKA_ARACLAR}). Bunların dışındaki resmî veriyi okur: ${benzersiz(ayarlar.map(({ ayar }) => TUR_ADI[ayar.tur])).join(", ")}${kaynaklar.includes(AB_HUKUKU) ? `; AB mevzuatı ve ABAD kararı da buradadır (${AB_HUKUKU})` : ""}. ` +
      "Kaynağı anın ve yanıttaki notu aktarın. " +
      `Kaynaklar: ${kaynaklar.join(", ")} (ne taşıdıkları kaynak alanında). ` +
      `Yalnız kaynak yazılırsa ögelerin listesi döner (sayfada ${SAYFA_BOYU}); sorgu yazılırsa adında ya da kimliğinde sorgunun sözleri geçen ögeler, belgelerin metninde aranmaz.${siteNotu} ` +
      (sayfalilar === "" ? "" : `${sayfalilar} yeniden eskiye sayfa sayfa okunur: sorgu yalnız istenen sayfada aranır, eskisi için sayfa numarasını büyütün. `) +
      "Listedeki kimlik ile yeniden çağırınca belgenin metni, sorgu da yazılırsa ilgili maddesi (madde 6) ya da bölümleri döner. Metni verilmeyen ya da okunamayan belgede künye ve resmî bağlantı döner. " +
      "tarih boşsa kaynağın listesinde yazmıyordur: belgeye bakın, tahmin etmeyin. Sonuç gelmemesi böyle bir belge olmadığını kanıtlamaz: kaynağın kapsamını ve nerede arandığını notlar yazar.",
    sema: ResmiVeriGirdisi,
    alanAciklamalari: {
      kaynak: `Kaynağın adı, aynen: ${ayarlar.map(({ ad, ayar }) => `${ad} (${ayar.tanim}${ayar.sorgu === "zorunlu" ? "; sorgu zorunlu" : ""}${listeAyari(ad, m)?.metin === "yok" ? "; yalnız künye ve bağlantı" : ""})`).join("; ")}.`,
      kimlik: `Ögenin kimliği, önceki yanıttaki gibi (örn. ${ayarlar[0]!.ayar.ornek}): belgeyi açar.`,
      ...(siteNotu === "" ? {} : { sorgu: `${ResmiVeriGirdisi.shape.sorgu.description}${siteNotu}` }),
      ...(sayfalilar === "" ? {} : { sayfa: `Listenin sayfası (1'den başlar, sayfada ${SAYFA_BOYU} öge). ${sayfalilar} kaynağında kimlik ile birlikte de verilir: ögenin bulunduğu sayfa; başkasında verilmez.` }),
    },
  };
}

export function resmiVeriAraciniKaydet(server: McpServer, ctx: AracBaglami): void {
  const kaynaklar = veriKaynaklari(ctx.manifestler);
  if (kaynaklar.length > 0) aracKaydet(server, "resmi_veri", aracTanimi(ctx.manifestler, kaynaklar), (girdi) => resmiVeri(girdi, ctx));
}
