// kural-dogrula: kural dosyasına YÜZEYSEL yama. `yaml` belge API'si değerlerin yerini (aralığını) bulur; kaynak metne yalnız o aralıklar yazılır.
// Böylece yorumlar, anahtar sırası, girinti, satır sonları (CRLF dahil), BOM ve dokunulmayan değerlerin yazımı BAYT BAYT aynı kalır
// (`doc.toString()` ile bütün dosyayı yeniden yazmak katlanmış `>` bloklarını, uzun dizgeleri ve boşlukları yeniden biçimler).
//
// Yama sonrası güvence: sonuç yeniden ayrıştırılır; hatasızdır ve JS karşılığı, özgün karşılığa YALNIZ istenen değişiklikler uygulanmış hâlidir.
// Değilse hiçbir şey yazılmaz (`YamaHatasi`).

import { isDeepStrictEqual } from "node:util";
import { isScalar, parseDocument } from "yaml";

export class YamaHatasi extends Error {
  constructor(kod) {
    super(kod);
    this.name = "YamaHatasi";
    this.kod = kod;
  }
}

const BOM = "\uFEFF";

/** Dizenin YAML'a düz yazılabildiği (tırnaksız ve türü dizge kalan) basit durumlar dışında çift tırnaklıdır. */
export function yamlDizgesi(deger) {
  return JSON.stringify(deger); // JSON dizgesi geçerli bir YAML çift tırnaklı dizgesidir
}

const kopya = (nesne) => structuredClone(nesne);

function degeriYerlestir(nesne, yol, deger) {
  let imlec = nesne;
  for (const anahtar of yol.slice(0, -1)) imlec = imlec[anahtar];
  imlec[yol[yol.length - 1]] = deger;
}

/** `anahtar:` yazımındaki iki noktanın hemen sonrası (boş değerin eklenecek yeri). Anahtar bulunamaz ya da iki nokta anahtara bitişik değilse `YamaHatasi`. */
function ikiNoktaSonrasi(belge, yol, govde) {
  const ust = belge.getIn(yol.slice(0, -1), true);
  const cift = ust?.items?.find((c) => c?.key?.value === yol[yol.length - 1]);
  const anahtarSonu = cift?.key?.range?.[1];
  if (typeof anahtarSonu !== "number" || govde[anahtarSonu] !== ":") throw new YamaHatasi("yama_bos_deger_yeri_bulunamadi");
  return anahtarSonu + 1;
}

/**
 * @param {string} kaynak  dosya metni
 * @param {{ yol: (string|number)[], deger: string|number|boolean|null, yazim: string }[]} degisiklikler
 *   `yol`: belge içi yol (`["dayanaklar", 0, "metin_sha256"]`); `deger`: yeni JS değeri (doğrulama için); `yazim`: kaynağa yazılacak YAML metni (tek satır).
 * @returns {string} yamalanmış metin (değişiklik yoksa özgün metin)
 */
export function yamala(kaynak, degisiklikler) {
  const bomVar = kaynak.startsWith(BOM);
  const govde = bomVar ? kaynak.slice(1) : kaynak;
  const belge = parseDocument(govde);
  if (belge.errors.length > 0) throw new YamaHatasi("yaml_gecersiz");

  const duzenlemeler = [];
  for (const { yol, yazim } of degisiklikler) {
    if (/[\r\n]/.test(yazim)) throw new YamaHatasi("yama_cok_satirli");
    const dugum = belge.getIn(yol, true);
    if (!isScalar(dugum) || dugum.range == null) throw new YamaHatasi("yama_dugumu_skaler_degil");
    const [bas, son] = dugum.range;
    if (bas === son) {
      // Boş değer (`anahtar:`): düğümün aralığı güvenilmezdir (satır sonu yorumu varsa yorumun başına düşer). Ekleme noktası, anahtarın hemen ardındaki iki noktanın sonrasıdır.
      const nokta = ikiNoktaSonrasi(belge, yol, govde);
      duzenlemeler.push({ bas: nokta, son: nokta, metin: ` ${yazim}` });
    } else {
      duzenlemeler.push({ bas, son, metin: yazim });
    }
  }
  duzenlemeler.sort((a, b) => b.bas - a.bas);
  for (let i = 1; i < duzenlemeler.length; i++) {
    if (duzenlemeler[i].son > duzenlemeler[i - 1].bas) throw new YamaHatasi("yama_cakisiyor");
  }
  let sonuc = govde;
  for (const d of duzenlemeler) sonuc = sonuc.slice(0, d.bas) + d.metin + sonuc.slice(d.son);

  // Doğrulama: yamalı belge = özgün belge + yalnız istenen değişiklikler.
  const beklenen = kopya(belge.toJS());
  for (const { yol, deger } of degisiklikler) degeriYerlestir(beklenen, yol, deger);
  const yeni = parseDocument(sonuc);
  if (yeni.errors.length > 0 || !isDeepStrictEqual(yeni.toJS(), beklenen)) throw new YamaHatasi("yama_dogrulanamadi");

  return (bomVar ? BOM : "") + sonuc;
}
