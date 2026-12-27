// Süre dosyalarının doğrulayıcısı (süre hesaplayıcısı tasarımı §4, §7). Elle çalıştırılır; CI'da çalışmaz, ağa çıkmaz.
//
//   node scripts/sureler-dogrula.mjs [dosya…]          sınar, dosyaya dokunmaz (dosya verilmezse bütün süreler, sayim ve tatil-gunleri)
//   node scripts/sureler-dogrula.mjs [dosya…] --yaz    sorunsuz dosyanın dayanaklarına yalnız `metin_sha256`, `dogrulama_tarihi` ve `dogrulama_kaynagi` yazar
//
// Kaynak, kural-dogrula'nın sabitlenmiş tohumudur (gateway/.tohum-onbellek/); önbellekte yoksa ya da bozuksa indirilmez, betik 2 ile çıkar.
//
// Her dayanakta:
//   1. Maddenin metni, arşive yazılırken geçtiği yoldan kurulur (`sureler/arsiv-metni.mjs`): iz, çalışan aracın gördüğü metnin izidir.
//   2. Alıntı maddede, adres fıkra gösteriyorsa o fıkrada aranır. Sınanamayan daraltma (fıkrası numarasız madde, bent) «bilgi» satırıyla yazılır.
//   3. Maddenin izi (`maddeIzi`) dosyada yazanla karşılaştırılır. Taslakta `--yaz` izi yeniler; öbür durumlarda yenilemez: metin farkını önce biri inceler. Tohumdan yeni damganın üzerine hiç yazılmaz.
// Süre dosyasında ayrıca derleyicinin sayı ve birim denetimi (`sureler/sayi.mjs`) koşar. 1–7'de alıntı, sayı ve iz bağlı uyum kuralındadır; o da sınanır ama kurala hiçbir şey yazılmaz.
//
// Çıkış kodu: 0 sorun yok · 1 en az bir sorun · 2 kullanım hatası, tohum yok ya da uyum kataloğu (kurallar.json) okunamadı.

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ALINTI_EN_AZ_BELIRTEC, belirtecDizisiVar, fikraMetni } from "./kural-dogrula/dogrulama.mjs";
import { kanitTarihi, TohumHatasi } from "./kural-dogrula/tohum.mjs";
import { yamala, YamaHatasi, yamlDizgesi } from "./kural-dogrula/yaml-yama.mjs";
import { DEPO_KOKU } from "./kurallar-ajv.mjs";
import { belgeOku, dayanaklariBul, dosyaAdi, DOSYALAR, kurallariOku, yolYaz } from "./sureler.mjs";
import { maddeBulucu, maddeIzi, normalMetin, tohumSatirlari } from "./sureler/arsiv-metni.mjs";
import { sayiDenetimi } from "./sureler/sayi.mjs";

const KAYNAK = "arsiv_tohum";

// --- madde ve alıntı --------------------------------------------------------------------------------------------------

/**
 * 2577 gibi eski kanunlar fıkraları «1. …» diye numaralar; `fikraMetni` yalnız «(1) …» yazımını tanır. Metin (başlıktan ve değişiklik notlarından sonra) «1.» ile başlamıyorsa
 * numaralar fıkranın değil sayılanlarındır (7201 m.7/a, 213 m.107/A): `null` döner.
 */
function noktaliFikrayiCevir(metin) {
  const bas = /^\s*(?:Madde\s+\S+\s*[-–—]\s*)?(?:\([^()\n]*\)\s*)*(?=1\.\s)/iu.exec(metin)?.[0];
  return bas === undefined ? null : `${bas}\n${metin.slice(bas.length)}`.replace(/^(\d{1,3})\.(?=\s)/gmu, "($1)");
}

/** @returns {Promise<{ iz: string | null, sorun: string | null, bilgiler: string[] }>} */
async function dayanakSina(d, maddeBul) {
  const { metin, fikra, bent, sorun } = maddeBul(d.tr_uri);
  if (sorun !== undefined) return { iz: null, sorun, bilgiler: [] };
  const iz = await maddeIzi(metin);
  let aranan = metin;
  const bilgiler = [];
  if (fikra !== undefined) {
    let f = fikraMetni(metin, fikra);
    const cevrilmis = f.durum === "numarasiz" ? noktaliFikrayiCevir(metin) : null;
    if (cevrilmis !== null) f = fikraMetni(cevrilmis, fikra);
    if (f.durum === "yok") return { iz, sorun: `maddede ${fikra}. fıkra yok`, bilgiler };
    if (f.durum === "bulundu") aranan = f.metin;
    else bilgiler.push(`maddenin fıkraları numarasız: alıntı maddenin bütününde arandı, ${fikra}. fıkrada olduğu sınanmadı`);
  }
  if (bent !== undefined) bilgiler.push(`alıntının b-${bent} bendinde olduğu sınanmadı`);
  const alinti = normalMetin(d.alinti);
  if (alinti.split(" ").length < ALINTI_EN_AZ_BELIRTEC) return { iz, sorun: "alıntı bir şey kanıtlamayacak kadar kısa", bilgiler };
  return { iz, sorun: belirtecDizisiVar(normalMetin(aranan), alinti) ? null : "alıntı metinde birebir geçmiyor", bilgiler };
}

// --- dosya ------------------------------------------------------------------------------------------------------------

const izSorunu = "metin_sha256 maddenin izini tutmuyor";

/** 1–7: sayının okunduğu uyum kuralının aynı adresteki alıntıları ve izi. Kuralın, parametrenin ya da alıntının yokluğunu `sayiDenetimi` bildirir. */
async function kuraliSina(kaynak, alan, maddeBul, kurallar) {
  const kural = kurallar.find((k) => k.kimlik === kaynak.kural);
  const dayanaklar = kural?.dayanaklar.filter((d) => d.tr_uri === kaynak.tr_uri) ?? [];
  const sorunlar = [];
  for (const d of dayanaklar) {
    const { iz, sorun } = await dayanakSina(d, maddeBul);
    if (sorun !== null) sorunlar.push(`${alan}: ${kaynak.kural} kuralında ${sorun}`);
    else if (iz !== d.metin_sha256) sorunlar.push(`${alan}: ${kaynak.kural} kuralında ${izSorunu}`);
  }
  return { alinti: dayanaklar.length, sorunlar };
}

/** @returns {Promise<{ alinti: number, sorunlar: string[], bilgiler: string[], yeni: string | null }>}  `yeni`: `--yaz`da dosyanın yeni metni; yazılacak bir şey yoksa ya da sorun varsa `null` */
async function dosyayiSina(yol, ad, { maddeBul, kurallar, bugun, yaz }) {
  const { belge, hatalar } = belgeOku(yol, ad);
  if (belge === undefined) return { alinti: 0, sorunlar: hatalar, bilgiler: [], yeni: null };
  const dayanaklar = dayanaklariBul(belge);
  const sorunlar = [];
  const bilgiler = [];
  const degisiklikler = [];
  let alinti = dayanaklar.length;
  const kanit = kanitTarihi(KAYNAK, bugun);
  for (const { d, yol: yer } of dayanaklar) {
    const { iz, sorun, bilgiler: notlar } = await dayanakSina(d, maddeBul);
    bilgiler.push(...notlar.map((b) => `${yolYaz(yer)}: ${b}`));
    const izTutuyor = d.metin_sha256 === iz;
    const tohumdanYeni = d.dogrulama_tarihi !== null && d.dogrulama_tarihi > kanit;
    if (sorun !== null) sorunlar.push(`${yolYaz(yer)}: ${sorun}`);
    else if (d.metin_sha256 !== null && !izTutuyor && !(yaz && belge.durum === "taslak")) sorunlar.push(`${yolYaz(yer)}: ${izSorunu}`);
    else if (d.metin_sha256 !== null && !izTutuyor && tohumdanYeni) sorunlar.push(`${yolYaz(yer)}: ${izSorunu}; ${d.dogrulama_tarihi} damgası tohumdan (${kanit}) yeni, üzerine yazılmadı`);
    else if (!izTutuyor || d.dogrulama_kaynagi === null || d.dogrulama_tarihi === null || d.dogrulama_tarihi < kanit) {
      const alanlar = { metin_sha256: [iz, yamlDizgesi(iz)], dogrulama_tarihi: [kanit, kanit], dogrulama_kaynagi: [KAYNAK, KAYNAK] };
      for (const [alan, [deger, yazim]] of Object.entries(alanlar)) degisiklikler.push({ yol: [...yer, alan], deger, yazim });
    }
  }
  const sayi = sayiDenetimi(belge, kurallar);
  sorunlar.push(...sayi.hatalar);
  bilgiler.push(...sayi.uyarilar);
  for (const alan of ["sayi_kaynagi", "ikinci_sinir"]) {
    if (belge[alan] === undefined) continue;
    const kural = await kuraliSina(belge[alan], alan, maddeBul, kurallar);
    alinti += kural.alinti;
    sorunlar.push(...kural.sorunlar);
  }
  let yeni = null;
  if (yaz && sorunlar.length === 0 && degisiklikler.length > 0) {
    try {
      yeni = yamala(readFileSync(yol, "utf-8"), degisiklikler);
    } catch (hata) {
      if (!(hata instanceof YamaHatasi)) throw hata;
      sorunlar.push(`doğrulama alanları yazılamadı (${hata.kod}): dayanaklarda YAML takma adı (&, *) olmamalı`);
    }
  }
  return { alinti, sorunlar, bilgiler, yeni };
}

// --- komut satırı -----------------------------------------------------------------------------------------------------

const KONSOL = { yaz: (s) => console.log(s), hata: (s) => console.error(s) };
const bugunIstanbul = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

/** İkinci bağımsız değişken yalnız testler içindir. @returns {Promise<number>} çıkış kodu */
export async function main(argumanlar, { satirlariOku = tohumSatirlari, bugun = bugunIstanbul, cikti = KONSOL, kok: depo = DEPO_KOKU } = {}) {
  const yaz = argumanlar.includes("--yaz");
  const verilen = argumanlar.filter((a) => a !== "--yaz").map((a) => resolve(a));
  // ceza-yollari'nda dayanak yoktur
  const dosyalar = verilen.length > 0 ? verilen : DOSYALAR.filter((ad) => ad !== "ortak/ceza-yollari").map((ad) => join(depo, "sureler", `${ad}.yaml`));
  const yabanci = dosyalar.find((yol) => dosyaAdi(yol) === undefined);
  if (yabanci !== undefined) {
    cikti.hata(`süre dosyası değil: ${yabanci} (kullanım: node scripts/sureler-dogrula.mjs [dosya…] [--yaz])`);
    return 2;
  }
  let maddeBul;
  try {
    maddeBul = maddeBulucu(await satirlariOku());
  } catch (hata) {
    if (!(hata instanceof TohumHatasi)) throw hata;
    cikti.hata(`${hata.kod}: gateway/.tohum-onbellek/ altındaki kanun metni dosyası eksik ya da bozuk; betik indirmez`);
    return 2;
  }

  let alinti = 0;
  let sorunlu = 0;
  for (const yol of dosyalar) {
    const ad = dosyaAdi(yol);
    const kok = resolve(yol.slice(0, -`/sureler/${ad}.yaml`.length));
    const { kurallar, hata } = kurallariOku(kok);
    if (hata !== undefined) {
      cikti.hata(hata);
      return 2;
    }
    const s = await dosyayiSina(yol, ad, { maddeBul, kurallar, bugun: bugun(), yaz });
    for (const b of s.bilgiler) cikti.yaz(`${ad}.yaml: bilgi: ${b}`);
    for (const h of s.sorunlar) cikti.hata(`${ad}.yaml: ${h}`);
    if (s.yeni !== null) writeFileSync(yol, s.yeni);
    if (s.sorunlar.length > 0) sorunlu++;
    else cikti.yaz(`${ad}.yaml: tamam (${s.alinti} alıntı)${s.yeni === null ? "" : "; doğrulama alanları yazıldı"}`);
    alinti += s.alinti;
  }
  cikti.yaz(`${dosyalar.length} dosya, ${alinti} alıntı; ${sorunlu === 0 ? "sorun yok" : `${sorunlu} dosyada sorun var`}`);
  return sorunlu === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main(process.argv.slice(2));
