// TÜFE oranları (`sources/tufe.yaml`), `resmi_veri` aracının kaynağı: TCMB'nin tüketici fiyatları sayfasındaki tek tablo (ay, yıllık % değişim, aylık % değişim).
//
// - `ara({})` → BÜTÜN aylar, en yenisi başta; ay seçmek (`resmi-veri/tufe-sorgu.ts`) ve yirmişer vermek aracındır (`resmi-veri/kaynaklar.ts: BUTUN_LISTE`). Liste tek kayıt olarak saklanır, kanarya bütün tabloyu görür.
//
// YANLIŞ ORAN en kötü sonuçtur: başlık, sütun sırası ya da satır biçimi değiştiyse tablo hiç okunmaz; hesabın 24 ayından biri eksikse oran yazılmaz.
//
// ON İKİ AYLIK ORTALAMA tabloda yoktur: `oran(t) = Σ w(i)·y(t−i) / Σ w(i)`, `i = 0…11`; `y` yıllık % değişim, `w(i)` `t−i−12` ayının aylık değişimlerden zincirlenen endeksi. Endeks ortalamalarının oranıyla cebirsel
// olarak aynıdır, ama iki basamağa yuvarlanmış aylık değerlerin hatası birikmez.

import { manifestler } from "../../manifestler";
import { BUTUN_LISTE, ORTALAMA_NOTU, veriAyari } from "../../resmi-veri/kaynaklar";
import { ayAdi, AYLAR, ayYazimi } from "../../resmi-veri/tufe-sorgu";
import { ResmiVeri } from "../../tipler";
import { AdaptorHatasi } from "../hata";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { tabloSatirlari } from "../tablo";

const KAYNAK = "tufe";
const VERI = veriAyari(KAYNAK, manifestler)!;
const ADRES = BUTUN_LISTE[KAYNAK]!;
const BASLIKLAR = ["Ay-Yıl", "TÜFE (Yıllık % Değişim)", "TÜFE (Aylık % Değişim)"] as const;
const ASGARI_AY = 24;
/** Yıllık değerin zincirden hesaplanandan en çok ayrılabileceği (puan). ÖLÇÜLDÜ (29 Aralık 2026): gerçek tabloda en büyük fark 0,037. */
const ZINCIR_PAYI = 0.1;

/** Ayın sıra numarası `yil * 12 + ay - 1`: ardışık aylar ardışık sayıdır. */
type Degerler = { yillik: number; aylik: number };
type Tablo = ReadonlyMap<number, Degerler>;

const sayiYaz = (s: number): string => s.toFixed(2).replace(".", ",");

function tabloOku(html: string): Tablo {
  const kayma = (ne: string): AdaptorHatasi => new AdaptorHatasi("ayristirma_kaymasi", ne);
  const tablo = tabloSatirlari(html, BASLIKLAR);
  if (tablo === null || tablo.sutunlar.some((s, i) => s !== i)) throw kayma("tablo_yok");
  const aylar = new Map<number, Degerler>();
  for (const satir of tablo.satirlar) {
    const ay = /^(0[1-9]|1[0-2])-(20\d\d)$/.exec(satir[0]!);
    if (ay === null || satir.length !== BASLIKLAR.length || !satir.slice(1).every((h) => /^-?\d{1,3}(?:\.\d{1,2})?$/.test(h))) throw kayma("satir_bicimi");
    const n = Number(ay[2]) * 12 + Number(ay[1]) - 1;
    if (aylar.has(n)) throw kayma("yinelenen_ay");
    aylar.set(n, { yillik: Number(satir[1]), aylik: Number(satir[2]) });
  }
  if (aylar.size < ASGARI_AY) throw kayma("kisa_tablo");
  return aylar;
}

/** Yıllık değeri, on iki aylık değişimin zinciriyle uyuşmayan ay. Zincir kurulamıyorsa uyuşmazlık da söylenemez. */
function kuskulu(t: Tablo, n: number): boolean {
  let zincir = 1;
  for (let m = n - 11; m <= n; m++) {
    const ay = t.get(m);
    if (ay === undefined) return false;
    zincir *= 1 + ay.aylik / 100;
  }
  return Math.abs((zincir - 1) * 100 - t.get(n)!.yillik) > ZINCIR_PAYI;
}

function ortalama(t: Tablo, n: number): { oran: number } | { neden: string } {
  for (let m = n - 23; m <= n; m++) if (!t.has(m)) return { neden: `gerekli 24 ay tabloda kesintisiz yok (${ayYazimi(m)} eksik)` };
  for (let m = n - 11; m <= n; m++) if (kuskulu(t, m)) return { neden: `${ayYazimi(m)} yıllık değişimi aylık değişimlerin zinciriyle uyuşmuyor` };
  let [endeks, toplam, agirliklar] = [100, 0, 0];
  for (let m = n - 23; m <= n - 12; m++) {
    if (m > n - 23) endeks *= 1 + t.get(m)!.aylik / 100;
    toplam += endeks * t.get(m + 12)!.yillik;
    agirliklar += endeks;
  }
  return { oran: toplam / agirliklar };
}

function ogeKur(t: Tablo, n: number): ResmiVeri {
  const { yillik, aylik } = t.get(n)!;
  const o = ortalama(t, n);
  const oran = "oran" in o ? sayiYaz(o.oran) : null;
  return ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${ayYazimi(n)}`,
    kurum: "Türkiye İstatistik Kurumu (TCMB tablosundan)",
    veri_turu: VERI.tur,
    tarih: null,
    baslik: `TÜFE ${AYLAR[n % 12]} ${Math.floor(n / 12)} (${ayAdi(n + 1)} kira artış oranı olarak anılır): yıllık %${sayiYaz(yillik)}, aylık %${sayiYaz(aylik)}${oran === null ? "" : `, on iki aylık ortalama %${oran} (hesaplanan)`}`,
    metin_durumu: "verilmiyor",
    resmi_link: ADRES,
    bilgi: {
      ay: ayYazimi(n),
      kira_ayi: ayYazimi(n + 1),
      yillik_degisim: sayiYaz(yillik),
      aylik_degisim: sayiYaz(aylik),
      ...("neden" in o ? { [ORTALAMA_NOTU]: o.neden } : { on_iki_aylik_ortalama: oran!, on_iki_aylik_ortalama_turu: "hesaplanan" }),
    },
  });
}

// --- işlem -----------------------------------------------------------------------------------------------------------

async function ara(istemci: KaynakIstemcisi): Promise<AramaSonucu> {
  const { metin: html } = await istemci.metinAl("GET", ADRES, { islem: "ara", basliklar: { accept: "text/html,application/xhtml+xml;q=0.9" } });
  const tablo = tabloOku(html);
  const aylar = [...tablo.keys()].sort((a, b) => b - a);
  // Arada atlanmış ay ya da zincirle uyuşmayan yıllık değer: tablo kaymış olabilir.
  const kayma = aylar[0]! - aylar.at(-1)! + 1 !== aylar.length || aylar.some((n) => kuskulu(tablo, n));
  return AramaSonucu.parse({ ogeler: aylar.map((n) => ogeKur(tablo, n)), toplam: aylar.length, uyarilar: kayma ? ["ayristirma_kaymasi_olasi"] : [] });
}

export const tufeAdaptoru: Adaptor = { kimlik: KAYNAK, islemler: { ara }, kanaryaAlanlari: () => ["baslik"] };
