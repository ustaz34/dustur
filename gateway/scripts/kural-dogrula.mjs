// Kural doğrulama hattı (uyum katmanı spec §5.6, adım 2). GELİŞTİRME ANINDA ELLE çalıştırılır; CI'da çalışmaz.
//
//   node scripts/kural-dogrula.mjs <kural-yolu | dizin>… [--kapi <url>] [--taze] [--siki] [--yenile]
//   (HUKUK_MCP_TOKEN yalnız --kapi ile gerekir; ortam değişkeninden okunur, komut satırından VERİLEMEZ)
//
// Her dayanak için (kuralın `dayanaklar[]` kayıtları VE `istisnalar[].dayanak` kayıtları; ikisi de AYNI biçimde sınanır ve damgalanır):
//   1. `tr_uri` ayrıştırılır (src/tr-uri.ts `ayristir`).
//   2. Madde metni önce SABİTLENMİŞ CC0 tohumdan (Deniz1923/turk-hukuku-endeksi; `kural-dogrula/tohum.mjs`) okunur: ağsız, kaynak siteye gitmez.
//      Tohumda yoksa (ya da belirsizse) ve `--kapi` verildiyse yayındaki kapıdan `mevzuat_getir`/`kurum_karari_getir` ile (`kural-dogrula/kapi.mjs`; ≥ 3,5 sn aralık, ≤ 50 çağrı).
//   3. Madde metni ve alıntı `normalMetin` (src/arsiv/normal.ts) ile normalleştirilir; alıntı madde metninde (adres fıkra içeriyorsa o fıkrada) belirteç dizisi olarak aranır.
//   4. Her `parametreler[].deger` (sayı rakamla ya da 1–100 arası yazıyla) normalleştirilmiş alıntıların birinde geçmelidir.
//   5. Hepsi geçerse her dayanağa `metin_sha256` (normalleştirilmiş MADDE metninin sha256'sı), `dogrulama_tarihi` (İstanbul günü), `dogrulama_kaynagi` yazılır ve
//      `durum: taslak` ise `kaynak_dogrulandi` yapılır. Hepsi ya da hiçbiri: bir dayanak (istisna dayanağı dâhil) bile başarısızsa dosyaya DOKUNULMAZ (kural `taslak` kalır).
//      Parametre değerleri YALNIZ `dayanaklar[]` alıntılarında aranır: istisnanın alıntısındaki bir sayı yükümlülüğün parametresini doğrulamaz.
//   6. Başarısızlıkta konsola yalnız kural kimliği ve SEBEP KODLARI yazılır; alıntı/madde metni, `tr_uri`, anahtar asla yazılmaz.
//
// `terfi_kilidi: true` taşıyan TASLAK kural hiç sınanmaz ve hiçbir koşulda terfi etmez (alıntı doğrulansa bile): "KİLİTLİ (taslak kalır)". Kilidi yalnız bir insan kaynağı karşılaştırıp inceleme yaptıktan sonra
// (alanı silerek) kaldırır; parametre hilesi (`dayanak_kaynagi_bekleniyor`) tek koruma olmasın diye (son inceleme R2 I-4).
//
// KANIT TARİHİ (son inceleme turu 2, N-I1): `dogrulama_tarihi`, doğrulamanın dayandığı KAYNAĞIN tazelik gününü AŞAMAZ. Tohum donuk bir görüntüdür (`TOHUM.goruntuTarihi`, sabit commit): tohumdan doğrulanan
// (ya da yenilenen) dayanak bugünü değil görüntü tarihini taşır ve çıktı bunu söyler (`tohum_sinirli`: "tohum güncel mevzuatı DOĞRULAMAZ"). Canlı kaynak (kapı) için kanıt tarihi bugündür. Böylece
// 180 günlük bayatlık sinyali, güncel metni hiç görmemiş bir doğrulama tarafından sessizce silinemez.
//
// `--taze` (`--kapi` ister): GÜNCEL kaynak kipi. Madde metni YALNIZ kapıdan (canlı) istenir; tohum yedek bile değildir (kapı yanıt vermezse dayanak başarısız olur, tohuma düşülmez; tohum yüklenmez de).
// Güncel mevzuatı (iptal sonrası, yeni düzenleme) kanıtlamanın tek yolu budur. Taslak terfisinde kaynak kapı, tarih bugün olur; `--yenile` ile birlikte tohum-kayıtlı kuralın dayanağı alıntı güncel metinde
// doğrulanırsa kayıt kapıya TAŞINIR (aşağıya bakın).
//
// `taslak` OLMAYAN kurallar (`kaynak_dogrulandi`, `ajan_incelemeli`, `hukukcu_onayli`) salt okunur sınanır: kaynak metnin parmak izi kayıtlı olanla aynıysa "değişmedi", değilse
// `metin_parmak_izi_farkli` hatasıdır; dosya hiçbir durumda değiştirilmez (incelenmiş bir kuralın izi sessizce yenilenmez).
//
// `--yenile` (son inceleme R2 M-2: tazelik yenileme): `taslak` olmayan kuralın HER dayanağı AYNI kaynaktan karşılaştırılabilir ve parmak izi kayıtlıyla aynıysa YALNIZ `dogrulama_tarihi` KANIT TARİHİNE çekilir
// ("YENİLENDİ"): canlı kaynakta (kapı) bugüne, tohumda tohum görüntü tarihine (yukarıya bakın) — tohum güncel mevzuatı doğrulamadığı için tohumla tarih bugüne ÇEKİLEMEZ; kayıtlı tarih zaten kanıt tarihinden
// yeniyse dokunulmaz ve bugüne çekilemeyen kural "tazelenemedi" sayılır (özet satırı; `--siki` ile çıkış 2). Hiçbir şey başka değişmez: durum, parmak izi, kaynak ve kuralın içeriği aynıdır (`dogrulama_tarihi`
// Kural-ozeti'ne girmez, yani verilmiş inceleme geçerli kalır). Parmak izi FARKLIysa kural başarısızdır ve dosyaya dokunulmaz (incelenmiş kuralın izi sessizce yenilenmez: önce kaynak farkı bir insanca incelenir).
// Bir dayanak kayıtlı kaynaktan FARKLI kaynaktan karşılaştırılıyorsa (parmak izleri karşılaştırılamaz) kuralın tamamı yenilenmez ("yenileme_atlandi" bilgisi; kısmi yenileme yok), TEK istisna `--taze`dir:
// güncel kapı metninde alıntı ve parametreler doğrulanmışsa o dayanağın kaydı (sha + kaynak + tarih) kapıya TAŞINIR ("kaynak_tasindi" bilgisi: maddenin alıntı dışı kısmındaki değişiklikler bu GEÇİŞTE karşılaştırılamaz,
// taban bu andan itibaren canlı kaynaktır ve sonraki turlar aynı kaynaktan parmak izi karşılaştırır). Seçeneksiz davranış değişmez: taslak olmayan kural salt okunur sınanır.
//
// CANLI kaynaktan BAŞKA bir canlı kaynağa geçiş (S2-M1; `mevzuat_gov` ↔ `bedesten`: kapı, Bedesten metin servisi çalışmadığında metni mevzuat.gov.tr'den alır) `--taze` ile de TAŞINMAZ: kayıtlı taban güncel bir
// metindi, yani arada maddeye eklenmiş bir fıkra ancak parmak iziyle yakalanabilirdi ve iki sitenin izi karşılaştırılamaz. Kural "yenileme_atlandi: canlı kaynak değişti (<eski> → <yeni>) ..." der, dosyaya
// dokunulmaz ve `--siki` çıkış 2 verir; maddenin metnini bir insan karşılaştırır. Tek dayanağın kaynağı değişse bile kuralın tamamı atlanır (kısmi yenileme yok).
//
// Yalnız verilen kural dosyaları yazılır; yama yüzeyseldir (yorumlar, sıra, biçim bayt bayt korunur; bkz. kural-dogrula/yaml-yama.mjs).
// `--siki`: parmak izi KARŞILAŞTIRILAMAYAN (kayıtlı kaynak ile şimdiki kaynak farklı; canlı kaynağı değişen dâhil) kural ya da `--yenile` ile bugüne çekilemeyen ("tazelenemedi") kural, hâlâ "başarılı" sayılmaz: çıkış kodu 2 olur. Seçeneksiz bu
// durumlar bilgidir (çıkış 0).
// Çıkış kodu: 0 hepsi tamam · 1 en az bir kural başarısız · 2 kullanım/ortam hatası (yanlış seçenek, anahtar yok, tohum alınamadı ...) ya da `--siki` ile karşılaştırılamayan kural.

import { readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseDocument } from "yaml";
import { ALINTI_AZAMI, ALINTI_EN_AZ_BELIRTEC, belirtecDizisiVar, fikraMetni, maddeyiKes, parametreAlintida, sha256Hex } from "./kural-dogrula/dogrulama.mjs";
import { gatewayIslevleri } from "./kural-dogrula/gateway.mjs";
import { CANLI_KAYNAKLAR, gercekSaat, kapiAdresi, KapiHatasi, kapiKur, KAPI_ANAHTAR_DEGISKENI, mcpIstemcisi } from "./kural-dogrula/kapi.mjs";
import { kanitTarihi, tohumdaAranir, TOHUM, TohumHatasi, tohumMetni, tohumYukle } from "./kural-dogrula/tohum.mjs";
import { yamala, yamlDizgesi, YamaHatasi } from "./kural-dogrula/yaml-yama.mjs";
import { SOZLUK_DIZINLERI } from "./kurallar-ajv.mjs";

const DURUMLAR = ["taslak", "kaynak_dogrulandi", "ajan_incelemeli", "hukukcu_onayli"];
const ANAHTAR_GIBI = /token|anahtar|key|secret|sifre|password|bearer|authorization/i;

class KullanimHatasi extends Error {}

// --- komut satırı -----------------------------------------------------------------------------------------------------

/**
 * `--kapi <url>`, `--siki`, `--yenile` ve `--taze` (üçü değersiz) dışında hiçbir seçenek yoktur. Bilinmeyen seçenek hatadır ve iletide yalnız seçeneğin ADI geçer (`=` sonrası asla):
 * anahtar yanlışlıkla komut satırına yazılırsa yankılanmaz.
 */
export function argumanlariAyir(argv) {
  const yollar = [];
  let kapi = null;
  let siki = false;
  let yenile = false;
  let taze = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      yollar.push(...argv.slice(i + 1));
      break;
    }
    if (a === "--kapi" || a.startsWith("--kapi=")) {
      if (kapi !== null) throw new KullanimHatasi("--kapi bir kez verilmeli");
      const deger = a === "--kapi" ? argv[++i] : a.slice("--kapi=".length);
      if (deger === undefined || deger === "" || deger.startsWith("-")) throw new KullanimHatasi("--kapi bir adres ister");
      kapi = deger;
    } else if (a === "--siki") {
      siki = true;
    } else if (a === "--yenile") {
      yenile = true;
    } else if (a === "--taze") {
      taze = true;
    } else if (a.startsWith("-")) {
      const ad = a.split("=")[0];
      throw new KullanimHatasi(`bilinmeyen seçenek: ${ad}` + (ANAHTAR_GIBI.test(ad) ? ` (anahtar komut satırından verilmez; ${KAPI_ANAHTAR_DEGISKENI} ortam değişkenini kullanın)` : ""));
    } else {
      yollar.push(a);
    }
  }
  if (yollar.length === 0) throw new KullanimHatasi("en az bir kural yolu verilmeli: node scripts/kural-dogrula.mjs <kural-yolu | dizin>… [--kapi <url>] [--taze] [--siki] [--yenile]");
  if (taze && kapi === null) throw new KullanimHatasi("--taze için --kapi gerekli (güncel kaynak = yayındaki kapı; tohum güncel mevzuatı kanıtlamaz)");
  return { yollar, kapi, siki, yenile, taze };
}

/** Dosya ya da dizin (özyinelemeli `*.yaml`; `SOZLUK_DIZINLERI` kural değildir, içeriklerini derleyici denetler) → sıralı dosya listesi ve atlanan sözlük dizinleri. */
function kuralDosyalari(yollar) {
  const dosyalar = [];
  const atlanan = new Set();
  const gez = (yol) => {
    let durum;
    try {
      durum = statSync(yol);
    } catch {
      throw new KullanimHatasi("yol bulunamadı"); // yol yankılanmaz (komut satırına yanlışlıkla gizli bir değer yazılmış olabilir)
    }
    if (!durum.isDirectory()) {
      if (!yol.endsWith(".yaml")) throw new KullanimHatasi("kural dosyası .yaml olmalı");
      dosyalar.push(resolve(yol));
      return;
    }
    for (const ad of readdirSync(yol).sort()) {
      const alt = join(yol, ad);
      if (statSync(alt).isDirectory()) {
        if (SOZLUK_DIZINLERI.includes(ad)) atlanan.add(`${ad}/`);
        else gez(alt);
      } else if (ad.endsWith(".yaml")) dosyalar.push(resolve(alt));
    }
  };
  for (const yol of yollar) gez(yol);
  return { dosyalar: [...new Set(dosyalar)], atlanan: [...atlanan].sort() };
}

const istanbulBugun = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// --- tek dayanak ------------------------------------------------------------------------------------------------------

/**
 * @returns {Promise<{ ok: true, sha: string, kaynak: string, normAlinti: string, bilgi: string | null } | { ok: false, kod: string, normAlinti: string | null }>}
 *   `normAlinti`: parametre denetimi için alıntının normalleştirilmiş hâli (ham alıntı kuraldadır); `bilgi`: başarıyı etkilemeyen not kodu
 * @param {string | null} tercihKaynak  taslak olmayan kuralın kayıtlı `dogrulama_kaynagi`: parmak izi AYNI kaynaktan karşılaştırılsın diye metin önce oradan istenir
 */
async function dayanakDogrula(dayanak, ctx, tercihKaynak = null) {
  const g = ctx.gateway;
  const ayrisik = typeof dayanak.tr_uri === "string" ? g.ayristir(dayanak.tr_uri) : null;
  if (ayrisik === null) return { ok: false, kod: "tr_uri_gecersiz", normAlinti: null };
  if (ayrisik.parcalar.onek !== undefined) return { ok: false, kod: "onekli_madde_desteklenmiyor", normAlinti: null }; // tohum dizini ve kapı karşılaştırması düz maddeye göredir: `ek-m4` Madde 4 sanılırdı
  if (typeof dayanak.alinti !== "string" || dayanak.alinti.trim() === "") return { ok: false, kod: "alinti_bos", normAlinti: null };
  if ([...dayanak.alinti].length > ALINTI_AZAMI) return { ok: false, kod: "alinti_300_asiyor", normAlinti: null };
  const normAlinti = g.normalMetin(dayanak.alinti);
  if (normAlinti.split(" ").filter(Boolean).length < ALINTI_EN_AZ_BELIRTEC) return { ok: false, kod: "alinti_cok_kisa", normAlinti };

  const madde = await ctx.maddeMetni(ayrisik, tercihKaynak);
  if (madde.durum !== "bulundu") return { ok: false, kod: madde.kod, normAlinti };
  // Tohum satırına komşu maddenin başlığı ve metni sızmış olabilir: ikinci `MADDE N-` başlığından önce kesilir; parmak izi de kesilmiş metinden hesaplanır.
  const maddeMetni = maddeyiKes(madde.metin, ayrisik.parcalar.madde);
  const normMadde = g.normalMetin(maddeMetni);
  if (normMadde === "") return { ok: false, kod: "madde_metni_bos", normAlinti };

  // Adres fıkra içeriyorsa alıntı O fıkrada aranır (yanlış fıkra atfı yakalanır). Numaralı fıkrası olmayan (eski) metinlerde daraltılamaz: madde düzeyinde aranır.
  let aranan = normMadde;
  let daraltildi = false;
  let bilgi = null;
  if (ayrisik.parcalar.fikra !== undefined) {
    const f = fikraMetni(maddeMetni, ayrisik.parcalar.fikra);
    if (f.durum === "yok") return { ok: false, kod: "fikra_bulunamadi", normAlinti };
    if (f.durum === "bulundu") {
      aranan = g.normalMetin(f.metin);
      daraltildi = true;
    } else {
      bilgi = "fikra_daraltilamadi"; // numaralı fıkrası olmayan metin: alıntı yalnız madde düzeyinde arandı (daha zayıf denetim)
    }
  }
  if (!belirtecDizisiVar(aranan, normAlinti)) {
    return { ok: false, kod: daraltildi && belirtecDizisiVar(normMadde, normAlinti) ? "alinti_baska_fikrada" : "alinti_bulunamadi", normAlinti };
  }
  // İz yalnız maddenin kendisinindir: kapı metnin üstüne kenar başlığını koyar, kaynak nöbeti ve `hesapla` ise maddeyi kendi satırından okur (src/hesap/madde-izi.ts).
  const sha = sha256Hex(g.normalMetin(g.maddeMetni([{ sira: 0, ham: maddeMetni }]) ?? maddeMetni));
  return { ok: true, sha, kaynak: madde.kaynak, normAlinti, bilgi };
}

// --- tek kural --------------------------------------------------------------------------------------------------------

const dolu = (d) => d !== null && typeof d === "object" && !Array.isArray(d);
const DAYANAK_ANAHTARLARI = ["tr_uri", "alinti", "metin_sha256", "dogrulama_tarihi", "dogrulama_kaynagi"];

/**
 * Sınanacak bütün dayanaklar, kaynak dosyadaki yoluyla: önce `dayanaklar[i]`, sonra `istisnalar[j].dayanak` (kanuni istisnanın kendi dayanağı;
 * derleyici taslak olmayan kuralda bunun da damgalı olmasını şart koşar).
 * @returns {{ d: any, yol: (string | number)[], etiket: string, ana: boolean }[]}
 */
function sinanacakDayanaklar(kural) {
  return [
    ...kural.dayanaklar.map((d, i) => ({ d, yol: ["dayanaklar", i], etiket: `dayanaklar[${i}]`, ana: true })),
    ...(kural.istisnalar ?? []).map((x, j) => ({ d: x.dayanak, yol: ["istisnalar", j, "dayanak"], etiket: `istisnalar[${j}].dayanak`, ana: false })),
  ];
}

/** Dosyayı okuyup doğrular; yazma kararını döner (`yazilacak`: yeni dosya metni ya da `null`). */
async function kuraliSina(yol, ctx) {
  const kaynak = readFileSync(yol, "utf8");
  const belge = parseDocument(kaynak.replace(/^\uFEFF/, ""));
  const ad = basename(yol, ".yaml");
  if (belge.errors.length > 0) return { kimlik: ad, sonuc: "basarisiz", sebepler: ["yaml_gecersiz"], yazilacak: null };
  const kural = belge.toJS();
  const kimlik = typeof kural?.kimlik === "string" && /^[a-z0-9_.]{1,200}$/.test(kural.kimlik) ? kural.kimlik : ad;

  const bicimHatasi =
    !dolu(kural) ||
    !DURUMLAR.includes(kural.durum) ||
    !Array.isArray(kural.dayanaklar) ||
    kural.dayanaklar.length === 0 ||
    !kural.dayanaklar.every((d) => dolu(d) && DAYANAK_ANAHTARLARI.every((k) => k in d)) ||
    !Array.isArray(kural.parametreler ?? []) ||
    !(kural.parametreler ?? []).every((p) => dolu(p) && "deger" in p) ||
    !Array.isArray(kural.istisnalar ?? []) ||
    !(kural.istisnalar ?? []).every((x) => dolu(x) && dolu(x.dayanak) && DAYANAK_ANAHTARLARI.every((k) => k in x.dayanak));
  if (bicimHatasi) return { kimlik, sonuc: "basarisiz", sebepler: ["kural_bicimi_gecersiz"], yazilacak: null };
  // terfi kilidi: taslak kural sınanmadan atlanır (derleyici, taslak olmayan kuralda kilidi zaten reddeder)
  if (kural.durum === "taslak" && kural.terfi_kilidi === true) return { kimlik, sonuc: "kilitli", yazilacak: null };

  const sebepler = [];
  const bilgiler = [];
  const dayanakSonuclari = [];
  const tumu = sinanacakDayanaklar(kural);
  for (const { d, etiket } of tumu) {
    // `--taze`: kayıtlı kaynak önemsizdir, metin her zaman kapıdan (canlı) gelir; aksi hâlde taslak olmayan kuralda parmak izi AYNI kaynakta karşılaştırılsın diye kayıtlı kaynak önce denenir
    const s = await dayanakDogrula(d, ctx, kural.durum === "taslak" ? null : (d.dogrulama_kaynagi ?? null));
    dayanakSonuclari.push(s);
    if (!s.ok) sebepler.push(`${etiket}: ${s.kod}`);
    else if (s.bilgi !== null) bilgiler.push(`${etiket}: ${s.bilgi}`);
  }
  const basarisiz = (nedenler) => ({ kimlik, sonuc: "basarisiz", sebepler: nedenler, bilgiler, durum: kural.durum, yazilacak: null });

  // parametre değerleri yalnız yükümlülüğün kendi dayanaklarının alıntılarında aranır (istisna alıntıları hariç)
  const alintilar = tumu.map(({ d, ana }, i) => ({ ham: d.alinti, normal: dayanakSonuclari[i].normAlinti, ana })).filter((q) => q.ana && typeof q.ham === "string" && typeof q.normal === "string" && q.normal !== "");
  for (const [i, p] of (kural.parametreler ?? []).entries()) {
    const durum = parametreAlintida(p.deger, alintilar, ctx.gateway.normalMetin);
    if (durum === "yok") sebepler.push(`parametreler[${i}]: parametre_alintida_yok`);
    else if (durum === "gecersiz") sebepler.push(`parametreler[${i}]: parametre_degeri_gecersiz`);
    else if (durum === "atlandi") bilgiler.push(`parametreler[${i}]: mantiksal_deger_metinde_aranamaz`);
  }
  if (sebepler.length > 0) return basarisiz(sebepler);

  const bugun = ctx.bugun();
  // KANIT TARİHİ (N-I1): her dayanağın tarihi, dayandığı kaynağın tazelik gününü aşamaz (tohum → görüntü tarihi; kapı → bugün)
  const kanit = dayanakSonuclari.map((s) => kanitTarihi(s.kaynak, bugun));
  const tohumSinirli = () => `tohum_sinirli: kanıt kaynağı arsiv_tohum (sabit commit; görüntü tarihi ${TOHUM.goruntuTarihi}) güncel mevzuatı DOĞRULAMAZ; dogrulama_tarihi bugüne çekilemez (güncel kaynak: --kapi <url> --taze)`;

  if (kural.durum !== "taslak") {
    // Parmak izi yalnız AYNI kaynakta karşılaştırılır: tohum ve kapı aynı maddeyi biraz farklı metinle verebilir (başlık, değişiklik notları); kaynak farklıysa
    // sahte "metin değişti" hatası yerine bilgi satırı yazılır.
    const farkli = [];
    let karsilastirilmayan = 0;
    const canliGecisler = new Set(); // "<eski> → <yeni>": kayıt bir canlı kaynaktan, metin şimdi BAŞKA bir canlı kaynaktan
    tumu.forEach(({ d, etiket }, i) => {
      const simdiki = dayanakSonuclari[i].kaynak;
      if (d.dogrulama_kaynagi !== simdiki) {
        karsilastirilmayan++;
        bilgiler.push(`${etiket}: kaynak_farkli_parmak_izi_karsilastirilmadi`);
        if (CANLI_KAYNAKLAR.has(d.dogrulama_kaynagi) && CANLI_KAYNAKLAR.has(simdiki)) canliGecisler.add(`${d.dogrulama_kaynagi} → ${simdiki}`);
      } else if (d.metin_sha256 !== dayanakSonuclari[i].sha) {
        farkli.push(`${etiket}: metin_parmak_izi_farkli`);
      }
    });
    if (farkli.length > 0) return basarisiz(farkli);
    const canliKaynakDegisti = canliGecisler.size > 0;
    let tazelenemedi = false;
    if (ctx.yenile && canliKaynakDegisti) {
      // `--taze` olsa da taşınmaz (dosya başı): güncel bir tabanın yerine karşılaştırılmamış bir metin geçerdi
      for (const gecis of canliGecisler) bilgiler.push(`yenileme_atlandi: canlı kaynak değişti (${gecis}); parmak izleri karşılaştırılamaz, kayıt kendiliğinden taşınmaz: maddenin metnini elle karşılaştırın`);
    } else if (ctx.yenile) {
      // kısmi yenileme yok: farklı kaynaktan karşılaştırılan dayanak varsa yalnız `--taze` ile (alıntı güncel kaynakta doğrulandı) kayıtları kapıya taşınır; aksi hâlde kuralın tamamı atlanır
      if (karsilastirilmayan > 0 && !ctx.taze) {
        bilgiler.push("yenileme_atlandi: en az bir dayanak başka kaynaktan karşılaştırıldı (kayıt taşıma yalnız --kapi <url> --taze ile)");
        tazelenemedi = tumu.some(({ d }) => typeof d.dogrulama_tarihi !== "string" || d.dogrulama_tarihi < bugun);
      } else {
        const degisiklikler = [];
        const tarihler = new Set();
        let tasinan = 0;
        const sonTarihler = tumu.map(({ d, yol, etiket }, i) => {
          const s = dayanakSonuclari[i];
          if (d.dogrulama_kaynagi !== s.kaynak) {
            // `--taze` ile: alıntı ve parametreler güncel kapı metninde doğrulandı (yukarıda); parmak izleri karşılaştırılamaz, yeni taban canlı kaynaktır
            degisiklikler.push({ yol: [...yol, "metin_sha256"], deger: s.sha, yazim: yamlDizgesi(s.sha) });
            degisiklikler.push({ yol: [...yol, "dogrulama_kaynagi"], deger: s.kaynak, yazim: s.kaynak });
            degisiklikler.push({ yol: [...yol, "dogrulama_tarihi"], deger: kanit[i], yazim: kanit[i] });
            tarihler.add(kanit[i]);
            tasinan++;
            bilgiler.push(`${etiket}: kaynak_tasindi: ${d.dogrulama_kaynagi} → ${s.kaynak} (alıntı güncel kaynakta doğrulandı; parmak izleri karşılaştırılamaz: maddenin alıntı dışı kısmındaki değişiklikler bu geçişte KARŞILAŞTIRILAMADI, taban artık ${s.kaynak})`);
            return kanit[i];
          }
          if (typeof d.dogrulama_tarihi !== "string" || d.dogrulama_tarihi < kanit[i]) {
            degisiklikler.push({ yol: [...yol, "dogrulama_tarihi"], deger: kanit[i], yazim: kanit[i] });
            tarihler.add(kanit[i]);
            return kanit[i];
          }
          return d.dogrulama_tarihi; // zaten kanıt tarihi kadar (ya da daha) yeni: dokunulmaz
        });
        // bugüne çekilemeyen: kanıt kaynağı tohum (donuk) olduğundan son tarih bugünden eski kaldı
        tazelenemedi = sonTarihler.some((t) => typeof t !== "string" || t < bugun);
        if (tazelenemedi && dayanakSonuclari.some((s) => s.kaynak === "arsiv_tohum")) bilgiler.push(tohumSinirli());
        if (degisiklikler.length > 0) {
          let yazilacak;
          try {
            yazilacak = yamala(kaynak, degisiklikler);
          } catch (hata) {
            if (!(hata instanceof YamaHatasi)) throw hata;
            return basarisiz([hata.kod]);
          }
          return { kimlik, sonuc: "yenilendi", durum: kural.durum, tarihler: [...tarihler].sort(), tasinan, tazelenemedi, bilgiler, yazilacak };
        }
      }
    }
    const tohumla = dayanakSonuclari.some((s) => s.kaynak === "arsiv_tohum");
    // canlı kaynağı değişen tek dayanak bile kuralın "parmak izi kayıtlıyla aynı" denmesini engeller
    const karsilastirilmadi = canliKaynakDegisti || karsilastirilmayan === tumu.length;
    return { kimlik, sonuc: karsilastirilmadi ? "karsilastirilmadi" : "degismedi", durum: kural.durum, tohumla, tazelenemedi, canliKaynakDegisti, bilgiler, yazilacak: null };
  }

  const degisiklikler = tumu.flatMap(({ yol }, i) => [
    { yol: [...yol, "metin_sha256"], deger: dayanakSonuclari[i].sha, yazim: yamlDizgesi(dayanakSonuclari[i].sha) },
    { yol: [...yol, "dogrulama_tarihi"], deger: kanit[i], yazim: kanit[i] },
    { yol: [...yol, "dogrulama_kaynagi"], deger: dayanakSonuclari[i].kaynak, yazim: dayanakSonuclari[i].kaynak },
  ]);
  degisiklikler.push({ yol: ["durum"], deger: "kaynak_dogrulandi", yazim: "kaynak_dogrulandi" });
  if (kanit.some((t) => t < bugun)) bilgiler.push(tohumSinirli());
  let yazilacak;
  try {
    yazilacak = yamala(kaynak, degisiklikler);
  } catch (hata) {
    if (!(hata instanceof YamaHatasi)) throw hata;
    return basarisiz([hata.kod]);
  }
  const kaynaklar = [...new Set(dayanakSonuclari.map((s) => s.kaynak))].join(",");
  return { kimlik, sonuc: "dogrulandi", durum: "kaynak_dogrulandi", kaynaklar, bilgiler, yazilacak };
}

/** Aynı dizinde geçici dosyaya yazıp yeniden adlandırır: yarım yazılmış kural dosyası kalmaz (yazma kesilirse özgün dosya durur). */
function atomikYaz(yol, icerik) {
  const gecici = `${yol}.${process.pid}.tmp`;
  try {
    writeFileSync(gecici, icerik, "utf8");
    renameSync(gecici, yol);
  } finally {
    rmSync(gecici, { force: true });
  }
}

// --- ana akış ---------------------------------------------------------------------------------------------------------

const KONSOL = { yaz: (s) => console.log(s), hata: (s) => console.error(s) };

/**
 * @param {string[]} argv  yol ve seçenekler (`process.argv.slice(2)`)
 * @param {{ ortam?: object, cikti?: { yaz(s: string): void, hata(s: string): void }, tohumYukle?: Function, bugun?: () => string, saat?: object, istemciKur?: Function }} [bagimlilik]
 *   Dikişler yalnız testler içindir (sahte tohum, sahte saat, sahte MCP istemcisi).
 * @returns {Promise<number>} çıkış kodu
 */
export async function main(argv, { ortam = process.env, cikti = KONSOL, tohumYukle: tohumYukleyici = tohumYukle, bugun = istanbulBugun, saat = gercekSaat, istemciKur = mcpIstemcisi } = {}) {
  let kapi = null;
  try {
    const { yollar, kapi: kapiHam, siki, yenile, taze } = argumanlariAyir(argv);
    const { dosyalar, atlanan } = kuralDosyalari(yollar);
    if (dosyalar.length === 0) throw new KullanimHatasi("verilen yollarda .yaml kural dosyası yok");
    if (atlanan.length > 0) cikti.yaz(`atlandı: ${atlanan.join(", ")} (kural değil, sözlük; içeriğini derleyici denetler: npm run kurallar)`);

    let kapiAyari = null;
    if (kapiHam !== null) {
      const anahtar = (ortam[KAPI_ANAHTAR_DEGISKENI] ?? "").trim();
      if (anahtar === "") throw new KullanimHatasi(`--kapi için ${KAPI_ANAHTAR_DEGISKENI} ortam değişkeni gerekli (anahtar komut satırından verilmez)`);
      kapiAyari = { url: kapiAdresi(kapiHam), anahtar };
    }

    const gateway = await gatewayIslevleri();
    if (kapiAyari !== null) kapi = kapiKur({ ...kapiAyari, uret: gateway.uret, saat, istemciKur });

    let tohumSozu = null;
    const ctx = {
      gateway,
      bugun,
      yenile,
      taze,
      async maddeMetni(ayrisik, tercihKaynak = null) {
        // `--taze` (kapı zorunlu: argüman denetimi): GÜNCEL kaynak. Tohum ne önce ne yedek olarak kullanılır (yüklenmez bile); kapı başarısızsa dayanak başarısızdır.
        if (taze) return kapi.getir(ayrisik);
        // Taslak olmayan kuralın kayıtlı kaynağı kapıysa (bedesten, mevzuat_gov, kvkk) ve kapı açıksa metin ÖNCE kapıdan istenir: parmak izi aynı kaynakta karşılaştırılsın.
        if (kapi !== null && tercihKaynak !== null && tercihKaynak !== "arsiv_tohum") {
          const k = await kapi.getir(ayrisik);
          if (k.durum === "bulundu") return k;
        }
        let tohumSonucu = { durum: "yok" };
        if (tohumdaAranir(ayrisik)) {
          tohumSozu ??= tohumYukleyici();
          tohumSonucu = tohumMetni(await tohumSozu, ayrisik);
          if (tohumSonucu.durum === "bulundu") return tohumSonucu;
        }
        if (kapi !== null) return kapi.getir(ayrisik);
        return { durum: "basarisiz", kod: tohumSonucu.durum === "belirsiz" ? "tohum_belirsiz_kapi_yok" : "tohumda_yok_kapi_yok" };
      },
    };

    const sayac = { dogrulandi: 0, yenilendi: 0, degismedi: 0, karsilastirilmadi: 0, basarisiz: 0, kilitli: 0 };
    let tazelenemedi = 0; // `--yenile` ile tarihi bugüne çekilemeyen kural sayısı (kanıt kaynağı tohum ya da farklı kaynak)
    let canliKaynakDegisti = 0; // `karsilastirilmadi` kurallardan canlı kaynağı değişenler (öneri ayrıdır: `--kapi`/`--taze` işe yaramaz, elle karşılaştırılır)
    for (const yol of dosyalar) {
      let r;
      try {
        r = await kuraliSina(yol, ctx);
        if (r.sonuc === "dogrulandi" || r.sonuc === "yenilendi") atomikYaz(yol, r.yazilacak);
      } catch (hata) {
        if (hata instanceof TohumHatasi || hata instanceof KapiHatasi) throw hata; // ortam sorunu: bütün çalışma durur
        // Tek dosyanın sorunu (okunamadı, yazılamadı ...) öbür kuralları durdurmaz; ayrıntı (yol, ileti) yazılmaz.
        r = { kimlik: basename(yol, ".yaml"), sonuc: "basarisiz", sebepler: [r?.sonuc === "dogrulandi" || r?.sonuc === "yenilendi" ? "dosya_yazilamadi" : "dosya_okunamadi"], yazilacak: null };
      }
      sayac[r.sonuc]++;
      if (r.tazelenemedi === true) tazelenemedi++;
      if (r.canliKaynakDegisti === true) canliKaynakDegisti++;
      for (const b of r.bilgiler ?? []) cikti.yaz(`${r.kimlik}: bilgi ${b}`);
      // taslak kural başarısızsa taslak kalır; taslak olmayan kuralın dosyasına hiçbir koşulda dokunulmaz (durumu "taslak kalır" demek yanıltıcıdır, N-M8)
      if (r.sonuc === "basarisiz") cikti.hata(`${r.kimlik}: BAŞARISIZ (${r.durum === "taslak" ? "taslak kalır" : "dosya değişmedi"}) — ${r.sebepler.join("; ")}`);
      else if (r.sonuc === "dogrulandi") cikti.yaz(`${r.kimlik}: DOĞRULANDI → ${r.durum} (kaynak: ${r.kaynaklar})`);
      else if (r.sonuc === "yenilendi") cikti.yaz(`${r.kimlik}: YENİLENDİ (${r.durum}; ${r.tasinan > 0 ? "" : "parmak izi aynı, "}dogrulama_tarihi → ${r.tarihler.join(", ")}${r.tasinan > 0 ? `; ${r.tasinan} dayanağın kaydı kapıya taşındı` : ""})`);
      else if (r.sonuc === "kilitli") cikti.yaz(`${r.kimlik}: KİLİTLİ (terfi_kilidi: true; taslak kalır, sınanmadı)`);
      else if (r.sonuc === "karsilastirilmadi") cikti.yaz(`${r.kimlik}: PARMAK İZİ KARŞILAŞTIRILMADI (${r.durum}; ${r.canliKaynakDegisti ? "canlı kaynak değişti: maddenin metnini elle karşılaştırın" : "kayıtlı kaynak ile şimdiki kaynak farklı: --kapi ile aynı kaynaktan sınayın"})`);
      else cikti.yaz(`${r.kimlik}: DEĞİŞMEDİ (${r.durum}; parmak izi kayıtlıyla aynı${r.tohumla ? `; tohum görüntüsü ${TOHUM.goruntuTarihi}, güncel mevzuatı doğrulamaz` : ""})`);
    }
    cikti.yaz(`Özet: ${dosyalar.length} kural: ${sayac.dogrulandi} doğrulandı, ${sayac.degismedi} değişmedi,${sayac.yenilendi > 0 ? ` ${sayac.yenilendi} yenilendi,` : ""} ${sayac.basarisiz} başarısız.` + (sayac.karsilastirilmadi > 0 ? ` ${sayac.karsilastirilmadi} kuralın parmak izi karşılaştırılmadı.` : "") + (canliKaynakDegisti > 0 ? ` ${canliKaynakDegisti} kuralın canlı kaynağı değişti (kayıt taşınmadı: maddenin metnini elle karşılaştırın).` : "") + (sayac.kilitli > 0 ? ` ${sayac.kilitli} kural terfi kilitli (taslak kalır).` : "") + (tazelenemedi > 0 ? ` ${tazelenemedi} kuralın dogrulama_tarihi bugüne çekilemedi (tohum güncel mevzuatı doğrulamaz ya da kayıtlı kaynaktan farklı: --kapi <url> --taze ile güncel kaynaktan sınayın).` : "") + (kapi === null ? "" : ` Kapı çağrısı: ${kapi.cagriSayisi()}.`));
    if (sayac.basarisiz > 0) return 1;
    if (siki && sayac.karsilastirilmadi > 0) {
      const digerleri = sayac.karsilastirilmadi - canliKaynakDegisti;
      if (canliKaynakDegisti > 0) cikti.hata(`HATA: --siki: ${canliKaynakDegisti} kuralın canlı kaynağı değişti (parmak izi karşılaştırılamadı, kayıt taşınmadı); maddenin metnini elle karşılaştırın`);
      if (digerleri > 0) cikti.hata(`HATA: --siki: ${digerleri} kuralın parmak izi karşılaştırılamadı (kayıtlı kaynak ile şimdiki kaynak farklı); --kapi ile aynı kaynaktan sınayın`);
      return 2;
    }
    if (siki && tazelenemedi > 0) {
      cikti.hata(`HATA: --siki: ${tazelenemedi} kuralın dogrulama_tarihi bugüne çekilemedi (tohum güncel mevzuatı doğrulamaz ya da kayıtlı kaynaktan farklı); --kapi <url> --taze ile güncel kaynaktan sınayın`);
      return 2;
    }
    return 0;
  } catch (hata) {
    // Ortam/kullanım hataları: ileti yalnız bu dosyada yazılmış sabit metinler ya da sebep KODLARIdır (anahtar, adres ya da kaynak metni içermez).
    if (hata instanceof KullanimHatasi) cikti.hata(`HATA: ${hata.message}`);
    else if (hata instanceof TohumHatasi || hata instanceof KapiHatasi) cikti.hata(`HATA: ${hata.kod}`);
    else cikti.hata(`HATA: beklenmeyen hata (${typeof hata?.name === "string" ? hata.name : "bilinmiyor"})`);
    return 2;
  } finally {
    await kapi?.kapat();
  }
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await main(process.argv.slice(2));
}

