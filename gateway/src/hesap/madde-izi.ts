// Madde izi (tasarım §7): dayanak adresinden arşivdeki parça anahtarı, arşiv parçalarından madde metni ve metnin parmak izi. Saftır: ağ, D1 ve saat yok.
//
// İzi hesaplayan tek yer burasıdır; süre dosyalarının doğrulayıcısı (`scripts/sureler-dogrula.mjs`) da bu işlevleri kullanır. Uyum kurallarının `metin_sha256`sı da bu izdir;
// yalnız `scripts/kural-dogrula.mjs` maddenin sonundaki bölüm başlığını atmaz (bugünkü 55 maddenin hiçbirinde yok).

import { baslikOlabilir } from "../araclar/kenar-basligi";
import { adresMaddesi, maddeDizini, maddeNoCoz } from "../araclar/madde-ayikla";
import { normalMetin } from "../arsiv/normal";
import { sha256Hex } from "../ozet";
import { ayristir, uret } from "../tr-uri";

/**
 * Dayanak adresi → arşivdeki belgenin adresi ve parçanın `madde_no`su (`arsiv/parcala.ts` biçimi): `tr://kanun/7201/m7-a/f4` → `tr://kanun/7201`, `7_a`. Fıkra ve bent atılır. Maddesiz adres ve kanun dışı türler (arşivde
 * numaralarıyla durmazlar) `null`dur. Adres Türkçe harfi taşımaz: 53/Ç buradan gösterilemez, `m53-c` 53/C'dir.
 */
export function maddeAnahtari(tr_uri: string): { belge: string; madde: string } | null {
  const u = ayristir(tr_uri);
  const { no, onek, madde } = u?.parcalar ?? {};
  if (u?.tur !== "kanun" || no === undefined || madde === undefined) return null;
  return { belge: uret({ tur: "kanun", parcalar: { no } }), madde: [...(onek === undefined ? [] : [onek]), madde].join("_").replaceAll("-", "_") };
}

/** Maddenin yanıtta yazılan adı: `6698 m.18`, `7201 m.7/A`, `6698 geçici m.3`. Kanun maddesi olmayan adres olduğu gibi döner. */
export function maddeAdi(tr_uri: string): string {
  const u = ayristir(tr_uri);
  const no = u?.tur === "kanun" ? maddeNoCoz(adresMaddesi(u.parcalar)) : null;
  return no === null ? tr_uri : `${u!.parcalar["no"]} ${no.onek === "" ? "" : `${no.onek} `}m.${no.sayi}${no.harf === "" ? "" : `/${no.harf}`}`;
}

const BOLUM_SOZU = "(?:FASIL|BÖLÜM|KISIM|KİTAP|BAP|AYIRIM|AYRIM)";
/** Tek başına duran, büyük harfli bölüm satırı: `İKİNCİ FASIL`, `ON BİRİNCİ BÖLÜM[75]`, `BÖLÜM : 2`, `KISIM - II`. Numarası önde olan (`VII. BÖLÜM`) tanınmaz. */
const BOLUM_SATIRI = new RegExp(`^(?:(?:[A-ZÇĞİÖŞÜ]+ )?[A-ZÇĞİÖŞÜ]+NC[IİUÜ] ${BOLUM_SOZU}|${BOLUM_SOZU}(?: ?[:–-] ?| )(?:[0-9]{1,3}|[IVXLC]{1,7}))(?: ?\\[[0-9]{1,3}\\])*$`, "u");
/** Bölüm başlığının altındaki değişiklik notu: `(Değişik kısım başlığı: 20/6/2001-4684/10 md.)`, `(…)[42]`. Fıkra numarasıyla başlayan satır değildir. */
const BASLIK_NOTU = /^\((?![0-9]{1,2}\)).*\)(?: ?\[[0-9]{1,3}\])*$/u;
/** Bölüm satırı sondan en çok bu kadar dolu satırda aranır: iç içe dört bölüm başlığı ve adları (`araclar/kenar-basligi.ts` `BOLUM_BAKIS`). */
const BOLUM_BAKIS = 8;

/**
 * Maddenin sonunda kalan bölüm başlığı (`İKİNCİ FASIL` / `Tebligat Esasları`) atılır: kaynak onu sonraki maddenin üstüne yazar, parçalayıcı bu maddede bırakır; tohum metinlerinin çoğunda yoktur. Atılması için bölüm satırından sona
 * kadar her satırın başlık ya da başlık notu olması gerekir; ardında hüküm ya da cetvel duran satır metindir.
 */
function bolumBasliginiAt(madde: string): string {
  const satirlar = madde.split("\n");
  let son = satirlar.length;
  for (let i = satirlar.length - 1, bakilan = 0; i > 0 && bakilan < BOLUM_BAKIS; i--) {
    const satir = satirlar[i]!.trim();
    if (satir === "") continue;
    if (BOLUM_SATIRI.test(satir)) son = i;
    else if (!baslikOlabilir(satir) && !BASLIK_NOTU.test(satir)) break;
    bakilan++;
  }
  return satirlar.slice(0, son).join("\n").trimEnd();
}

/**
 * Bir maddenin arşiv parçaları → madde metni: `sira` ile birleşir, kenar başlığı atılıp madde satırından (`MADDE 5 –`) başlatılır, sonunda kalan bölüm başlığı atılır. Madde satırı yoksa `null`.
 */
export function maddeMetni(parcalar: readonly { sira: number; ham: string }[]): string | null {
  const metin = parcalar
    .toSorted((a, b) => a.sira - b.sira)
    .map((p) => p.ham)
    .join("\n");
  const baslik = maddeDizini(metin, true).basliklar[0];
  return baslik === undefined ? null : bolumBasliginiAt(metin.slice(baslik.ofset).trimStart());
}

/**
 * Madde metninin parmak izi: `normalMetin`in SHA-256'sı (64 hane). Boşluk, noktalama, şapka ve büyük/küçük harf farkı izi değiştirmez. İzin görmediği GERÇEK değişiklikler de vardır, çünkü `normalMetin` arama içindir: `%2,5` → `‰2,5`,
 * `1.000` → `1 000`, kesme işaretinden sonraki ek (`15'inden` → `15'ine`), sayılı madde göndermesinin eki (`5 inci maddesine` → `maddesinde`), maskelenen 11 haneli sayı ve telefon, kaldırılan sayının
 * yerine aynı numaralı dipnot (`1 ay` → `(…)[1] ay`). Bu sonuncusu dışında süre sayıları izi değiştirir: `yedi` → `sekiz`, `3,5` → `35`.
 */
export const maddeIzi = (metin: string): Promise<string> => sha256Hex(normalMetin(metin));

/**
 * Kaydırılabilen dipnot imi: `başvurulamaz. [31]`. Yerel 915 kanundaki 7.184 ayraçlı sayının hepsi dipnottur (kanun boyunca hep artar). Yerinde bir sayı durmuş olabilecek im kaydırılmaz, yoksa kaldırılan ya da değişen sayı
 * dipnot kayması sanılır: kaldırılan ibarenin ardındaki ya da önündeki (`15 gün` → `(…)[18] gün`, `[18] (…) gün`; iz `(…)` ile noktalamayı görmez, araya girseler de), harf ve boşluktan, açılan ayraçtan ya da yüzdeden sonraki, ardında süre birimi olan.
 * Bedeli: dipnotlu 4.337 maddenin 764'ü yalnız dipnotu kaysa da «değişti» sayılır (hepsinde kaldırılmış ibare var). Süre dayanakları ve tatil listesi bunların arasında değildir.
 */
const DIPNOT_IMI = /(?<!\p{L}\s+|[(%]\s*|\([\s….]+\)(?:[^\p{L}\p{N}]|\[[0-9]{1,3}\])*)\[([0-9]{1,3})\](?!\s*(?:iş\s*)?(?:gün|hafta|ay|yıl|sene|saat|dakika)|(?:[^\p{L}\p{N}]|\[[0-9]{1,3}\])*\([\s….]+\))/gu;
/** Dipnot numarası en çok bu kadar kaymış olabilir. Büyüdükçe değişen maddenin denetimi uzar (en çok `2n` iz). */
const DIPNOT_KAYMASI_AZAMI = 10;

/**
 * Metin beklenen izi veriyor mu? Dipnotlar kanun boyunca numaralanır ve numara ize girer: önceki bir maddeye dipnot eklenince bu maddenin metni değişmeden bütün numaraları aynı miktarda kayar. İz tutmazsa imler birlikte kaydırılarak
 * yeniden denenir. Maddeye dipnot eklenmesi ya da imlerin farklı miktarda kayması değişikliktir.
 */
export async function izTutuyor(metin: string, beklenen: string): Promise<boolean> {
  if ((await maddeIzi(metin)) === beklenen) return true;
  const nolar = Array.from(metin.matchAll(DIPNOT_IMI), (m) => Number(m[1]));
  if (nolar.length === 0) return false;
  for (let k = 1; k <= DIPNOT_KAYMASI_AZAMI; k++) {
    for (const fark of [k, -k]) {
      if (Math.min(...nolar) + fark < 1) continue; // `[-2]` izde `2` olurdu
      if ((await maddeIzi(metin.replace(DIPNOT_IMI, (_, no: string) => `[${Number(no) + fark}]`))) === beklenen) return true;
    }
  }
  return false;
}
