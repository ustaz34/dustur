// Taraf tablosu okunan kaynakların (HCCH, UNTC) ortak parçası: manifestte sayılan sözleşmelerden konusu ya da kimliği uyanlar. Saf modül: ağ yok.

import { bolumSuz } from "../araclar/konu-terimleri";
import type { VeriSozlesmesi } from "../resmi-veri/kaynaklar";
import { AdaptorHatasi } from "./hata";

/** Sorgunun bütün sözleri adında, sözlerinde, numarasında ya da yılında geçenler. `ortak`: her sözleşmede geçmiş sayılan sözler (`Türkiye apostil sözleşmesine taraf mı` da bulunur). Sorgu yoksa hepsi. */
export function sozlesmelerde(sozlesmeler: readonly VeriSozlesmesi[], ortak: string, { metin, sayfa }: Record<string, unknown>): readonly VeriSozlesmesi[] {
  if (typeof sayfa === "number" && sayfa > 1) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
  if (typeof metin !== "string") return sozlesmeler;
  const samanlik = sozlesmeler.map((s) => ({ s, baslik: s.ad, govde: `${s.sozler} ${s.resmi_ad ?? ""} ${s.no} ${s.tarih.slice(0, 4)} ${ortak}` }));
  const uyan = new Set<object>(bolumSuz(samanlik, metin));
  return samanlik.filter((b) => uyan.has(b)).map(({ s }) => s);
}

export function sozlesmeBul(sozlesmeler: readonly VeriSozlesmesi[], cid: string): VeriSozlesmesi {
  const sozlesme = sozlesmeler.find((s) => String(s.cid) === cid);
  if (sozlesme === undefined) throw new AdaptorHatasi("http_404", "bagli_olmayan_sozlesme");
  return sozlesme;
}
