// Süre dosyaları derleyicisi (süre hesaplayıcısı tasarımı §4): sureler/**/*.yaml → gateway/src/uretilen/sureler.json.
//
//   node scripts/sureler.mjs                  derler ve yazar
//   node scripts/sureler.mjs --kontrol        üretilen dosya güncel değilse 1 ile çıkar (CI)
//   node scripts/sureler.mjs --hepsi          yayından önce: `--kontrol` gibi yazmaz, sürelerin biri bile gömülmediyse ya da aracı bugün durduracak bir eksik
//                                             varsa da 1 ile çıkar: yayında olmayan uyum kuralı, bayat ya da boş doğrulama, bu yılın ya da gelecek yılın bayram günleri
//   node scripts/sureler.mjs --ozet <dosya>   dosyanın Kural-ozeti'ni yazdırır (inceleme notu için); başka bir şey yapmaz
//   --kok <dizin>, --cikti <dosya>            başka depo kökü ve çıktı yolu (testler için)
//
// Hata varsa hiçbir şey yazılmaz; bütün hatalar birlikte, dosya adıyla listelenir. Denetlenenler:
//   - Yerleşim: `sureler/` altında yalnız README.md, listedeki süreler, üç ortak dosya ve bunların `.inceleme.md` notları bulunur; eksik süre de hatadır.
//   - Şema: scripts/sureler/sure.schema.json. Dayanak biçimi uyum kurallarınınkidir (kural.schema.json `$defs/Dayanak`).
//   - Süreye göre sabit alanlar (`ALANLAR`, tasarım §4.3): rejim, ara verme, koşullar, nitelik. 1–7'nin sayısı yazılmaz, uyum kuralından okunur.
//   - Sayı ve birim (`sureler/sayi.mjs`): sürelerin hepsinde, aynı adresteki alıntının birinci (`uzunluk_vergi` ve `ikinci_sinir`de ikinci) süresiyle aynıdır. Cümlelerde anılan süre de kaynağını söyler.
//     Alıntının maddede geçtiğini yalnız sureler-dogrula.mjs sınar: o, git'e girmeyen tohumu ister.
//   - Dayanak: tertip kanununkidir (`TERTIPLER`); taslak olmayan dosyada üç doğrulama alanı doludur ve kaynak tohumdur.
//   - `ajan_incelemeli` dosyanın notunda `## Karar: onay`, güncel `Kural-ozeti` ve dosyanın `surum`uyla aynı `Bakılan sürüm` vardır; karar, sonuç, hüküm ya da kalite diye başlayan başka satır yoktur.
//
// Gömülen: yalnız `ajan_incelemeli` metin (tasarım §4.2: «yalnız sonuncusu hesaplanır»). `sayim` ya da `tatil-gunleri` incelenmediyse hiçbir süre, `ceza-yollari`
// incelenmediyse ya da yoksa ona bağlı iki süre gömülmez. Katalogda bulunmak, sürenin yayında olduğu demektir. Gömülmeyen her süre adı ve nedeniyle yazılır; hata değildir, taslak bilerek taslaktır.
//
// Kural-ozeti = sha256(JSON.stringify(k)); k, dosyanın üst düzey `durum`u ile her dayanağının `metin_sha256`, `dogrulama_tarihi` ve `dogrulama_kaynagi` alanları çıkarılmış,
// anahtarları sıralanmış hâlidir. Yani tertip dâhil her içerik değişikliği onayı düşürür, yeniden doğrulama düşürmez.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDocument } from "yaml";
import { TOHUM } from "./kural-dogrula/tohum.mjs";
import { DEPO_KOKU, kuralDogrulayicilari, semaOku } from "./kurallar-ajv.mjs";
import { baglantiHatalari } from "./kurallar-baglanti.mjs";
import { sayiDenetimi } from "./sureler/sayi.mjs";

const SEMA = semaOku("sure.schema.json", join(dirname(fileURLToPath(import.meta.url)), "sureler"));
/** Şema `kural.schema.json`a `$ref` verir; `kuralDogrulayicilari` onu yükler. */
const { ajv } = kuralDogrulayicilari();
ajv.addSchema(SEMA);

const SURELER = SEMA.properties.sure.enum;
/** 1–7: sayısı uyum kuralından okunanlar. */
const KURALA_BAGLI = new Set(SURELER.slice(0, 7));
/** Yolu ya da ödeme süresi `ceza-yollari` listesinden bulunanlar (10 ve 11). */
const CEZA_YOLUNA_BAGLI = new Set(["kabahat_cezasina_basvuru", "ceza_indirimli_odeme"]);
/** Sabit tatillerin bugünkü listesi bu günden beri geçerlidir (tasarım §4.3). */
const EN_ERKEN_BASLANGIC = "2017-01-01";
/** Bu hatta metni doğrulayan tek kaynak (sureler-dogrula.mjs). Elle yazılan başka kaynak ve gün, dosyayı kanıtsız taze gösterirdi. */
const DOGRULAMA_KAYNAGI = "arsiv_tohum";
/** Doğrulamanın tazelik sınırı; `src/uyum/motor.ts` `DOGRULAMA_TAZELIK_GUN` ile aynı (testte karşılaştırılır). Aşılırsa araç o maddeye bağlı süreyi hesaplamaz. */
export const TAZELIK_GUN = 180;
/**
 * Dayanak kanunların Düstur tertibi, canlı arşivden. Numaradan türetilemez; yeni kanun doğrulanıp eklenir. Yanlış tertip bağlantıyı kırar, arşiv karşılaştırmasını da susturur (src/hesap/karsilastir.ts).
 * 4857 ve 7036 canlı künyeden değil, mevzuat tohumunun tertip sütununun ölçümünden gelir (src/arsiv/ice-aktarma/mevzuat-tohum.ts: 1960 sonrasında tertip 4 yalnız 7–351 numaralı kanunlardır, kalanı 5).
 */
const TERTIPLER = { 213: "4", 657: "5", 2004: "3", 2429: "5", 2577: "5", 4857: "5", 5326: "5", 6100: "5", 6502: "5", 6698: "5", 7036: "5", 7201: "3" };

const SUSUYOR = { rejim: "kanun_susuyor", kosullar: [] };
const IYUK = { rejim: "iyuk", ara_verme: "uygulanir", kosullar: ["teblig", "tatilde_gorulur"] };
const HMK = { rejim: "hmk", kosullar: ["teblig", "tatilde_gorulur"], nitelik: "kesin süre" };
/** Tasarım §4.3: süreye göre sabit alanlar. `nitelik`: yalnız 6100 m.94/1'e bağlı iki sürede. */
const ALANLAR = {
  kvkk_basvuru_yaniti: SUSUYOR,
  kvkk_kurula_sikayet: { ...SUSUYOR, kosullar: ["yanit_tarihi"] },
  kvkk_kurula_belge: SUSUYOR,
  kvkk_kurul_karari_uygulama: { ...SUSUYOR, kosullar: ["teblig"] },
  kvkk_standart_sozlesme_bildirimi: SUSUYOR,
  cayma: SUSUYOR,
  mal_teslimi: SUSUYOR,
  kvkk_cezasina_dava: IYUK,
  tuketici_cezasina_dava: { ...IYUK, ara_verme: "tartismali" },
  kabahat_cezasina_basvuru: { ...SUSUYOR, kosullar: ["teblig", "kanun_no"] },
  ceza_indirimli_odeme: { ...SUSUYOR, kosullar: ["teblig", "kanun_no"] },
  hukuk_cevap_dilekcesi: HMK,
  hukuk_istinaf_temyiz: HMK,
  idari_dava: { ...IYUK, kosullar: ["teblig", "tatilde_gorulur", "mahkeme"] },
  idari_istinaf_temyiz: IYUK,
  odeme_emrine_itiraz: { rejim: "iik", kosullar: ["teblig"] },
  ise_iade_arabuluculuk: { ...SUSUYOR, kosullar: ["teblig"] },
  ise_iade_davasi: { rejim: "hmk", ara_verme: "uygulanmaz", kosullar: [] }, // işçinin davası adli tatilde de görülür (6100 m.103/1-ç)
  hakem_heyeti_itiraz: { rejim: "hmk", ara_verme: "tartismali", kosullar: ["teblig", "tatilde_gorulur"] }, // 6100 m.104 yalnız o Kanunun sürelerini uzatır
};
const DOGRULAMA_ALANLARI = ["metin_sha256", "dogrulama_tarihi", "dogrulama_kaynagi"];

const SAYIM = "ortak/sayim";
const TATIL = "ortak/tatil-gunleri";
const CEZA = "ortak/ceza-yollari";
const ORTAK_TANIMLARI = { [SAYIM]: "Sayim", [TATIL]: "TatilGunleri", [CEZA]: "CezaYollari" };
/** Doğrulanacak ve derlenecek dosyalar, `sureler/`a göre ve uzantısız. */
export const DOSYALAR = [...SURELER, ...Object.keys(ORTAK_TANIMLARI)];
/** Yolun `DOSYALAR`daki adı; süre dosyası değilse `undefined`. */
export const dosyaAdi = (yol) => DOSYALAR.find((ad) => yol.replaceAll("\\", "/").endsWith(`/sureler/${ad}.yaml`));

// --- okuma ----------------------------------------------------------------------------------------------------------

const metinOku = (yol) => readFileSync(yol, "utf-8").replace(/^\uFEFF/, "");

function semaHatasi(h) {
  const yer = h.instancePath === "" ? "(kök)" : h.instancePath;
  if (h.keyword === "additionalProperties") return `şema: ${yer}: bilinmeyen alan: ${h.params.additionalProperty}`;
  if (h.keyword === "enum") return `şema: ${yer}: şunlardan biri olmalı: ${h.params.allowedValues.join(", ")}`;
  return `şema: ${yer}: ${h.message}`;
}

/**
 * YAML dosyasını okur ve şemasıyla sınar. `ad`: `DOSYALAR`daki ad.
 * @returns {{ belge: object } | { hatalar: string[] }}
 */
export function belgeOku(yol, ad) {
  let belge;
  try {
    const yaml = parseDocument(metinOku(yol)); // tekrarlı anahtar ve çok belgeli dosya `errors`a düşer
    const sorunlar = [...yaml.errors, ...yaml.warnings];
    if (sorunlar.length > 0) return { hatalar: sorunlar.map((s) => `YAML okunamadı: ${s.message.split("\n")[0]}`) };
    belge = yaml.toJS();
  } catch (hata) {
    return { hatalar: [`YAML okunamadı: ${hata.message.split("\n")[0]}`] };
  }
  const tanim = ORTAK_TANIMLARI[ad];
  const dogrula = ajv.getSchema(tanim === undefined ? SEMA.$id : `${SEMA.$id}#/$defs/${tanim}`);
  return dogrula(belge) ? { belge } : { hatalar: dogrula.errors.map(semaHatasi) };
}

/** Uyum kataloğunun kuralları; okunamıyorsa ileti dosyanın adını söyler. @returns {{ kurallar: object[] } | { hata: string }} */
export function kurallariOku(kok) {
  const ad = "gateway/src/uretilen/kurallar.json";
  try {
    const { kurallar } = JSON.parse(metinOku(join(kok, ad)));
    return Array.isArray(kurallar) ? { kurallar } : { hata: `${ad}: kurallar listesi yok` };
  } catch (hata) {
    return { hata: `${ad} okunamadı: ${hata.message}` };
  }
}

/** Belgedeki bütün dayanaklar ve belge içi yolları (`["rejimler", 0, "dayanaklar", 1]`). */
export function dayanaklariBul(deger, yol = []) {
  if (deger === null || typeof deger !== "object") return [];
  if ("alinti" in deger) return [{ d: deger, yol }];
  return Object.entries(deger).flatMap(([k, v]) => dayanaklariBul(v, [...yol, Array.isArray(deger) ? Number(k) : k]));
}
export const yolYaz = (yol) => yol.map((p, i) => (typeof p === "number" ? `[${p}]` : i === 0 ? p : `.${p}`)).join("");

// --- denetimler: her biri ileti listesi döner ------------------------------------------------------------------------

const takvimdeVar = (gun) => {
  const d = new Date(`${gun}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(gun);
};
/** Bugünün İstanbul (UTC+3) günü. */
const bugunIstanbul = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

function dayanakHatalari(d, yer, durum) {
  const hatalar = baglantiHatalari(d, yer);
  const no = /^tr:\/\/kanun\/(\d+)/.exec(d.tr_uri)?.[1];
  if (no !== undefined && TERTIPLER[no] === undefined) hatalar.push(`${yer}.tertip: ${no} sayılı Kanun tertip eşlemesinde yok; tertibi doğrulayıp sureler.mjs TERTIPLER'e ekleyin`);
  else if (no !== undefined && d.tertip !== TERTIPLER[no]) hatalar.push(`${yer}.tertip ${d.tertip ?? "yok"} (${d.tr_uri}): ${no} sayılı Kanunun tertibi ${TERTIPLER[no]}`);
  if (d.dogrulama_kaynagi !== null && d.dogrulama_kaynagi !== DOGRULAMA_KAYNAGI) hatalar.push(`${yer}.dogrulama_kaynagi '${d.dogrulama_kaynagi}': bu dosyaları yalnız '${DOGRULAMA_KAYNAGI}' doğrular; üç doğrulama alanını null yapıp sureler-dogrula.mjs --yaz koşun`);
  if (durum !== "taslak") for (const alan of DOGRULAMA_ALANLARI) if (d[alan] === null) hatalar.push(`${yer}.${alan} boş: durumu '${durum}' olan dosya doğrulanmış olmalı`);
  const tarih = d.dogrulama_tarihi;
  if (tarih === null) return hatalar;
  if (!takvimdeVar(tarih)) hatalar.push(`${yer}.dogrulama_tarihi takvimde yok: ${tarih}`);
  else if (tarih > bugunIstanbul()) hatalar.push(`${yer}.dogrulama_tarihi gelecekte: ${tarih}`);
  else if (d.dogrulama_kaynagi === DOGRULAMA_KAYNAGI && tarih > TOHUM.goruntuTarihi) hatalar.push(`${yer}.dogrulama_tarihi ${tarih}: tohum yalnız ${TOHUM.goruntuTarihi} gününün metnini doğrular`);
  return hatalar;
}

/** Süre dosyasının alanları, süreninkiler mi (tasarım §4.2, §4.3)? Sayının kendisine `sayiDenetimi` bakar. */
function alanHatalari(s) {
  const hatalar = [];
  const beklenen = ALANLAR[s.sure];
  if (s.rejim !== beklenen.rejim) hatalar.push(`rejim '${s.rejim}': bu sürede ${beklenen.rejim}`);
  if (s.ara_verme !== beklenen.ara_verme) hatalar.push(`ara_verme '${s.ara_verme ?? "yok"}': bu sürede ${beklenen.ara_verme ?? "yazılmaz"}`);
  if (s.kosullar.toSorted().join() !== beklenen.kosullar.toSorted().join()) hatalar.push(`kosullar [${s.kosullar.join(", ")}]: bu sürede [${beklenen.kosullar.join(", ")}]`);
  if (s.nitelik?.soz !== beklenen.nitelik) hatalar.push(`nitelik '${s.nitelik?.soz ?? "null"}': bu sürede ${beklenen.nitelik ?? "null"}`);
  else if (s.nitelik !== null && !s.dayanaklar.some((d) => d.tr_uri === s.nitelik.tr_uri)) hatalar.push(`nitelik.tr_uri dayanaklarda yok: ${s.nitelik.tr_uri}`);

  if (s.sayi_kaynagi !== undefined && s.uzunluk !== undefined) hatalar.push("sayi_kaynagi ile uzunluk birlikte yazılamaz: sayının tek kaynağı olur");
  else if (KURALA_BAGLI.has(s.sure) && s.sayi_kaynagi === undefined) hatalar.push("sayi_kaynagi yok: bu sürenin sayısı uyum kuralından okunur, uzunluk yazılmaz");
  else if (!KURALA_BAGLI.has(s.sure) && s.uzunluk === undefined) hatalar.push("uzunluk yok: bu sürenin sayısı dosyada yazar, uyum kuralına bağlanmaz");
  for (const [alan, sure] of [["uzunluk_vergi", "idari_dava"], ["ikinci_sinir", "kvkk_kurula_sikayet"]]) {
    if ((s[alan] !== undefined) !== (s.sure === sure)) hatalar.push(`${alan} ${s[alan] === undefined ? "yok" : "yazılamaz"}: yalnız ${sure} süresinde bulunur, orada zorunludur`);
  }

  if (!takvimdeVar(s.gecerli_baslangic)) hatalar.push(`gecerli_baslangic takvimde yok: ${s.gecerli_baslangic}`);
  else if (s.gecerli_baslangic < EN_ERKEN_BASLANGIC) hatalar.push(`gecerli_baslangic ${EN_ERKEN_BASLANGIC} gününden önce olamaz: ${s.gecerli_baslangic}`);
  return hatalar;
}

const yinelenenler = (degerler) => [...new Set(degerler.filter((d, i) => degerler.indexOf(d) !== i))];

function sayimHatalari(s) {
  const kodlar = s.rejimler.map((r) => r.kod);
  const eksik = SEMA.$defs.Rejim.enum.filter((k) => !kodlar.includes(k));
  return [
    ...eksik.map((k) => `rejimler: ${k} yok`),
    // yinelenen kod, eksik kodla birlikte gelir; ayrıca yazılmaz
    ...(eksik.length === 0 ? yinelenenler(kodlar).map((k) => `rejimler: ${k} iki kez yazılmış`) : []),
    ...s.rejimler.filter((r) => r.kod !== "kanun_susuyor" && r.dayanaklar.length === 0).map((r) => `rejimler: ${r.kod} rejiminin dayanağı yok`),
  ];
}

function tatilHatalari(t) {
  const hatalar = yinelenenler(t.sabit.map((s) => s.ay_gun)).map((g) => `sabit: ${g} iki kez yazılmış`);
  for (const { ay_gun } of t.sabit) if (!takvimdeVar(`2024-${ay_gun}`)) hatalar.push(`sabit: takvimde yok: ${ay_gun}`);
  for (const [yil, bayramlar] of Object.entries(t.dini)) {
    const yanlis = Object.entries(bayramlar).filter(([, gun]) => !gun.startsWith(`${yil}-`) || !takvimdeVar(gun));
    hatalar.push(...yanlis.map(([ad, gun]) => `dini.${yil}.${ad}: o yılın bir günü değil: ${gun}`));
    const ara = (Date.parse(bayramlar.kurban) - Date.parse(bayramlar.ramazan)) / 86_400_000;
    // ay takviminde iki bayramın arası iki ay ve dokuz gündür; yer değiştirmeyi ve bir aylık kaymayı yakalar
    if (yanlis.length === 0 && (ara < 66 || ara > 70)) hatalar.push(`dini.${yil}: Kurban, Ramazan'dan 66–70 gün sonra olmalı (bulunan: ${ara})`);
  }
  const doluOlmali = Object.keys(t.dini).length > 0;
  for (const alan of ["kaynak", "alinma_tarihi"]) if ((t[alan] !== null) !== doluOlmali) hatalar.push(`${alan} ${doluOlmali ? "boş: bayram günlerinin kaynağı yazılır" : "dolu ama dini listesi boş"}`);
  if (t.alinma_tarihi !== null && !takvimdeVar(t.alinma_tarihi)) hatalar.push(`alinma_tarihi takvimde yok: ${t.alinma_tarihi}`);
  return hatalar;
}

const cezaHatalari = (c) => [
  ...yinelenenler(c.kanunlar.map((k) => k.kanun_no)).map((no) => `kanunlar: ${no} iki kez yazılmış`),
  // araç bu kanunlarda hesap yerine maddeyi adıyla yazar (tasarım §6.5, `baska_yol_var`)
  ...c.kanunlar.filter((k) => (k.yol === "baska" || k.odeme === "kendi") && k.madde === null).map((k) => `kanunlar: ${k.kanun_no} için madde yok: kendi yolunu ya da ödeme süresini yazan madde yazılır`),
];

// --- inceleme notu ----------------------------------------------------------------------------------------------------

/** Nesne anahtarlarını özyinelemeli sıralar (UTF-16 kod birimi sırası); dizilerin sırası kalır. */
const sirala = (d) =>
  Array.isArray(d)
    ? d.map(sirala)
    : d !== null && typeof d === "object"
      ? Object.fromEntries(
          Object.keys(d)
            .sort()
            .map((k) => [k, sirala(d[k])]),
        )
      : d;
const sha256 = (metin) => createHash("sha256").update(metin).digest("hex");

/** Kural-ozeti (tanımı dosya başında). */
export function kuralOzeti({ durum: _durum, ...gerisi }) {
  return sha256(JSON.stringify(sirala(gerisi), (alan, deger) => (DOGRULAMA_ALANLARI.includes(alan) ? undefined : deger)));
}

/** Satırın karar olarak okunuşu: vurgu, öndeki liste, başlık, alıntı, tablo ve onay kutusu işaretleri ile ayraç içleri atılır, küçük harfe çevrilir. */
function sade(satir) {
  let s = satir.normalize("NFC").replace(/[*_`]/g, "").replace(/^(?:[\s>#+|.)\d-]|\[[ xX]?\])+/, "");
  for (let once = ""; once !== s; ) [once, s] = [s, s.replace(/\([^()]*\)/g, " ")];
  return s.trim().toLocaleLowerCase("tr");
}
/** Karar bildiren satır. «Önceki karar: düzelt» gibi geçmişi anlatan satır bununla başlamaz. */
const ETIKET = /^(?:(?:(?:son|nihai|yeni|genel)\s+)?(?:karar|sonuç|hüküm)|kalite)(?!\p{L})/u;

/** Onay: notta tek karar satırı `## Karar: onay`, tek özet satırı güncel `Kural-ozeti` ve tek `Bakılan sürüm` dosyanın sürümüdür. Başka bir karar satırının olumlu mu olumsuz mu olduğuna bakılmaz, hiçbiri yazılamaz. */
function onayHatalari(not, belge) {
  const satirlar = not.split(/\r\n?|\n/).map((s) => s.trimEnd());
  const sadeler = satirlar.map(sade);
  const hatalar = [];
  if (satirlar.some((s) => /^\s*(?:[>*+-]\s*)*(?:`{3}|~{3})/.test(s))) hatalar.push("inceleme notunda kod bloğu olamaz: içindeki onay satırı onay sayılmaz");
  if (satirlar.some((s) => /<!--|^\s*<[\p{L}/!?]/u.test(s))) hatalar.push("inceleme notunda HTML olamaz: yorumdaki onay satırı ekranda görünmez");
  const tekSatir = (secer, beklenen, aciklama) => {
    const bulunan = satirlar.filter((_, i) => secer(sadeler[i]));
    if (bulunan.length !== 1 || bulunan[0] !== beklenen) hatalar.push(`inceleme notunda tek '${beklenen}' satırı olmalı (bulunan: ${bulunan.length === 0 ? "yok" : bulunan.map((s) => JSON.stringify(s)).join(", ")}); ${aciklama}`);
  };
  tekSatir((s) => ETIKET.test(s), "## Karar: onay", "karar, sonuç, hüküm ya da kalite diye başlayan başka satır yazılmaz: eski kararı «Önceki karar: …» diye yazın, bugünkünü bu satıra taşıyın");
  tekSatir((s) => /^kural-ozeti\s*:/.test(s), `Kural-ozeti: ${kuralOzeti(belge)}`, "dosya onaydan sonra değiştiyse inceleme yenilenir");
  const surumler = sadeler.filter((s) => s.startsWith("bakılan sürüm"));
  if (surumler.length !== 1 || /^bakılan sürüm\s*:\s*(\d+)(?![\d.,]*\d)/.exec(surumler[0])?.[1] !== String(belge.surum)) {
    hatalar.push(`inceleme notunda tek 'Bakılan sürüm: ${belge.surum}' satırı olmalı (bulunan: ${surumler.join(" / ") || "yok"}): inceleyen dosyanın bugünkü sürümüne bakmış olmalı`);
  }
  return hatalar;
}

// --- derleme ----------------------------------------------------------------------------------------------------------

/** `sureler/` altında beklenmeyen her girdi: başka ad, başka uzantı, bağlantı. */
function yabancilar(dizin) {
  const beklenen = new Set(["README.md", ...DOSYALAR.flatMap((ad) => [`${ad}.yaml`, `${ad}.inceleme.md`])]);
  const tara = (alt) =>
    readdirSync(join(dizin, alt), { withFileTypes: true }).flatMap((girdi) => {
      const ad = `${alt}${girdi.name}`;
      if (ad === "ortak" && girdi.isDirectory()) return tara("ortak/");
      return beklenen.has(ad) && girdi.isFile() ? [] : [ad];
    });
  return tara("");
}

const DENETIMLER = { [SAYIM]: sayimHatalari, [TATIL]: tatilHatalari, [CEZA]: cezaHatalari };

/**
 * `<kok>/sureler` dosyalarını `<kok>/gateway/src/uretilen/kurallar.json` ile birlikte derler. `taslakDahil` (testler ve sınav için) incelenmemiş dosyaları da gömer; dosyanın `durum`u değişmez.
 * @returns {{ katalog: object | null, hatalar: string[], uyarilar: string[], gomulmeyen: { sure: string, neden: string }[] }}  hata varsa `katalog` `null`, `gomulmeyen` boştur
 */
export function derle({ kok = DEPO_KOKU, taslakDahil = false } = {}) {
  const dizin = join(kok, "sureler");
  if (!existsSync(dizin)) return { katalog: null, hatalar: ["sureler: dizin yok"], uyarilar: [], gomulmeyen: [] };
  const hatalar = yabancilar(dizin).map((ad) => `sureler/${ad}: tanınmayan dosya ya da bağlantı`);
  const uyarilar = [];
  const { kurallar, hata } = kurallariOku(kok);
  if (hata !== undefined) return { katalog: null, hatalar: [...hatalar, hata], uyarilar, gomulmeyen: [] };

  const belgeler = new Map();
  for (const ad of DOSYALAR) {
    const goster = (ileti) => `sureler/${ad}.yaml: ${ileti}`;
    const yol = join(dizin, `${ad}.yaml`);
    if (!existsSync(yol)) {
      if (ad === CEZA) uyarilar.push(goster("dosya yok"));
      else hatalar.push(goster("dosya yok"));
      continue;
    }
    const { belge, hatalar: okumaHatalari } = belgeOku(yol, ad);
    if (belge === undefined) {
      hatalar.push(...okumaHatalari.map(goster));
      continue;
    }
    const bulunan = dayanaklariBul(belge).flatMap(({ d, yol: yer }) => dayanakHatalari(d, yolYaz(yer), belge.durum));
    if (ad in DENETIMLER) bulunan.push(...DENETIMLER[ad](belge));
    else {
      if (belge.sure !== ad) bulunan.push(`sure alanı dosya adıyla aynı olmalı: ${belge.sure}`);
      bulunan.push(...alanHatalari(belge));
      const sayi = sayiDenetimi(belge, kurallar);
      bulunan.push(...sayi.hatalar);
      uyarilar.push(...sayi.uyarilar.map(goster));
    }
    if (belge.durum === "ajan_incelemeli") {
      const not = join(dizin, `${ad}.inceleme.md`);
      if (existsSync(not)) bulunan.push(...onayHatalari(metinOku(not), belge));
      else bulunan.push("inceleme notu yok: 'ajan_incelemeli' dosya onaylanmış olmalı");
    }
    hatalar.push(...bulunan.map(goster));
    belgeler.set(ad, belge);
  }
  if (hatalar.length > 0) return { katalog: null, hatalar, uyarilar, gomulmeyen: [] };

  const gomulur = (belge) => belge !== undefined && (taslakDahil || belge.durum === "ajan_incelemeli");
  /** Sürenin gömülmesi için onaylı olması gerekenlerden onaysızlar: kendisi ve dayandığı ortak dosyalar. */
  const engeller = (sure) =>
    [sure, SAYIM, TATIL, ...(CEZA_YOLUNA_BAGLI.has(sure) ? [CEZA] : [])]
      .filter((ad) => !gomulur(belgeler.get(ad)))
      .map((ad) => `${ad === sure ? "" : `${ad}.yaml `}${belgeler.has(ad) ? `durumu '${belgeler.get(ad).durum}'` : "yok"}`);
  const gomulmeyen = SURELER.map((sure) => ({ sure, neden: engeller(sure).join("; ") })).filter((g) => g.neden !== "");
  const [sayim, tatil, ceza] = [SAYIM, TATIL, CEZA].map((ad) => belgeler.get(ad));
  const { sabit, dini, kaynak, alinma_tarihi, dayanaklar } = tatil;
  const icerik = sirala({
    sureler: SURELER.filter((ad) => engeller(ad).length === 0).map((ad) => belgeler.get(ad)),
    sayim: gomulur(sayim) ? sayim : { surum: sayim.surum, durum: sayim.durum, rejimler: [], elektronik_teblig: { genel: [], vergi: [] } },
    takvim: gomulur(tatil) ? { sabit, dini, kaynak, alinma_tarihi, dayanaklar } : { sabit: [], dini: {}, kaynak: null, alinma_tarihi: null, dayanaklar: [] },
    ceza_yollari: gomulur(ceza) ? ceza.kanunlar : [],
  });
  return { katalog: { surum: sha256(JSON.stringify(icerik)).slice(0, 12), ...icerik }, hatalar, uyarilar, gomulmeyen };
}

// --- komut satırı -----------------------------------------------------------------------------------------------------

/** Sürelerin dayandığı bütün maddeler, bağlı uyum kurallarınınkiler dâhil. */
const butunDayanaklar = (katalog, kurallar) => [
  ...dayanaklariBul(katalog).map(({ d }) => d),
  ...katalog.sureler.flatMap((s) => [s.sayi_kaynagi, s.ikinci_sinir]).flatMap((k) => (k === undefined ? [] : kurallar.find((r) => r.kimlik === k.kural).dayanaklar)),
];

/** Doğrulama bu kadar gün kala `--hepsi` kalan günü yazar: CI, dolduğu gün kırmızıya döner. */
const YAKLASTI_GUN = 45;
/** Doğrulamanın dolmasına az kaldıysa tek satır; dolmuşsa `calisirkenDuranlar` söyler. */
function kalanGun(dayanaklar) {
  const enEski = Math.min(...dayanaklar.map((d) => Date.parse(d.dogrulama_tarihi ?? "")));
  const son = enEski + TAZELIK_GUN * 86_400_000;
  const kalan = (son - Date.parse(bugunIstanbul())) / 86_400_000;
  return kalan >= 0 && kalan <= YAKLASTI_GUN ? `doğrulama: ${kalan} gün kaldı (son gün ${new Date(son).toISOString().slice(0, 10)}); yenilenmezse ertesi gün hiçbir süre hesaplanmaz` : null;
}

/** Gömülü süreyi çalışırken durduracak eksikler: bayat ya da boş doğrulama, bu yılın ya da gelecek yılın bayram günleri. */
function calisirkenDuranlar(katalog, dayanaklar) {
  const bugun = bugunIstanbul();
  const bayat = dayanaklar.filter((d) => d.metin_sha256 === null || d.dogrulama_tarihi === null || Date.parse(bugun) - Date.parse(d.dogrulama_tarihi) > TAZELIK_GUN * 86_400_000);
  const yil = Number(bugun.slice(0, 4));
  return [
    ...[...new Set(bayat.map((d) => d.tr_uri))].map((u) => `doğrulaması yok ya da ${TAZELIK_GUN} günden eski: ${u}`),
    ...[yil, yil + 1].filter((y) => katalog.takvim.dini[y] === undefined).map((y) => `bayram günleri yok: ${y}`),
  ];
}

/** Üretilen dosyanın metni. Pakete metin olarak girer: girinti yoktur, üst düzey listelerin her kaydı (süre, ceza kanunu) kendi satırındadır. */
function katalogMetni(katalog) {
  const deger = (d) => (Array.isArray(d) && d.length > 0 ? `[\n${d.map((kayit) => JSON.stringify(kayit)).join(",\n")}\n]` : JSON.stringify(d));
  return `{\n${Object.entries(katalog).map(([ad, d]) => `${JSON.stringify(ad)}:${deger(d)}`).join(",\n")}\n}\n`;
}

const KONSOL = { yaz: (s) => console.log(s), hata: (s) => console.error(s) };

/** `cikti` yalnız testler içindir. @returns {number} çıkış kodu */
export function main(argumanlar, cikti = KONSOL) {
  const secenekler = { kok: DEPO_KOKU, cikti: undefined, ozet: undefined };
  let kontrol = false;
  let hepsi = false;
  for (let i = 0; i < argumanlar.length; i++) {
    const ad = argumanlar[i].replace(/^--/, "");
    if (argumanlar[i] === "--kontrol") kontrol = true;
    else if (argumanlar[i] === "--hepsi") hepsi = true;
    else if (argumanlar[i].startsWith("--") && ad in secenekler && argumanlar[i + 1] !== undefined) secenekler[ad] = resolve(argumanlar[++i]);
    else {
      cikti.hata(`anlaşılmayan seçenek: ${argumanlar[i]} (kullanım: [--kontrol | --hepsi] [--kok <dizin>] [--cikti <dosya>] | --ozet <dosya>)`);
      return 1;
    }
  }
  const { kok, ozet, cikti: dosya = join(kok, "gateway", "src", "uretilen", "sureler.json") } = secenekler;

  if (ozet !== undefined) {
    const ad = dosyaAdi(ozet);
    const { belge, hatalar } = ad === undefined ? { hatalar: ["süre dosyası değil"] } : belgeOku(ozet, ad);
    if (belge === undefined) {
      cikti.hata(hatalar.join("\n"));
      return 1;
    }
    cikti.yaz(kuralOzeti(belge));
    return 0;
  }

  const { katalog, hatalar, uyarilar, gomulmeyen } = derle({ kok });
  for (const u of uyarilar) cikti.hata(`uyarı: ${u}`);
  for (const { sure, neden } of gomulmeyen) cikti.hata(`uyarı: gömülmedi: ${sure} (${neden})`);
  if (hatalar.length > 0) {
    cikti.hata([`süre dosyaları derlenemedi (${hatalar.length} hata):`, ...hatalar].join("\n  "));
    return 1;
  }
  const yeni = katalogMetni(katalog);
  const ozetSatiri = `gömülü süre: ${katalog.sureler.length}/${SURELER.length}`;
  if (kontrol || hepsi) {
    // uyarı veren süre de eksiktir: uyum kuralı yayında olmayan süre gömülür ama hesaplanmaz
    const dayanaklar = hepsi ? butunDayanaklar(katalog, kurallariOku(kok).kurallar) : [];
    const duranlar = hepsi ? calisirkenDuranlar(katalog, dayanaklar) : [];
    for (const d of duranlar) cikti.hata(`uyarı: ${d}`);
    const kalan = kalanGun(dayanaklar);
    if (kalan !== null) cikti.yaz(kalan);
    const eksik = hepsi && gomulmeyen.length + uyarilar.length + duranlar.length > 0;
    if (eksik) cikti.hata(`--hepsi: sürelerin hepsi hesaplanmıyor (${ozetSatiri}); nedenleri yukarıda`);
    const eski = existsSync(dosya) ? metinOku(dosya).replaceAll("\r\n", "\n") : null;
    if (eski === yeni) {
      cikti.yaz(`${dosya}: güncel (${ozetSatiri})`);
      return eksik ? 1 : 0;
    }
    cikti.hata(`${dosya}: ${eski === null ? "dosya yok" : "güncel değil"}; \`node scripts/sureler.mjs\` çalıştırıp sonucu commit edin`);
    return 1;
  }
  mkdirSync(dirname(dosya), { recursive: true });
  writeFileSync(dosya, yeni);
  cikti.yaz(`${dosya}: yazıldı (${ozetSatiri})`);
  return 0;
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = main(process.argv.slice(2));
