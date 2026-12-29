// TCMB mevzuat sayfaları: bir bölümün sayfası, sekmelerde belge satırları. Belge getirme ortak uyarlayıcınındır (`liste-belge.ts`); liste burada okunur, çünkü bölüm sayfanın adresindedir ve tür sekmeden gelir.
//
// Satır = aynı dosyaya iki bağlantı: ilki boş (simge), ikincisinin metni belgenin adıdır. İçerik alanında okunamayan ya da belge olmayan bağlantı sessizce düşmez, sayılır. Yönlendirme izlenmez: hedef
// `robots.txt`nin yasakladığı arama sayfası olabilirdi.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { BOLUMLER, type Bolum } from "../../tcmb";
import type { KurumBelgesi } from "../../tipler";
import { damgasizMetin, gizliDamgali, gizlilikDamgali, numaralariGizle } from "../gizlilik";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { belgeKunyesi, listeBelgeAdaptoru } from "./liste-belge";

const ayar = listeAyari("tcmb", manifestler)!;
/** Belge Resmî Gazete başlığıyla BAŞLIYORSA yayımlanmış mevzuattır (günü ve sayısı). Önünde yalnız boşluk ya da tek başına sayfa numarası (gerçek PDF «1» ile başlar) olabilir: metnin içinde anılan sayı yetmez. */
const RG_BASLIGI = /^\s*(?:[0-9]{1,3}[ \t]*\n\s*)?([0-3]?[0-9] (?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık) (?:19|20)[0-9]{2})\s+(?:(?:PAZARTES[İI]|SALI|ÇARŞAMBA|PERŞEMBE|CUMA(?:RTES[İI])?|PAZAR)\s+)?Resm[îiİ] Gazete\s{0,5}Say[ıi]\s{0,3}:\s{0,3}([0-9]{4,6})/iu;
/** İstisna yalnız «Hizmete Özel» içindir: «GİZLİ», «KİŞİYE ÖZEL» damgalı belge başlığı ne olursa olsun verilmez. */
const rgBasligi = (metin: string): RegExpExecArray | null => (gizliDamgali(metin) ? null : RG_BASLIGI.exec(metin));

/** Resmî Gazete'de yayımlanmış yönetmeliğin ekinin kapağında «Hizmete Özel» yazabilir (TR Karekod, 31220): metin verilir ve damga söylenir. */
export function tcmbDamgaNotu(metin: string): string | null {
  const rg = rgBasligi(metin);
  return rg === null || !gizlilikDamgali(metin) ? null : `belgede Hizmete Özel damgası var; metin Resmî Gazete'nin ${rg[1]}, ${rg[2]} sayısında yayımlanan düzenleme ve ekidir`;
}
/**
 * Yayımlanmış mevzuat yalnız maskelenir; öbür belge ortak gizlilik kapısından geçer. Bir sayfanın resim olması TCMB'de metni ENGELLEMEZ (`eksik: false`): teknik rehber şema taşır ve
 * belge herkese açık mevzuat sayfasındadır. Eksiklik uyarısı ve damga çekincesi yanıtta yazar; metinde görülen damga ve üst bilgisi okunmayan Word belgesi yine verilmez.
 */
const tcmbMetni = (metin: string, b: { mime: string }): string => (rgBasligi(metin) === null ? damgasizMetin(metin, { mime: b.mime, eksik: false }) : numaralariGizle(metin));

const temel = listeBelgeAdaptoru("tcmb", ayar, { isle: tcmbMetni, resimHerSayfada: true, yonlendirmesiz: true });
const BAGLANTI = new RegExp(ayar.baglanti, "iu");
/** Dosya değil sayfa olarak yayımlanan madde (bölümün altında): yalnız künyesi ve bağlantısı verilir, sayfa istenmez. */
const SAYFA_AYARI = { ...ayar, kimlik_kalibi: null, kimlik_dosya_adindan: true };
const MEVZUAT_KOKU = new URL("../", ayar.adres).href;

export const bolumAdresi = (bolum: Bolum): string => new URL(`../${BOLUMLER[bolum][0]}/`, ayar.adres).href;

/** Sekmenin adı → tür; adı karışık sekmede (`Karar, Teblig ve Genelgeler`), «Diğer» sekmesinde ve sekmesiz sayfada tür belgenin adından okunur. */
const SEKME: Readonly<Record<string, string>> = { Kanun: "KANUN", Yonetmelikler: "YONETMELIK", Teblig: "TEBLIG", Talimatlar: "TALIMAT", Karar: "KARAR" };
const ADDAN: readonly (readonly [RegExp, string])[] = [
  [/genelge/iu, "GENELGE"],
  [/rehber|[iİ]lke ve kural|sistemi kuralları|yönergesi|uygulama [iİ]lkeleri/iu, "REHBER"],
  [/tebli[ğg]/iu, "TEBLIG"],
  [/yönetmel[iİ]/iu, "YONETMELIK"],
  [/kanunu?$/iu, "KANUN"],
  [/talimat/iu, "TALIMAT"],
  [/karar/iu, "KARAR"],
];
const turu = (sekme: string, ad: string): string => `TCMB_${/genelge(?:si)?$/iu.test(ad) ? "GENELGE" : /talimatı$/iu.test(ad) ? "TALIMAT" : (SEKME[sekme] ?? ADDAN.find(([kalip]) => kalip.test(ad))?.[1] ?? "BELGE")}`;

/** Bir etiket. Tırnak içi `<` taşımaz: her başlangıç en çok bir sonraki etikete dek taranır, süre boyla doğru orantılıdır. */
const ETIKET = /<(?:[^<>"']|"[^"<]*"|'[^'<]*')*>/g;

/** Sayfa sırasıyla sekme adları (`[sekme]`) ve bağlantılar (`[null, adres, içi]`). */
function* parcalar(html: string): Generator<[string] | [null, string, string]> {
  let acik: { href: string; bas: number } | null = null;
  for (const e of html.matchAll(ETIKET)) {
    const etiket = e[0];
    if (/^<\/a\s*>/i.test(etiket)) {
      if (acik !== null) yield [null, acik.href, html.slice(acik.bas, e.index)];
      acik = null;
    } else if (/^<a\s/i.test(etiket)) {
      const href = /\shref="([^"]*)"/i.exec(etiket)?.[1];
      if (acik === null && href !== undefined) acik = { href, bas: e.index + etiket.length };
    } else {
      const sekme = /\sdata-w-tab="([^"]*)"/.exec(etiket)?.[1];
      if (sekme !== undefined) yield [sekme];
    }
  }
}

export function tcmbSatirlari(html: string): { ogeler: KurumBelgesi[]; okunamayan: number } {
  const bas = html.indexOf('id="tcmbMainContent"');
  const son = html.indexOf("</main>", bas);
  if (bas < 0 || son < 0) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_bos");
  const ogeler = new Map<string, KurumBelgesi>();
  const adsizlar = new Set<string>();
  const okunamayanlar = new Set<string>();
  let sekme = "";
  for (const [yeniSekme, href, ic] of parcalar(html.slice(bas, son))) {
    if (yeniSekme !== null) {
      sekme = yeniSekme;
      continue;
    }
    const ham = href!.replaceAll("&amp;", "&").trim();
    if (ham === "" || ham.startsWith("#") || /^javascript:/i.test(ham)) continue;
    const adres = URL.canParse(ham, ayar.adres) ? new URL(ham, ayar.adres).href : ham;
    const ad = htmlMetne(ic!).replace(/\s+/g, " ").trim();
    const sayfa = !BAGLANTI.test(adres) && adres.startsWith(MEVZUAT_KOKU) && !adres.includes("search+results");
    if (!sayfa && !BAGLANTI.test(adres)) {
      okunamayanlar.add(adres);
      continue;
    }
    if (ad === "") {
      adsizlar.add(adres);
      continue;
    }
    const kunye = belgeKunyesi("tcmb", sayfa ? SAYFA_AYARI : ayar, { sayi: null, esas: null, tarih: null, konu: null, adres, metin: ad });
    if (kunye?.tip !== "kurum_belgesi") okunamayanlar.add(adres);
    else if (!ogeler.has(adres)) ogeler.set(adres, { ...kunye, tur: turu(sekme, ad), metin_durumu: !sayfa && /\.pdf$/i.test(new URL(adres).pathname) ? "acilabilir" : "okunamadi" });
  }
  for (const adres of adsizlar) if (!ogeler.has(adres)) okunamayanlar.add(adres);
  return { ogeler: [...ogeler.values()], okunamayan: okunamayanlar.size };
}

export const tcmbAdaptoru: Adaptor = {
  ...temel,
  islemler: {
    ...temel.islemler,
    ara: async (istemci, govde) => {
      const bolum = (govde["bolum"] ?? "odeme") as Bolum;
      if (!Object.hasOwn(BOLUMLER, bolum)) throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak"); // adres yalnız bilinen bölümden kurulur
      const yanit = await istemci.metinAl("GET", bolumAdresi(bolum), { islem: "ara", basliklar: { accept: "text/html,application/xhtml+xml;q=0.9" }, yonlendirmeAzami: 0 });
      const { ogeler, okunamayan } = tcmbSatirlari(yanit.metin);
      if (ogeler.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_ogeleri_okunamadi");
      return AramaSonucu.parse({ ogeler, toplam: ogeler.length, uyarilar: okunamayan === 0 ? [] : ["ayristirma_kaymasi_olasi"], ...(okunamayan === 0 ? {} : { okunamayan_satir: okunamayan }) });
    },
  },
};
