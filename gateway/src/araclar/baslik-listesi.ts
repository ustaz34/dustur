// Başlık listesi birkaç sayfaya bölünmüş kurumların (`bddk`, `tcmb`) ortak adımları: sayfaları sırayla okuyup bakılan ve bakılamayanı tutmak; sıralamaya anlam kolunu katmak ve bunu söylemek.

import { saatAl } from "../federasyon";
import { baslikAnlami } from "./baslik-anlami";
import { eksikSatir, listeOku, SAYFA_ISTEGI_PAYI_MS, sureVar, type Arama, type Liste, type Satir } from "./kurum-liste";
import type { KaynakSonucu } from "../tipler";

type Sayfalar<B extends string> = {
  /** Notlarda sayfanın adı: «… listesine bakılmadı», «… bölümü okunamadı». */
  adi: { yalin: string; yonelme: string };
  govde: (bolum: B) => Record<string, unknown>;
  adres: (bolum: B) => string;
  /** `bakılan …:` notundaki yazım. */
  yazim: (bolum: B, belge: number) => string;
  /** Önbellekteki liste yetmiyorsa canlı sayfa sorulur. */
  canli?: (l: Liste) => boolean;
};

export function sayfaOkuyucu<B extends string>(a: Arama, s: Sayfalar<B>) {
  const durum = {
    satirlar: new Map<string, Satir>(),
    okunan: [] as string[],
    bakilan: new Set<B>(),
    eksikler: [] as NonNullable<Arama["eksik"]>[],
    dusen: null as Extract<KaynakSonucu, { tamam: false }> | null,
    sureBitti: false,
    ekle: async (bolum: B): Promise<void> => {
      if (durum.bakilan.size > 0 && !sureVar(a, SAYFA_ISTEGI_PAYI_MS)) {
        durum.sureBitti = true;
        a.notlar.push(`${a.kurum}: süre yetmedi, ${bolum} ${s.adi.yonelme} bakılmadı`);
        return;
      }
      let l = await listeOku(a, s.govde(bolum));
      if (s.canli !== undefined && l.onbellekten && s.canli(l)) l = await listeOku(a, s.govde(bolum), true);
      if (!l.parca.tamam) {
        durum.dusen = l.parca;
        a.notlar.push(`${a.kurum}: ${bolum} ${s.adi.yalin} okunamadı (${l.parca.sebep}); resmî sayfa: ${s.adres(bolum)}`);
        return;
      }
      durum.bakilan.add(bolum);
      durum.okunan.push(s.yazim(bolum, l.satirlar.length));
      const eksik = eksikSatir({ kurum: a.kurum, ayar: a.ayar, adres: s.adres(bolum), bilgi: a.bilgi }, l.parca);
      if (eksik !== null) durum.eksikler.push(eksik);
      for (const satir of l.satirlar) durum.satirlar.set(satir.kimlik, satir);
    },
  };
  return durum;
}

export type AnlamDurumu = "katildi" | "hazir_degil" | "calismadi" | null;

/** Anlam puanı hazırsa `esle` onunla yeniden koşulur. `basliklar` gömülen metinlerdir. */
export async function anlamKat<T, S>(a: Arama, adaylar: readonly T[], oku: (s: T) => string, sorgu: string, esle: (anlam: (s: T) => number) => S): Promise<{ durum: AnlamDurumu; sonuc: S | null }> {
  const anlam = await baslikAnlami(a.ctx, adaylar.map(oku), sorgu, a.butce.bitis - saatAl(a.ctx).simdi(), a.kurum);
  return typeof anlam === "string" ? { durum: anlam, sonuc: null } : { durum: "katildi", sonuc: esle((s) => anlam.skor(oku(s))) };
}

/** `hazirlikOnemli`: söz kolunun sonucu zayıfken anlam sıralamasının henüz hazır olmadığı da söylenir. `yalnizAnlam`: sorgunun hiçbir sözü hiçbir başlıkta geçmediğinde verilen belge sayısı. */
export function anlamNotu(a: Arama, durum: AnlamDurumu, hazirlikOnemli: boolean, yalnizAnlam?: number): void {
  if (durum === "katildi" && yalnizAnlam !== undefined) a.notlar.push(`${a.kurum}: sorgunun hiçbir sözü hiçbir başlıkta geçmiyor; anlamca en yakın ${yalnizAnlam} belge verildi, ilgisiz olabilir`);
  else if (durum === "katildi") a.notlar.push(`${a.kurum}: sıralamaya anlam yakınlığı da katıldı; sözleri taşımayan başlık gelebilir`);
  else if (durum === "calismadi") a.notlar.push(`${a.kurum}: anlam sıralaması çalışmadı, yalnız başlık sözüyle sıralandı`);
  else if (durum === "hazir_degil" && hazirlikOnemli) a.notlar.push(`${a.kurum}: anlam sıralaması henüz hazır değil, yalnız başlık sözüyle sıralandı; vektörler hazırlanabilirse sonraki aramada katılır`);
}
