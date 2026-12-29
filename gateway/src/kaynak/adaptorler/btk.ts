// BTK Kurul kararları (`sources/btk.yaml`). Belge ortak yoldan açılır (`liste-belge.ts`); LİSTE burada okunur: bir satırda konu, karar günü ve numarası, daire, yayım günü ve PDF vardır. Yalnız GÖRÜNEN satır okunur:
// sayfanın betik yükünde kurum personelinin adı ve e-postası geçer, oradan yalnız sayfalamanın dört sayısı alınır. Adres yalnız `ayar.adres` ile `search` ve `page`dir; yönlendirme izlenmez (`/api/` robots ile yasaktır).

import { kurumKimligiCoz, listeAyari, type ListeBelgeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { damgasizMetin } from "../gizlilik";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import { kopyaUyarisiniDenetle } from "../kopya-uyarisi";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { belgeKunyesi, listeBelgeAdaptoru, trTarihOku } from "./liste-belge";

const BETIK = /<!--[\s\S]*?(?:-->|$)|<(script|style)[\s>][\s\S]*?(?:<\/\1\s*>|$)/gi;
/** Satırın etiketli alanı: `<span>Etiket</span><span>değer</span>`. */
const ALAN = (etiket: string): RegExp => new RegExp(`>${etiket}</span>\\s*<span[^<>]*>([^<]*)</span>`);
const [KARAR, DAIRE, YAYIM] = [ALAN("Karar tarihi ve no"), ALAN("İlgili Daire"), ALAN("Yayım Tarihi")];
const DOSYA = /<a\s[^<>]*?href="([^"]*)"/;
const META = /\\{0,3}"meta\\{0,3}":\{\\{0,3}"page\\{0,3}":(\d{1,7}),\\{0,3}"limit\\{0,3}":\d{1,4},\\{0,3}"total\\{0,3}":(\d{1,7}),\\{0,3}"totalPages\\{0,3}":\d{1,7}\}/;

const yazi = (html: string | undefined): string => (html === undefined ? "" : htmlMetne(html).replace(/\s+/g, " ").trim());

async function ara(ayar: ListeBelgeAyari, istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (["yil", "kimlik", "baslik"].some((alan) => govde[alan] !== undefined)) throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak");
  const sayfa = typeof govde["sayfa"] === "number" ? govde["sayfa"] : 1;
  const sorgu = govde["sayi"] ?? govde["metin"];
  const url = new URL(ayar.adres);
  if (typeof sorgu === "string") url.searchParams.set("search", sorgu);
  if (sayfa > 1) url.searchParams.set("page", String(sayfa));
  const yanit = await istemci.metinAl("GET", url.href, { islem: "ara", basliklar: { accept: "text/html" }, yonlendirmeAzami: 0 });

  const meta = META.exec(yanit.metin);
  if (sayfa > 1 && meta !== null && (sayfa - 1) * ayar.sayfa_satiri! >= Number(meta[2])) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
  // Site istenen sayfayı verdiğini yazmıyorsa birinci sayfa ikinci diye dönmesin.
  if (sayfa > 1 && Number(meta?.[1]) !== sayfa) throw new AdaptorHatasi("ayristirma_kaymasi", "sayfa_uygulanmadi");
  const gorunen = yanit.metin.replace(BETIK, " ");
  const parcalar = gorunen.slice(Math.max(0, gorunen.indexOf("<main"))).split("<h3").filter((p) => KARAR.test(p) || YAYIM.test(p));
  const kalip = new RegExp(ayar.baglanti, "u");
  const ogeler = parcalar.flatMap((p) => {
    const konu = yazi(/^[^<>]*>([\s\S]*?)<\/h3>/.exec(p)?.[1]);
    const [, gun, no] = /^\s*([0-9.]+) - (.+?)\s*$/.exec(yazi(KARAR.exec(p)?.[1])) ?? [];
    const sayi = kurumKimligiCoz("btk", no)?.sayi;
    const adres = DOSYA.exec(p)?.[1] ?? "";
    if (konu === "" || sayi == null || !kalip.test(adres)) return [];
    const ek = [["ilgili daire", yazi(DAIRE.exec(p)?.[1])], ["yayım", yazi(YAYIM.exec(p)?.[1])]].flatMap(([ad, deger]) => (deger === "" ? [] : [`${ad}: ${deger}`]));
    const kunye = belgeKunyesi("btk", ayar, { sayi, esas: null, tarih: trTarihOku(gun!), konu: ek.length === 0 ? konu : `${konu} (${ek.join("; ")})`, metin: "", adres });
    return kunye === null ? [] : [kunye];
  });

  const yazan = meta === null ? null : Number(meta[2]);
  if (ogeler.length === 0) {
    // Boş sonuç yalnız sayfanın kendi sayısı da sıfır diyorsa sonuçtur.
    if (parcalar.length === 0 && yazan === 0) return AramaSonucu.parse({ ogeler, toplam: 0, uyarilar: [] });
    throw new AdaptorHatasi("ayristirma_kaymasi", parcalar.length === 0 ? "liste_bos" : "liste_ogeleri_okunamadi");
  }
  // Bir satırın etiketi ya da başlık öğesi değişse de sayılsın: satır, etiket ve PDF bağlantısı sayılarının en büyüğü.
  const say = (kalibi: RegExp): number => [...gorunen.matchAll(kalibi)].length;
  const okunamayan = Math.max(parcalar.length, say(/>Karar tarihi ve no</g), dosyaliSatir(gorunen)) - ogeler.length;
  const uyarilar = okunamayan > 0 ? ["ayristirma_kaymasi_olasi"] : [];
  const toplam = yazan !== null && yazan >= ogeler.length ? yazan : null;
  if (toplam === null && ogeler.length >= ayar.sayfa_satiri!) uyarilar.push("sonuc_tavani_kesildi"); // toplam alt sınırdır
  return AramaSonucu.parse({ ogeler, toplam: toplam ?? (sayfa - 1) * ayar.sayfa_satiri! + ogeler.length, uyarilar, ...(okunamayan > 0 ? { okunamayan_satir: okunamayan } : {}) });
}

/** PDF bağlantısından sayılan satır. Bir satırın ek dosyası yeni satır değildir: öncekiyle arasında yeni bir başlık ya da «gün - numara» yazısı yoksa sayılmaz. Gövdeden önceki bağlantılar da sayılmaz. */
function dosyaliSatir(sayfa: string): number {
  const aralar = sayfa.slice(Math.max(0, sayfa.indexOf("<main"))).split(/href="[^"]*\/s3\/[^"]*"/g).slice(0, -1);
  return aralar.filter((ara, i) => i === 0 || /<h3|[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{4} - /.test(ara)).length;
}

/** PDF'in başında kendi numarası yazar. Başka numara yazıyorsa metin verilmez; hiç okunamıyorsa adres listenin satırınındır, metin verilir. */
const BASTAKI_NO = /Karar Sayısı\s{0,4}:\s{0,4}([0-9]{4}\/\p{L}{2}-[\p{L}0-9]{1,5}\/[0-9]{1,5})/u;
export function btkMetni(metin: string, b: { sayi: string | null; mime: string; eksik: boolean }): string {
  const belgenin = BASTAKI_NO.exec(metin.slice(0, 1000))?.[1];
  const anahtar = (no: string): string => kurumKimligiCoz("btk", no)?.kimlik ?? no;
  if (belgenin !== undefined && b.sayi !== null && anahtar(belgenin) !== anahtar(b.sayi)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  kopyaUyarisiniDenetle(metin);
  return damgasizMetin(metin, b);
}

const AYAR = listeAyari("btk", manifestler)!;
const ortak = listeBelgeAdaptoru("btk", AYAR, { isle: btkMetni, resimHerSayfada: true, yonlendirmesiz: true });
export const btkAdaptoru: Adaptor = { ...ortak, islemler: { ...ortak.islemler, ara: (istemci, govde) => ara(AYAR, istemci, govde) } };
