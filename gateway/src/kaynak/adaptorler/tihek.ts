// TİHEK Kurul kararları (`sources/tihek.yaml`): ortak uyarlayıcı `liste-belge.ts`. Listenin satırları sayfada yoktur, sayfanın betiğinin (DataTables) çağırdığı uçtan JSON gelir. Metnin
// verilip verilmediğini manifest söyler: `metin: yok` iken `getir` istek atmadan `metin_verilmiyor` döner, `metin: tam` iken `tihekMetni` devrededir (verilen bölümler ve süzgeç: `../tihek-karari.ts`).

import { kurumKimligiCoz, listeAyari, sayiAnahtari } from "../../kurumlar";
import { farkUyarisi } from "../../liste-bilgisi";
import { manifestler } from "../../manifestler";
import { vekilCiftiOrtasi } from "../../metin-kesimi";
import { trKucuk } from "../../turkce";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import { kopyaUyarisiniDenetle } from "../kopya-uyarisi";
import { KISALTILDI, tihekKararMetni, tihekKunyesiniSuz, tihekSuz } from "../tihek-karari";
import { duzMetin, kararKunyesi, listeBelgeAdaptoru, type KurumEki, type ListeSatiri } from "./liste-belge";

const SITE = "https://www.tihek.gov.tr";
const SAYFA_SATIRI = 10;
/** Kurumun kısa özeti künyeye girer mi? Özet kararın metni gibi süzülür; süzgeçten kişi adı geçerse kapatan satır budur: `false` yazılınca yalnız karar türü verilir. Eski kayıtların nasıl silineceği izin belgesinde (§6). */
const OZET_VERILIR: boolean = true;
/** Tek ucu verilen aralığın öbür ucu: sitenin yarım aralığı nasıl okuduğu ölçülmedi. */
const [ILK_YIL, SON_YIL] = ["1900", "2100"];

/** Belge künyesini başında yazar; ilerideki `Karar Numarası` anılan başka bir kararındır. */
const BAS_KARAKTER = 1500;
/** Hemen ardında okunabilir numara yoksa grup boştur: ileride anılan numaraya bakılmaz. `Başvuru Numarası` ve `Toplantı Tarihi/Sayısı` satırları uymaz. */
const KARAR_NO = /Karar\s{1,4}(?:No|Numaras[ıi])(?!\p{L})\s{0,4}:?\s{0,4}([0-9]{4}\s?\/\s?[0-9]+)?/iu;

/** Künye tablosunun etiketi, küçük harfe çevrilmiş satırda; ikinci grup değeridir. */
const ETIKET = /^(başvuru n|toplantı t|karar n|başvuran|adres|muhatap)[^:0-9]{0,40}(?::\s*(.*))?$/u;
const NUMARA_SATIRI = /^[0-9]{4}\s?\/\s?[0-9]+$/;
/**
 * Belgenin künyesinde yazan karar numarası. Değeri etiketiyle aynı satırda değilse tablo iki sütun olarak okunmuştur: değersiz etiketlerin kaçıncısıysa etiketlerin ardındaki o satırdır. Önündeki değerler numara ya da gün
 * olmalı, ardında bir numara daha durmamalıdır; değilse sıra kaymıştır. Bilinmeyen etiketli tabloda numara ancak etiketin ardında tekse kabul edilir. Yoksa `null`: yandaki başvuru numarası karar numarası sanılmasın.
 */
function kararNosu(bas: string): string | null {
  const e = KARAR_NO.exec(bas);
  if (e === null || (e[1] !== undefined && !e[0].includes("\n"))) return e?.[1] ?? null;
  const s = trKucuk(bas).split("\n").map((x) => x.trim().replace(/^:\s*/, "")).filter((x) => x !== "");
  const ilk = s.findIndex((x) => ETIKET.test(x));
  const etiketler: string[] = [];
  let i = ilk;
  for (let x; i >= 0 && i < s.length && (x = ETIKET.exec(s[i]!)) !== null; i++) if ((x[2] ?? "") === "") etiketler.push(x[1]!);
  const sira = etiketler.indexOf("karar n");
  const no = (x: string | undefined): x is string => x !== undefined && NUMARA_SATIRI.test(x);
  if (sira === -1) {
    const numaralar = s.slice(s.findIndex((x) => x.startsWith("karar n")) + 1).filter(no);
    return numaralar.length === 1 ? numaralar[0]! : null;
  }
  const aday = s[i + sira];
  return no(aday) && !no(s[i + sira + 1]) && s.slice(i, i + sira).every((x) => /^[0-9][0-9 ./-]+$/.test(x)) ? aday : null;
}

/**
 * Kararın verilecek metni. `b.sayi` `null` ise yalnız belgenin bir karar olduğuna bakılır.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`kimlik_uyusmazligi`: belge başka bir karar. `ayristirma_kaymasi`/`kimlik_dogrulanamadi`: belgenin başında karar numarası yok ya da okunamıyor. `bolumler_okunamadi`: `tihekBolumleri`.
 *   `pdf_donusturulemedi`/`kopya_yasagi`: `kopyaUyarisiniDenetle`.
 */
export function tihekMetni(metin: string, b: { sayi: string | null }): string {
  const no = kararNosu(metin.slice(0, BAS_KARAKTER));
  if (no === null) throw new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi");
  if (b.sayi !== null && sayiAnahtari(no) !== sayiAnahtari(b.sayi)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  kopyaUyarisiniDenetle(metin);
  return duzMetin(tihekKararMetni(metin));
}

/** DataTables'ın sütun alanları, sayfanın betiğinin gönderdiği gibi. */
const sutun = (no: number, veri: string): Record<string, string> => {
  const ad = (alan: string): string => `columns[${no}]${alan}`;
  return { [ad("[data]")]: veri, [ad("[name]")]: "", [ad("[searchable]")]: "true", [ad("[orderable]")]: "false", [ad("[search][value]")]: "", [ad("[search][regex]")]: "false" };
};

const yazi = (deger: unknown): string => (typeof deger === "string" ? htmlMetne(deger).replace(/\s+/g, " ").trim() : "");
const soz = (deger: unknown): string => duzMetin(yazi(deger));
const NUMARA = /^\s*((?:19|20)[0-9]{2}\s?\/\s?[0-9]{1,5})(?![0-9])/;

/** `daire` alanının sınırı (`liste-belge.ts: METIN_AZAMI`). Kısaltmayı oraya bırakmayız: o «…» ekler, kurum da kapattığı adın yerine «…» yazar. */
const OZET_AZAMI = 400;
/** Uzunsa sözcük sınırında kesilir ve kesildiği yazılır. */
function kisaOzet(metin: string): string {
  if (metin.length <= OZET_AZAMI) return metin;
  const sinir = OZET_AZAMI - KISALTILDI.length;
  const bosluk = metin.lastIndexOf(" ", sinir);
  const son = bosluk > 0 ? bosluk : sinir;
  return metin.slice(0, vekilCiftiOrtasi(metin, son) ? son - 1 : son) + KISALTILDI;
}

/** Numara başlıktan (`2026/1299 Sayılı Kurul Kararı`), başlıkta yoksa yıl ve sayı alanlarından okunur. Karar dosyası yazmayan satırın adresi belge kalıbına uymaz: satır verilmez, uyarı düşer. */
function satir(o: Record<string, unknown>, ozet: boolean): ListeSatiri {
  const baslik = soz(o["baslik"]);
  const sayi = kurumKimligiCoz("tihek", NUMARA.exec(baslik)?.[1] ?? `${String(o["yil"])}/${String(o["sayi"])}`)?.sayi ?? null;
  const konu = kisaOzet([duzMetin(tihekKunyesiniSuz(yazi(o["konu"]))), ozet ? duzMetin(tihekSuz(yazi(o["aciklama"]))) : ""].filter((s) => s !== "").join(": "));
  const dosya = typeof o["karar"] === "string" ? encodeURIComponent(o["karar"].trim()) : "";
  return { sayi, esas: null, tarih: null, konu: konu || null, adres: `${SITE}/public/images/kararlar/${dosya}`, metin: baslik };
}

/** Harf büyüklüğü, `ı`/`i` farkı ve işaretler olmadan: sitenin araması da öyle eşleştiriyor olabilir. */
const katla = (metin: string): string => trKucuk(metin).replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");

/** Forma yazılan süzgece uymayan kararlar: alanın adı değişirse uç süzülmemiş listeyi döndürür. Yıl satırda yazar. Sözün yalnız özette aranıp aranmadığı bilinmez: bütün sözcükleri başlıkta, türde ve özette geçmeyen karar sayılır. */
function suzgecFarklari(data: readonly Record<string, unknown>[], arama: Readonly<Record<string, string>>): string[] {
  const { kelime = "", yil1, yil2 } = arama;
  const sozler = katla(kelime).match(/[\p{L}\p{N}]+/gu) ?? [];
  const baskaYilin = (o: Record<string, unknown>): boolean => {
    const yil = /^(?:19|20)[0-9]{2}$/.exec(soz(String(o["yil"] ?? "")))?.[0] ?? NUMARA.exec(soz(o["baslik"]))?.[1]?.slice(0, 4);
    return yil !== undefined && (yil < (yil1 ?? "") || yil > (yil2 ?? "9999"));
  };
  const sozsuz = (o: Record<string, unknown>): boolean => {
    const yazan = katla([o["baslik"], o["konu"], o["aciklama"]].map(soz).join(" "));
    return !sozler.every((s) => yazan.includes(s));
  };
  return ([["yil", baskaYilin], ["soz", sozsuz]] as const).flatMap(([alan, uymaz]) => {
    const uymayan = data.filter(uymaz).length;
    return uymayan === 0 ? [] : [farkUyarisi({ alan, uymayan, gelen: data.length })];
  });
}

function ucYaniti(yanit: string, arama: Readonly<Record<string, string>>, ozet: boolean): { satirlar: ListeSatiri[]; toplam: number | null; uyarilar: string[] } {
  let veri: unknown;
  try {
    veri = JSON.parse(yanit);
  } catch {
    veri = null;
  }
  const { data, recordsFiltered } = (veri ?? {}) as { data?: unknown; recordsFiltered?: unknown };
  if (!Array.isArray(data)) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_okunamadi");
  const ogeler = data.map((o: unknown) => (o ?? {}) as Record<string, unknown>);
  const toplam = Number.isSafeInteger(recordsFiltered) ? (recordsFiltered as number) : 0;
  return { satirlar: ogeler.map((o) => satir(o, ozet)), uyarilar: suzgecFarklari(ogeler, arama), toplam: toplam > 0 ? toplam : null }; // «0 kayıt» yokluk kanıtı sayılmaz: alan adı değişmiş bir form da 0 döndürebilir
}

export const tihekEkiKur = (ozet: boolean): KurumEki => ({
  kunye: kararKunyesi,
  isle: tihekMetni,
  /** Site yalnız yılla süzer: aralığın uçları yıla iner. */
  aramaAlanlari: ({ tarih_bas, tarih_bit }) => ({
    ...(typeof tarih_bas === "string" ? { yil1: tarih_bas.slice(0, 4) } : {}),
    ...(typeof tarih_bit === "string" ? { yil2: tarih_bit.slice(0, 4) } : {}),
  }),
  uc: {
    adres: `${SITE}/dinamik/ajax_kararlar.php?lang=0`,
    form: (arama, sayfa) => {
      const yillar = arama["yil1"] === undefined && arama["yil2"] === undefined ? { yil1: "", yil2: "" } : { yil1: ILK_YIL, yil2: SON_YIL };
      return {
        draw: "1",
        ...sutun(0, ""),
        ...sutun(1, "karar"),
        start: String((sayfa - 1) * SAYFA_SATIRI),
        length: String(SAYFA_SATIRI),
        "search[value]": "",
        "search[regex]": "false",
        kelime: "",
        ...yillar,
        konu: "",
        ...arama,
      };
    },
    satirlar: (yanit, arama) => ucYaniti(yanit, arama, ozet),
  },
});
export const tihekEki = tihekEkiKur(OZET_VERILIR);

export const tihekAdaptoru = listeBelgeAdaptoru("tihek", listeAyari("tihek", manifestler)!, tihekEki);
