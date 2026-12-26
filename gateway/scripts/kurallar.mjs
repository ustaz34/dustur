// Uyum kataloğu derleyicisi (uyum katmanı spec §5.3, §5.6): kurallar/**/*.yaml → gateway/src/uretilen/kurallar.json.
//
//   npm run kurallar                  kurallar/**/*.yaml → src/uretilen/kurallar.json (yazar)
//   npm run kurallar -- --kontrol     dosya yaml'lardan üretilenle aynı değilse 1 ile çıkar (CI)
//   npm run kurallar -- --ozet <dosya>  bir kural dosyasının Kural-ozeti'ni (aşağıya bak) yazdırır; başka bir şey yapmaz
//   npm run kurallar -- --kart-ozet <dosya>  kart taşıyan bir kural dosyasının Kart-ozeti'ni (aşağıya bak) yazdırır; başka bir şey yapmaz
//   --kart-zorunlu                    taslak olmayan her kuralda `kart` alanını, kart sözlüğü varsa her iş için bir kuralı şart koşar (yoksa kart isteğe bağlıdır)
//   --kok <dizin>                     depo kökü yerine başka kök (testler için): kurallar <kok>/kurallar altından okunur,
//                                     çıktı varsayılan olarak <kok>/gateway/src/uretilen/kurallar.json'a yazılır (gerçek dosyaya DEĞİL)
//   --cikti <dosya>                   çıktı yolu (testler için)
//
// Denetimler (biri bile tutmazsa HİÇBİR çıktı yazılmaz, çıkış kodu 1; bütün hatalar birlikte listelenir; her *.yaml ya kurala dönüşür ya da hata verir, sessizce atlanmaz):
//   - İZİN LİSTESİ: kurallar/ altında yalnız (bağlantı olmayan) dizinler, kurallar/README.md, küçük harfli *.yaml kural dosyaları ve küçük harfli *.inceleme.md notları kabul edilir.
//     Başka HER girdi hatadır ("tanınmayan dosya/bağlantı: <kurallar/'a göre yol>"): .YAML/.Yaml, .yml, .yaml.txt, .bak, ~, .json, uzantısız dosya, sembolik bağlantı ve
//     Windows junction'ı (bağlantılar izlenmez; kırık olanlar dâhil). *.yml/.YAML gibi yanlış yazılmış kural uzantıları ayrıca "uzantı '.yaml' (küçük harf) olmalı" der.
//     siniflandirma/ içinde sutunlar.yaml, paketler.yaml ve arama-ipuclari.yaml, kart/ içinde sorular.yaml ve bosluklar.yaml, saklama/ içinde kayitlar.yaml dışındaki her girdi hatadır;
//   - YAML hatası VE YAML uyarısı hatadır; tekrarlı anahtar, çok belgeli dosya hatadır; kendine dönen (döngüsel) takma ad ve aşırı derin belge hatadır (ham yığın izi yazılmaz);
//   - her dosya contract/schemas/kural.schema.json'a uyar (şema, proje-profili.schema.json'ı $ref ile kullanır);
//   - yerleşim kurallar/<alan>/<kimlik>.yaml: dizin 'alan'a, kimlik öneki (ilk parça) 'alan'a, kimlik dosya adına eşit; kimlikler tekil; `ilgili` kimliklerinin hepsi var;
//   - parametre adları kural içinde tekil;
//   - ajana giden serbest metinde (`baslik`, `yukumluluk`, `istisnalar[].ozet`, `celiski_notu.not`, parametrelerin metin değerleri) çalışma notu kalmaz: «… NOTU»,
//     «İnceleme notu» gibi etiketler, `TODO`, `FIXME` ve metin bloğu içindeki `#` satırı (YAML'da yorum değil metindir) her durumda hatadır (taslakların `[TASLAK — DOĞRULANMADI]` etiketi serbesttir);
//   - `kart` alanı (kuralın iş kartındaki karşılığı, kit spec §6.2) her durumda içerik denetiminden geçer: `dayanak` kuralın tek bir alıntısından, sözcük ortasından kesilmemiş birebir
//     parçadır; metindeki süre alıntıda ya da parametrede vardır, okunamayan süre hatadır; sonuç cümlesi, adres ve çalışma notu yoktur (ayrıntı: kurallar-kart.mjs);
//   - dayanak tarihleri gerçek takvim günüdür (şema yalnız deseni sınar) ve gelecekte değildir (bugün: İstanbul takvimi); tohumdan (`arsiv_tohum`) doğrulanan kaydın tarihi tohumun
//     görüntü gününü (`TOHUM.goruntuTarihi`) aşamaz: donuk görüntü sonraki günlerin mevzuatını doğrulamaz (kanıt tarihi, kurallar/README.md);
//   - durumu `taslak` olmayan her kuralın her dayanağında (`istisnalar[].dayanak` dâhil) `metin_sha256`, `dogrulama_tarihi` ve `dogrulama_kaynagi` doludur;
//   - dayanağın `tertip` alanı yalnız `tr://kanun/<no>` adresinde yazılabilir; `resmi_link` bir mevzuat numarası taşıyorsa (sorgu parametresi büyük/küçük harfe duyarsız ya da `/MevzuatMetin/<tür>.<tertip>.<no>.pdf` yolu) o numara dayanağın `tr://` adresindeki numarayla aynıdır; tür ve tertip de uyuşur (ayrıntı: kurallar-baglanti.mjs)
//     (yanıttaki bağlantı yalnız bu iki alandan kurulur; numaradan tertip TAHMİN EDİLMEZ, src/uyum/resmi-link.ts);
//   - durumu `ajan_incelemeli` ya da `hukukcu_onayli` olan her kuralın yanında <kimlik>.inceleme.md vardır; notta TAM BİR `## Karar: onay` satırı ve TAM BİR
//     `Kural-ozeti: <sha256>` satırı bulunur, nottaki özet kuralın bugünkü özetine eşittir (kural değiştiyse eski onay geçerli sayılmaz); kural `celiski_taramasi: yapildi` ya da `kismi` taşır (`kismi`: çelişki taraması yalnız ikincil kaynaklardan yapıldı, canlı Kurul/içtihat taraması bekliyor; `yapilmadi` ile terfi edilemez);
//   - durum `hukukcu_onayli` HİÇBİR kural için kabul edilmez (kullanıcı kararı 2026-12-21: gerçek hukukçu onayı yok; en çok `ajan_incelemeli`); `terfi_kilidi: true` taşıyan kural
//     `taslak` kalmalıdır (kilit yalnız insan kararıyla, alanı silerek kaldırılır; `kural-dogrula` kilitli taslağı atlar);
//   - kart taşıyan, taslak olmayan her kuralın notunda, hukuki onaydan ayrı olarak, TAM BİR `## Kart: onay` satırı ve TAM BİR `Kart-ozeti: <sha256>` satırı bulunur ve özet günceldir;
//     kart taşımayan kuralın notunda kart onayı kalamaz (öksüz kart onayı);
//   - inceleme notunda HTML olamaz (herhangi bir yerde `<!--`, satır başında etiket) ve kod bloğunun nerede bittiği bellidir (`notBicimHatalari`); onay satırları kod bloğunun dışında durur,
//     ikinci bir karar satırı kod bloğunda bile olsa hatadır (`notOkumalari`); yeniden incelemede madde olarak yazılan son karar da ret olamaz (`kararMaddesiHatalari`);
//   - öksüz .inceleme.md (yanında <kimlik>.yaml olmayan) hatadır.
//
// Kural-ozeti = sha256 (onaltılık, 64 hane) of JSON.stringify(sirala(k)); k = kuralın kendisi, ama (1) üst düzey `durum` ve `kart` ve (2) her dayanaktaki (`istisnalar[].dayanak` dâhil)
// `metin_sha256`, `dogrulama_tarihi`, `dogrulama_kaynagi` çıkarılmış hâli; `sirala` nesne anahtarlarını özyinelemeli sıralar (UTF-16 kod birimi sırası), dizilerin sırası kalır;
// JSON.stringify boşluksuzdur (girinti yok), UTF-8. Yani durum, kart ve doğrulama alanları dışındaki HER değişiklik (tetik, yükümlülük, alıntı, parametre, sürüm, çelişki notu…) özeti değiştirir.
// `--ozet <dosya>` bunu hesaplar.
//
// Kart-ozeti = aynı yolla sha256 of JSON.stringify(sirala({ kart: k.kart, kural_ozeti: <k'nin Kural-ozeti'si> })). Kuralın özetini içerdiği için kural değişince iki onay da düşer; yalnız kart
// değişince Kural-ozeti, yani hukuki onay, geçerli kalır. `--kart-ozet <dosya>` bunu hesaplar.
//
// `kurallar/siniflandirma/` kural değildir ve kural olarak okunmaz; ama dizin varsa `sutunlar.yaml`, `paketler.yaml` (sema_tara sözlükleri) ve `arama-ipuclari.yaml`
// (katalog dışı işaretçilerin `mevzuat_ara` arama ipuçları, spec §5.5) birleştirilip contract/schemas/siniflandirma.schema.json ile doğrulanır ve çıktıya
// `siniflandirma` alanı olarak gömülür (`katalog_surumu` onu da kapsar). Dizin yoksa alan yazılmaz.
// Şemanın ifade edemediği denetimler: desenin derlenmesi ve katlanmış (küçük ASCII) ada göre yazılmış olması, grupta sınırsız tekrar (ReDoS) olmaması, kişisel olmayan
// örnek adlara (id, created_at, urun_adi, fiyat, stok) ve boş ada uymaması, desen ve (normalleştirilmiş) paket adı tekilliği, arama ipucu konusunun tekilliği ve
// ifadenin (tur de verilmişse türün) kırpıldıktan sonra boş olmaması.
//
// `kurallar/kart/` da kural değildir: dizin varsa `sorular.yaml` (profil alanlarının sorusu) ve `bosluklar.yaml` (kuralı olmadığı bilinen konular; kit spec §6.3) aynı yolla birleştirilip
// contract/schemas/kart-sozlugu.schema.json ile doğrulanır ve çıktıya `kart_sozlugu` alanı olarak gömülür (`katalog_surumu` onu da kapsar). Şemanın ifade edemediği denetimler
// kurallar-kart.mjs `sozlukHatalari`ndadır: tetikte geçen her alanın sorusu, kapanmış boşluk, taslağı ele veren metin.
//
// `kurallar/saklama/` da kural değildir: dizin varsa `kayitlar.yaml` (hangi kaydın saklama süresini hangi kuralın hangi parametresi söyler; uyum ikinci tur tasarımı §4) aynı yolla
// contract/schemas/saklama.schema.json ile doğrulanır ve çıktıya `saklama_sozlugu` alanı olarak gömülür (`katalog_surumu` onu da kapsar). Şemanın ifade edemediği denetimler `saklamaHatalari`ndadır.
//
// Çıktı: { katalog_surumu, kurallar: [ ... ] }. Belirlidir: kurallar kimliğe göre (UTF-16 kod birimi sırası) sıralı, nesne anahtarları sıralı,
// iki boşluk girinti, LF satır sonu ve sonda tek yeni satır. `katalog_surumu`, `katalog_surumu` dışındaki içeriğin (kanonik, sıkı JSON)
// sha256'sının ilk 12 onaltılık hanesidir; dosya yerleşiminden bağımsızdır. `--kontrol` satır sonlarını normalleştirerek karşılaştırır
// (Windows'ta autocrlf dosyayı CRLF bırakabilir).
//
// Bu betik YALNIZ derleme anında çalışır (Node); Worker çalışma zamanında Ajv ya da yaml kullanmaz.

import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { TOHUM } from "./kural-dogrula/tohum.mjs";
import { DEPO_KOKU, kartSozluguDogrulayicisi, kuralDogrulayicilari, SAKLAMA_BIRIMLERI, saklamaDogrulayicisi, siniflandirmaDogrulayicisi, SOZLUK_DIZINLERI } from "./kurallar-ajv.mjs";
import { baglantiHatalari } from "./kurallar-baglanti.mjs";
import { calismaNotuHatalari, kartHatalari, sozlukHatalari } from "./kurallar-kart.mjs";

const KURALLAR_DIZINI = "kurallar";
const SINIFLANDIRMA_DIZINI = "siniflandirma";
/** [dosya adı, birleşik nesnedeki anahtarları]. Sıra çıktıyı etkilemez (anahtarlar sıralanır) ama hata mesajı sırasını belirler. */
const SINIFLANDIRMA_DOSYALARI = [
  ["sutunlar.yaml", "sutunlar"],
  ["paketler.yaml", "paketler"],
  ["arama-ipuclari.yaml", "arama_ipuclari"],
];
const KART_DIZINI = "kart";
/** Kart sözlüğünün dosyaları; biçimi `SINIFLANDIRMA_DOSYALARI` gibidir. */
const KART_DOSYALARI = [
  ["sorular.yaml", "sorular"],
  ["bosluklar.yaml", "bosluklar"],
];
const SAKLAMA_DIZINI = "saklama";
const SAKLAMA_DOSYALARI = [["kayitlar.yaml", "kayitlar", "kuralsiz"]];
/** Hiçbir sütun deseninin uymaması gereken kişisel olmayan adlar (aşırı açgözlü desene karşı derleme anı koruması; asıl yanlış-pozitif sınaması testlerdedir). */
const NOTR_SUTUN_ORNEKLERI = ["id", "created_at", "updated_at", "urun_adi", "fiyat", "stok"];
const CIKTI_YOLU = ["gateway", "src", "uretilen", "kurallar.json"];
const KATALOG_SURUMU_HANE = 12;
const INCELEME_SONEKI = ".inceleme.md";

class UretimHatasi extends Error {}

const lf = (metin) => metin.replace(/\r\n/g, "\n");

/** UTF-16 kod birimi sırası (yerel ayardan bağımsız; `localeCompare` kullanılmaz). */
const karsilastir = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Nesne anahtarlarını özyinelemeli sıralar (UTF-16 kod birimi sırası). Diziler yerinde kalır. */
function sirala(deger) {
  if (Array.isArray(deger)) return deger.map(sirala);
  if (deger !== null && typeof deger === "object") {
    return Object.fromEntries(
      Object.keys(deger)
        .sort()
        .map((anahtar) => [anahtar, sirala(deger[anahtar])]),
    );
  }
  return deger;
}

function metinOku(yol) {
  return readFileSync(yol, "utf-8").replace(/^\uFEFF/, "");
}

const ilkSatir = (metin) => String(metin).split("\n")[0];

/**
 * YAML dosyasını okur. Sözdizimi hatası, tekrarlı anahtar, çok belgeli dosya VE uyarılar hata sayılır (`parse` uyarıları yutardı).
 * @returns {{ deger?: unknown, hatalar: string[] }}  hata varsa `deger` yoktur.
 */
function yamlOku(yol) {
  const hatalar = [];
  let belge;
  try {
    belge = parseDocument(metinOku(yol)); // tekrarlı anahtar ve sözdizimi hatası belge.errors'a düşer; uyarılar belge.warnings'e
  } catch (hata) {
    return { hatalar: [`YAML okunamadı: ${ilkSatir(hata.message)}`] };
  }
  for (const h of belge.errors) hatalar.push(`YAML okunamadı: ${ilkSatir(h.message)}`);
  for (const u of belge.warnings) hatalar.push(`YAML uyarısı (hata sayılır): ${ilkSatir(u.message)}`);
  if (hatalar.length > 0) return { hatalar };
  try {
    return { deger: belge.toJS(), hatalar };
  } catch (hata) {
    return { hatalar: [`YAML okunamadı: ${ilkSatir(hata.message)}`] };
  }
}

// --- şema hataları -----------------------------------------------------------------------------------------------

/** Bir tetik düğümünün hangi dala ait olduğu (anahtarlarından). Düğüm nesne değilse null. */
function tetikDali(d) {
  if (d === null || typeof d !== "object" || Array.isArray(d)) return null;
  if ("tum" in d) return "TumTetigi";
  if ("herhangi" in d) return "HerhangiTetigi";
  if ("degil" in d) return "DegilTetigi";
  if ("her_zaman" in d) return "HerZamanTetigi"; // `alan` ile karışım da bu dalın hatası olur (ek anahtar), yanlış dalın değil
  if ("alan" in d) return ">=" in d ? "BuyukEsitTetigi" : "<" in d ? "KucukTetigi" : "IcindeTetigi";
  return "EsitlikTetigi";
}

/**
 * Ajv hatalarını okunur satırlara çevirir. `Tetik` bir `anyOf`'tur: her tetik düğümü için sekiz dalın hepsi denenir ve hepsi hata üretir.
 * Düğümün anahtarlarından asıl dal bulunur (tum / herhangi / degil / her_zaman / alan+icinde / alan+>= / alan+< / eşitlik); yalnız o dalın hataları gösterilir,
 * böylece bir yazım hatası onlarca satıra dönüşmez. Düğüm NESNE DEĞİLSE (null, sayı, dizi…) asıl dal yoktur ve dal hatalarının hepsi elenirdi;
 * bu durumda `Tetik` `anyOf`'unun kendisi tek satırlık hataya çevrilir (aksi hâlde kural sessizce düşerdi).
 * Hiç satır üretilemezse çağıran genel bir hata ekler; geçersiz belge ASLA sessiz geçmez.
 */
function semaHatalari(hatalar, dalAdlari = new Map(), tetikSemasi = null) {
  const satirlar = [];
  const gorulen = new Set();
  const asilDal = new Set(); // düğümün kendi dalının satırları
  const ekle = (satir) => {
    if (!gorulen.has(satir)) {
      gorulen.add(satir);
      satirlar.push(satir);
    }
  };
  for (const h of hatalar) {
    const yer = h.instancePath === "" ? "(kök)" : h.instancePath;
    if (h.keyword === "anyOf") {
      // özet; ayrıntı dalların kendi hatalarında. Tetik düğümü nesne değilse dalların hatası elendiğinden özet burada yazılır.
      if (tetikSemasi !== null && h.parentSchema === tetikSemasi && tetikDali(h.data) === null) {
        ekle(`${yer}: tetik bir nesne olmalı (tum, herhangi, degil, { alan: değer }, { alan, icinde }, { alan, ">=" | "<" } ya da { her_zaman: true }); bulunan: ${h.data === null ? "null" : Array.isArray(h.data) ? "dizi" : typeof h.data}`);
      }
      continue;
    }
    if (h.keyword === "if") continue; // "then" hatasının özeti; ayrıntı `then` içinde
    if (h.propertyName !== undefined) continue; // tanınmayan anahtarın ayrıntısı; `propertyNames` hatası adını söyler
    // `anyOf: [değer, null]` alanlarında (celiski_notu, metin_sha256…) dolu bir değer için "must be null" gürültüsü; asıl hata değer dalındadır.
    // (`celiski_taramasi: yapilmadi` iken not dolu olması ise `then` dalının "must be null" hatasıdır ve gösterilir.)
    if (h.keyword === "type" && h.params.type === "null" && /\/anyOf\/\d+\/type$/.test(h.schemaPath) && h.data !== null) continue;
    const dal = dalAdlari.get(h.parentSchema);
    if (dal !== undefined && tetikDali(h.data) !== dal) continue; // başka bir dalın (yanlış dalın) hatası
    let ileti = h.message ?? h.keyword;
    if (h.keyword === "additionalProperties") ileti = `bilinmeyen alan: ${h.params.additionalProperty}`;
    else if (h.keyword === "propertyNames") ileti = `bilinmeyen alan: ${h.params.propertyName}`;
    else if (h.keyword === "enum") ileti = `${ileti} (${h.params.allowedValues.length > 20 ? `${h.params.allowedValues.length} değerden biri` : h.params.allowedValues.map((d) => JSON.stringify(d)).join(", ")})`;
    else if (h.keyword === "const") ileti = `${ileti} (${JSON.stringify(h.params.allowedValue)})`;
    ekle(`${yer}: ${ileti}`);
    if (dal !== undefined) asilDal.add(`${yer}: ${ileti}`);
  }
  const AZAMI = 12;
  // Kesilirken asıl nedeni söyleyen satır kaybolmaz: karışık düğümde (`her_zaman` + `alan`) her `icinde` dalı da iki satır üretir.
  if (satirlar.length > AZAMI) return [...satirlar.filter((s) => asilDal.has(s)), ...satirlar.filter((s) => !asilDal.has(s))].slice(0, AZAMI).concat(`… (+${satirlar.length - AZAMI} hata daha)`);
  return satirlar;
}

/**
 * Ajv çağrısı fırlattıysa (yığın taşması): belge kendine dönen (döngüsel) bir takma ad (`a: &x [*x]`) ya da aşırı derin iç içe yapı içeriyor.
 * Ham yığın izi yazılmaz; kural kataloğa girmez ve derleme başarısız olur.
 */
const dogrulamaCokmesi = (hata) =>
  hata instanceof RangeError
    ? "belge doğrulanamadı: kendine dönen (döngüsel) YAML takma adı ya da aşırı derin iç içe yapı içeriyor"
    : `belge doğrulanamadı: ${ilkSatir(hata?.message ?? hata)}`;

/** Şema doğrulaması başarısızsa en az bir satır döndürür (ayrıntı üretilemese bile). */
const semaSatirlari = (hatalar, dalAdlari, tetikSemasi) => {
  const satirlar = semaHatalari(hatalar, dalAdlari, tetikSemasi);
  return satirlar.length > 0 ? satirlar : ["geçersiz belge (şema hatası ayrıntısı üretilemedi)"];
};

// --- gömülen sözlükler (siniflandirma/, kart/, saklama/) --------------------------------------------------------------------

/**
 * Paket adı karşılaştırma biçimi: `_` dizileri `-` (PyPI normalleştirmesinin npm ile çelişmeyen kısmı; `.` korunur çünkü `mailgun.js` ile `mailgun-js` ayrı npm paketleridir). gateway/src/uyum/sema.ts `paketAdiKatla` ile AYNI kural; ikisi birlikte değişir
 * (test/uyum/sema-sozluk.test.ts ikisinin yinelenen kaydı aynı yakaladığını sınar).
 */
const paketAdiKatla = (ad) => ad.replace(/_+/g, "-");

/** Bir sütun deseninin şemanın ifade edemediği hataları. */
function sutunDesenHatalari(desen) {
  let re;
  try {
    re = new RegExp(desen, "u");
  } catch (hata) {
    return [`desen derlenemedi: ${hata.message}`];
  }
  const hatalar = [];
  const kacissiz = desen.replace(/\\./g, ""); // `\.` gibi kaçışlar (`\_` değil, yalnız `\x`) çıkarılır; kalanı katlanmış ad üzerinde anlamlı olmalı
  if (/[^\x20-\x7e]/.test(kacissiz)) hatalar.push("desen ASCII dışı karakter içeriyor (adlar ASCII'ye katlanarak eşleştirilir)");
  if (/[A-Z]/.test(kacissiz)) hatalar.push("desen büyük harf içeriyor (adlar küçük harfe katlanarak eşleştirilir; `i` bayrağı yoktur)");
  if (/\)[+*]|\)\{[0-9]*,/.test(kacissiz)) hatalar.push("gruba sınırsız tekrar uygulanamaz (ReDoS riski): `(…)+`, `(…)*`, `(…){n,}`");
  if (re.test("")) hatalar.push("desen boş ada uyuyor (her sütunu işaretlerdi)");
  for (const ornek of NOTR_SUTUN_ORNEKLERI) if (re.test(ornek)) hatalar.push(`desen kişisel olmayan '${ornek}' adına uyuyor`);
  return hatalar;
}

/**
 * `kurallar/<dizinAdi>/` içindeki sözlük dosyalarını (`dosyalar`: [ad, ...kök anahtarları]) tek nesnede birleştirir; `yerler` anahtardan dosya yoluna gider (hata iletisi için). Dizin yoksa null
 * (alan çıktıya yazılmaz). Dizin varsa dosyaların hepsi şarttır, başka girdi olamaz. Hatalar `hatalar` dizisine eklenir; hata varsa null döner.
 * @returns {{ birlesik: object, yerler: Record<string, string> } | null}
 */
function sozlukOku(kok, dizinAdi, dosyalar, goster, hatalar) {
  const dizin = join(kok, KURALLAR_DIZINI, dizinAdi);
  if (!existsSync(dizin)) return null;
  // Bağlantı ya da dizin olmayan girdi dosya keşfinde ("tanınmayan dosya/bağlantı") zaten bildirildi; içeriği okunmaz.
  const durum = lstatSync(dizin);
  if (durum.isSymbolicLink() || !durum.isDirectory()) return null;

  const onceki = hatalar.length;
  // İzin listesi: yalnız beklenen dosyalar, hepsi bağlantı olmayan düz dosya. Başka her girdi (alt dizin, README, .bak, bağlantı…) hatadır.
  const beklenen = new Set(dosyalar.map(([d]) => d));
  const girdiler = new Map();
  for (const girdi of readdirSync(dizin, { withFileTypes: true }).sort((a, b) => karsilastir(a.name, b.name))) {
    girdiler.set(girdi.name, girdi);
    if (!beklenen.has(girdi.name) || girdi.isSymbolicLink() || !girdi.isFile()) hatalar.push(`tanınmayan dosya/bağlantı: ${dizinAdi}/${girdi.name}`);
  }
  const birlesik = {};
  const yerler = {};
  for (const [dosya, ...anahtarlar] of dosyalar) {
    const yol = join(dizin, dosya);
    const ad = goster(yol);
    for (const anahtar of anahtarlar) yerler[anahtar] = ad;
    const girdi = girdiler.get(dosya);
    if (girdi !== undefined && (girdi.isSymbolicLink() || !girdi.isFile())) continue; // bağlantı/dizin: yukarıda bildirildi, okunmaz
    if (girdi === undefined) {
      hatalar.push(`${ad}: dosya yok (${dizinAdi}/ dizini varsa ${dosyalar.map(([d]) => d).join(" ve ")} birlikte olmalı)`);
      continue;
    }
    const { deger: belge, hatalar: yamlHatalari } = yamlOku(yol);
    if (yamlHatalari.length > 0) {
      for (const h of yamlHatalari) hatalar.push(`${ad}: ${h}`);
      continue;
    }
    if (belge === null || typeof belge !== "object" || Array.isArray(belge)) {
      hatalar.push(`${ad}: kök bir nesne olmalı (${anahtarlar.map((a) => `\`${a}:\``).join(", ")} listesi)`);
      continue;
    }
    for (const k of Object.keys(belge)) if (!anahtarlar.includes(k)) hatalar.push(`${ad}: bilinmeyen anahtar: ${k} (yalnız ${anahtarlar.map((a) => `'${a}'`).join(", ")} olabilir)`);
    for (const anahtar of anahtarlar) {
      if (!(anahtar in belge)) hatalar.push(`${ad}: '${anahtar}' anahtarı yok`);
      else birlesik[anahtar] = belge[anahtar];
    }
  }
  return hatalar.length > onceki ? null : { birlesik, yerler };
}

/** `kurallar/siniflandirma/` → `{ sutunlar, paketler, arama_ipuclari }`; dizin yoksa ya da hata varsa null. */
function siniflandirmaOku(kok, goster, hatalar) {
  const okunan = sozlukOku(kok, SINIFLANDIRMA_DIZINI, SINIFLANDIRMA_DOSYALARI, goster, hatalar);
  if (okunan === null) return null;
  const { birlesik, yerler } = okunan;
  const onceki = hatalar.length;

  const dogrula = siniflandirmaDogrulayicisi();
  if (!dogrula(birlesik)) {
    for (const satir of semaSatirlari(dogrula.errors, new Map(), null)) {
      const hangisi = satir.startsWith("/paketler") ? "paketler" : satir.startsWith("/arama_ipuclari") ? "arama_ipuclari" : "sutunlar";
      hatalar.push(`${yerler[hangisi]}: şema: ${satir}`);
    }
    return null;
  }

  const desenYeri = new Map();
  birlesik.sutunlar.forEach((k, i) => {
    for (const hata of sutunDesenHatalari(k.desen)) hatalar.push(`${yerler.sutunlar}: sutunlar[${i}]: ${hata}`);
    if (desenYeri.has(k.desen)) hatalar.push(`${yerler.sutunlar}: sutunlar[${i}]: desen sutunlar[${desenYeri.get(k.desen)}] ile aynı`);
    else desenYeri.set(k.desen, i);
  });
  const adYeri = new Map();
  birlesik.paketler.forEach((k, i) => {
    const anahtar = paketAdiKatla(k.ad);
    if (adYeri.has(anahtar)) hatalar.push(`${yerler.paketler}: paketler[${i}]: ad ${JSON.stringify(k.ad)} paketler[${adYeri.get(anahtar)}] ile aynı (\`_\` \`-\` sayılır)`);
    else adYeri.set(anahtar, i);
  });
  const konuYeri = new Map();
  birlesik.arama_ipuclari.forEach((k, i) => {
    if (konuYeri.has(k.konu)) hatalar.push(`${yerler.arama_ipuclari}: arama_ipuclari[${i}]: konu ${JSON.stringify(k.konu)} arama_ipuclari[${konuYeri.get(k.konu)}] ile aynı (konu tekil olmalı)`);
    else konuYeri.set(k.konu, i);
    if (k.ifade.trim().length < 2) hatalar.push(`${yerler.arama_ipuclari}: arama_ipuclari[${i}]: ifade kırpıldıktan sonra en az 2 karakter olmalı (mevzuat_ara ifade kuralı)`);
    if (k.tur !== undefined && k.tur.trim() === "") hatalar.push(`${yerler.arama_ipuclari}: arama_ipuclari[${i}]: tur boş olamaz (yazılmayacaksa alan hiç yazılmaz)`);
  });
  return hatalar.length > onceki ? null : birlesik;
}

/** `kurallar/kart/` → `{ sorular, bosluklar }`; dizin yoksa ya da şema hatası varsa null. İçerik denetimi kuralları da ister (`sozlukHatalari`). */
function kartSozluguOku(kok, goster, hatalar, { ajv, dalAdlari, tetikSemasi }) {
  const okunan = sozlukOku(kok, KART_DIZINI, KART_DOSYALARI, goster, hatalar);
  if (okunan === null) return null;
  const { birlesik, yerler } = okunan;
  const dogrula = kartSozluguDogrulayicisi(ajv);
  let satirlar;
  try {
    satirlar = dogrula(birlesik) ? [] : semaSatirlari(dogrula.errors, dalAdlari, tetikSemasi);
  } catch (hata) {
    satirlar = [`/bosluklar: ${dogrulamaCokmesi(hata)}`]; // özyinelemeli tek alan boşluk satırının tetiğidir
  }
  for (const satir of satirlar) hatalar.push(`${yerler[satir.startsWith("/bosluklar") ? "bosluklar" : "sorular"]}: şema: ${satir}`);
  return satirlar.length > 0 ? null : birlesik;
}

/** `kurallar/saklama/` → `{ kayitlar, kuralsiz }`; dizin yoksa ya da şema hatası varsa null. İçerik denetimi kuralları da ister (`saklamaHatalari`). */
function saklamaSozluguOku(kok, goster, hatalar, ajv) {
  const okunan = sozlukOku(kok, SAKLAMA_DIZINI, SAKLAMA_DOSYALARI, goster, hatalar);
  if (okunan === null) return null;
  const { birlesik, yerler } = okunan;
  const dogrula = saklamaDogrulayicisi(ajv);
  if (dogrula(birlesik)) return birlesik;
  for (const satir of semaSatirlari(dogrula.errors)) hatalar.push(`${yerler.kayitlar}: şema: ${satir}`);
  return null;
}

/**
 * Saklama sözlüğünün içerik hataları. Sözlük süre ve hüküm yazmaz, yalnız kurala bağlar; bu yüzden bağın iki ucu da burada denetlenir:
 * - kural vardır, taslak değildir ve kayıtta bir kez geçer; parametresi vardır, ay ya da yılla yazılmış sayılı bir süredir ve bir kez geçer; kaydın kimliği tekildir;
 * - parametrenin her dayanağı kuralın dayanaklarındandır: yanıt sürenin kaynağı olarak yalnız onları yazar;
 * - süresi metinde olan satır en az bir adres verir (açıklaması oraya gönderir); «katalogda süresi yok» diyen satırın kuralında süre parametresi yoktur;
 * - adda ve kapsamda rakam yoktur (süre ve kanun numarası oraya yazılmaz);
 * - kanun dışındaki bir düzenlemenin (yönetmelik, tebliğ…) numarası kuralın `yukumluluk` metninde geçer: ajan, kuralın anmadığı bir düzenlemeye gönderilmez.
 * @param {{ kayitlar: object[], kuralsiz: object[] }} sozluk
 * @param {object[]} kurallar  taslaklar dâhil
 * @returns {string[]} hata iletileri
 */
function saklamaHatalari({ kayitlar, kuralsiz }, kurallar) {
  const hatalar = [];
  const katalog = new Map(kurallar.map((k) => [k.kimlik, k]));
  const kayitYeri = new Map();
  const rakam = (yer, metin, nerede = "adda") => {
    const bulunan = metin.match(/\p{N}+/gu);
    if (bulunan !== null) hatalar.push(`${yer}: ${nerede} rakam olamaz (bulunan: ${bulunan.join(", ")}); süre kuraldan gelir, kanun numarası adrese yazılır`);
  };
  for (const [i, { kayit, ad, suresiz, kurallar: baglar }] of kayitlar.entries()) {
    const yer = `kayitlar[${i}] (${kayit})`;
    if (kayitYeri.has(kayit)) hatalar.push(`${yer}: kayit kayitlar[${kayitYeri.get(kayit)}] ile aynı (tekil olmalı)`);
    else kayitYeri.set(kayit, i);
    rakam(yer, ad);
    if (suresiz === "metinde" && baglar.every((b) => b.adresler.length === 0)) hatalar.push(`${yer}: suresiz: metinde iken en az bir adres yazılmalı (yanıtın açıklaması süre için adrese gönderir)`);
    const kimlikler = new Set();
    for (const { kimlik, parametreler, adresler, kapsam } of baglar) {
      if (kapsam !== undefined) rakam(`${yer}: ${kimlik}`, kapsam, "kapsamda");
      if (kimlikler.has(kimlik)) hatalar.push(`${yer}: ${kimlik} kayıtta yalnız bir kez geçebilir`);
      kimlikler.add(kimlik);
      const kural = katalog.get(kimlik);
      if (kural === undefined || kural.durum === "taslak") {
        hatalar.push(`${yer}: ${kimlik} ${kural === undefined ? "katalogda yok" : "taslak: yanıta giremez, taslaktan çıkana kadar sözlüğe bağlanamaz"}`);
        continue;
      }
      if (suresiz === "yok") {
        const sureli = kural.parametreler.filter((p) => SAKLAMA_BIRIMLERI.includes(p.birim)).map((p) => p.ad);
        if (sureli.length > 0) hatalar.push(`${yer}: suresiz: yok yazılamaz, ${kimlik} kuralının süre parametresi var: ${sureli.join(", ")} (bağlayın ya da suresiz: metinde yazın)`);
      }
      const kuralDayanaklari = new Set(kural.dayanaklar.map((d) => d.tr_uri));
      const adlar = new Set();
      for (const { ad: prmAdi, dayanaklar } of parametreler) {
        if (adlar.has(prmAdi)) hatalar.push(`${yer}: ${kimlik} parametresi ${prmAdi} yalnız bir kez geçebilir`);
        adlar.add(prmAdi);
        const prm = kural.parametreler.find((p) => p.ad === prmAdi);
        if (prm === undefined) hatalar.push(`${yer}: ${kimlik} kuralında ${prmAdi} parametresi yok`);
        else if (!SAKLAMA_BIRIMLERI.includes(prm.birim)) hatalar.push(`${yer}: ${kimlik} parametresi ${prmAdi} saklama süresi olamaz: birimi yil ya da ay olmalı (bulunan: ${prm.birim})`);
        else if (prm.birim === "gun") hatalar.push(`${yer}: ${kimlik} parametresi ${prmAdi} gün birimiyle bağlanamaz: günün ay ve yılla karşılaştırması belirsizdir, aynı kayıttaki başka bir süreyle çelişkisi görülmez`);
        else if (typeof prm.deger !== "number" || prm.deger <= 0) hatalar.push(`${yer}: ${kimlik} parametresi ${prmAdi} saklama süresi olamaz: değeri sıfırdan büyük bir sayı olmalı (bulunan: ${JSON.stringify(prm.deger)})`);
        for (const dayanak of dayanaklar) if (!kuralDayanaklari.has(dayanak)) hatalar.push(`${yer}: ${kimlik} parametresi ${prmAdi}: ${dayanak} kuralın dayanakları arasında yok`);
      }
      for (const adres of adresler) {
        const no = /^tr:\/\/(?!kanun\/)[^/]+\/([^/]+)/.exec(adres)?.[1];
        if (no !== undefined && !kural.yukumluluk.split(/[^\p{L}\p{N}-]+/u).includes(no)) hatalar.push(`${yer}: ${adres} düzenlemesinin numarası ${kimlik} kuralının yukumluluk metninde geçmiyor`);
      }
    }
  }
  for (const [i, { ad }] of kuralsiz.entries()) rakam(`kuralsiz[${i}]`, ad);
  return hatalar;
}

// --- dosya keşfi ------------------------------------------------------------------------------------------------

/**
 * `kurallarDizini` altındaki girdileri İZİN LİSTESİYLE toplar (sözlük dizinleri ayrıca `sozlukOku`da denetlenir). Yollar `kurallar/`a göre, "/" ayraçlıdır, yola göre sıralıdır.
 * Kabul: bağlantı olmayan dizinler (içine inilir), kökteki `README.md`, küçük harfli `*.yaml` (kural) ve küçük harfli `*.inceleme.md` (not).
 * Yanlış yazılmış kural uzantısı (`/\.ya?ml$/i` ama tam `.yaml` değil) `uzantiHatali` işaretiyle yamller'e girer. Başka her girdi `tanimsizlar`a düşer:
 * sembolik bağlantılar (Windows junction'ı ve kırık bağlantılar dâhil; izlenmez), soket/aygıt, .yaml.txt, .bak, ~, .json, uzantısız dosyalar.
 */
function dosyalariTopla(kurallarDizini) {
  const yamller = [];
  const incelemeler = [];
  const tanimsizlar = [];
  const gez = (dizin, goreli) => {
    for (const girdi of readdirSync(dizin, { withFileTypes: true })) {
      const yeniGoreli = [...goreli, girdi.name];
      const ad = yeniGoreli.join("/");
      const yol = join(dizin, girdi.name);
      if (girdi.isSymbolicLink()) tanimsizlar.push(ad); // dizin/dosya bağlantısı: izlenmez, sessizce atlanmaz
      else if (girdi.isDirectory()) {
        if (goreli.length === 0 && SOZLUK_DIZINLERI.includes(girdi.name)) continue;
        gez(yol, yeniGoreli);
      } else if (!girdi.isFile()) tanimsizlar.push(ad);
      else if (ad === "README.md") continue;
      else if (girdi.name.endsWith(INCELEME_SONEKI)) incelemeler.push({ yol, goreli: ad });
      else if (girdi.name.endsWith(".yaml")) yamller.push({ yol, goreli: ad });
      else if (/\.ya?ml$/i.test(girdi.name)) yamller.push({ yol, goreli: ad, uzantiHatali: true });
      else tanimsizlar.push(ad);
    }
  };
  gez(kurallarDizini, []);
  const sirali = (liste) => liste.sort((x, y) => karsilastir(x.goreli ?? x, y.goreli ?? y));
  return { yamller: sirali(yamller), incelemeler: sirali(incelemeler), tanimsizlar: sirali(tanimsizlar) };
}

// --- anlamsal denetimler ----------------------------------------------------------------------------------------

/** `YYYY-AA-GG` gerçek bir takvim günü mü? (Şema deseni 2026-02-30'u geçirir.) */
function gercekTakvimGunu(metin) {
  const e = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(metin);
  if (e === null) return false;
  const y = Number(e[1]);
  const m = Number(e[2]);
  const d = Number(e[3]);
  if (m < 1 || m > 12 || d < 1) return false;
  const artik = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= (m === 2 ? (artik ? 29 : 28) : m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31);
}

/** Bugünün İstanbul (UTC+3, yıl boyu sabit) takvim günü, YYYY-AA-GG. "Gelecek tarih" denetimi bununla yapılır. */
const bugunIstanbul = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

/** Değerin kanonik JSON'unun (`sirala`, boşluksuz, UTF-8) sha256'sı, onaltılık. */
const kanonikSha256 = (deger) => createHash("sha256").update(JSON.stringify(sirala(deger))).digest("hex");

/**
 * Kural-ozeti: durum, kart ve doğrulama alanları dışındaki içeriğin parmak izi (dosya başındaki açıklamaya bak).
 * Kural şemaya uygun olmalıdır (`dayanaklar` dizi).
 */
function kuralOzeti(kural) {
  const { durum: _durum, kart: _kart, ...gerisi } = kural;
  const dogrulamasiz = ({ metin_sha256: _s, dogrulama_tarihi: _t, dogrulama_kaynagi: _k, ...dayanak }) => dayanak;
  const govde = {
    ...gerisi,
    dayanaklar: kural.dayanaklar.map(dogrulamasiz),
    // istisnaların dayanakları da aynı: yeniden doğrulama (parmak izi/tarih/kaynak) özeti, yani verilmiş incelemeyi, bozmaz
    ...(kural.istisnalar === undefined ? {} : { istisnalar: kural.istisnalar.map((i) => ({ ...i, dayanak: dogrulamasiz(i.dayanak) })) }),
  };
  return kanonikSha256(govde);
}

/** Kart-ozeti: kartın ve kuralın birlikte parmak izi (dosya başındaki açıklamaya bak). Kural kart taşımalıdır. */
const kartOzeti = (kural) => kanonikSha256({ kart: kural.kart, kural_ozeti: kuralOzeti(kural) });

const OZET_ACIKLAMASI =
  "Kural-ozeti = sha256 (onaltılık) of JSON.stringify(sirala(k)); k = kural, ama üst düzey 'durum' ve 'kart' ile her dayanaktaki (istisnalar[].dayanak dâhil) 'metin_sha256', 'dogrulama_tarihi', 'dogrulama_kaynagi' çıkarılmış; " +
  "sirala = nesne anahtarlarını özyinelemeli sıralar, dizi sırası kalır; JSON boşluksuz. Hesaplamak için: node scripts/kurallar.mjs --ozet <kural.yaml>";
const KART_OZETI_ACIKLAMASI =
  "Kart-ozeti = sha256 (onaltılık) of JSON.stringify(sirala({ kart, kural_ozeti })); kart = kuralın kart alanı, kural_ozeti = kuralın bugünkü Kural-ozeti'si. Hesaplamak için: node scripts/kurallar.mjs --kart-ozet <kural.yaml>";

/**
 * İnceleme notunda olamaz: herhangi bir yerde HTML yorumu, satır başında etiket. İkisi de notu ekranda derleyicinin okuduğundan farklı gösterebilir. Satır ortasındaki `<…>` serbesttir:
 * notlar `<kimlik>` gibi yer tutucuları satır içi kodda taşır.
 */
const NOTTA_HTML = /<!--|^ {0,3}<[\p{L}/!?]/u;
/** Karar maddesi: «- Karar (bu bölüm): onay. …». Vurgu işaretleri atılmış satırda aranır; değer ilk noktaya kadardır. */
const KARAR_MADDESI = /^\s*(?:(?:[-+]|\d{1,9}[.)])\s+)?karar\s*(?:\([^)]*\)\s*)?:([^.]*)/i;
const notSatirlari = (metin) => metin.split(/\r\n?|\n/);

/**
 * Notun satırları, çitli kod blokları boşaltılmış olarak (satır numaraları kaymaz). Girintili çit bir liste maddesinin içinde olabilir; o zaman blok, kapanış çiti gelmeden de, çitinden az
 * girintili ilk satırda maddeyle birlikte biter. Bu, listeyi ayrıştırmadan bilinemez: `belirsiz` böyle bir satırın numarasıdır (yoksa 0) ve sonrası okunmaz.
 */
function kodDisi(satirlar) {
  const kalan = [];
  let cit = null; // açık bloğun çiti
  for (const [i, satir] of satirlar.entries()) {
    const girinti = satir.replace("\t", "    ").search(/[^ ]/); // boş satırda -1
    const [, isaret = "", artik = ""] = /^ {0,3}(`{3,}|~{3,})(.*)$/s.exec(satir) ?? [];
    if (cit !== null) {
      if (girinti !== -1 && girinti < cit.girinti) return { kalan, belirsiz: i + 1 };
      if (isaret.startsWith(cit.isaret) && /^[ \t]*$/.test(artik)) cit = null;
      kalan.push("");
    } else if (isaret !== "" && !(isaret.startsWith("`") && artik.includes("`"))) {
      cit = { isaret, girinti }; // satır başındaki «```x```» buraya gelmez: çit değil satır içi koddur
      kalan.push("");
    } else kalan.push(satir);
  }
  return { kalan, belirsiz: 0 };
}

/**
 * Notu, onay satırları doğru olsa da reddettiren iki biçim: HTML ve nerede bittiği belli olmayan kod bloğu. Bilinen sınır: `###` ile, alıntıda (`>`) ya da liste maddesinde başlık olarak
 * (`- ## Karar: duzelt`) yazılan ret ekranda görünür ama okunmaz.
 */
function notBicimHatalari(not, metin) {
  const satirlar = notSatirlari(metin);
  const html = satirlar.flatMap((s, i) => (NOTTA_HTML.test(s) ? [i + 1] : []));
  const { belirsiz } = kodDisi(satirlar);
  const hatalar = [];
  if (html.length > 0) hatalar.push(`${not} satır ${html.join(", ")}: HTML yorumu ve etiketi olamaz; yorumu ya da yer tutucuyu silin, içerik taşıyan satırı \`<\` ile başlatmayın`);
  if (belirsiz > 0) hatalar.push(`${not} satır ${belirsiz}: kod bloğunun nerede bittiği belli değil; bloğu kapatın ve bütün satırlarını çiti kadar girintileyin, çiti madde imiyle aynı satırda açmayın`);
  return hatalar;
}

/**
 * Notun iki okuması; onay ikisinde de geçerli olmalıdır. Ret gevşek, onay sıkı okunur:
 *   (1) ham: bütün satırlar. `##` üç boşluğa kadar girintili olabilir, ardındaki boşluk birden çok olabilir; kod bloğundaki karar satırı da görülür.
 *   (2) kod bloklarının dışındaki satırlar, yazıldığı gibi. Girintili onay liste maddesindeki kodun parçası olabilir; sayılmaz.
 */
function notOkumalari(metin) {
  const satirlar = notSatirlari(metin);
  const ham = satirlar.map((s) => s.replace(/^ {0,3}##[ \t]+/, "## "));
  return [ham, kodDisi(satirlar).kalan].map((okuma) => okuma.map((s) => s.trimEnd()));
}

/**
 * Yeniden inceleme bölümlerine madde olarak yazılan karar. Yalnız reddeder: notun SON karar maddesi `onay` değilse hatadır, `onay` ise hiçbir şeyi onaylamaz. Öncekilere bakılmaz: kapanmış
 * bir ret, altındaki yeni bölümün onayıyla geçmişte kalır. Kod bloğundaki madde sayılmaz.
 */
function kararMaddesiHatalari(not, metin) {
  const degerler = kodDisi(notSatirlari(metin)).kalan.map((s) => KARAR_MADDESI.exec(s.replace(/[*_`]/g, ""))?.[1].trim());
  const son = degerler.findLastIndex((deger) => deger !== undefined);
  if (son === -1 || degerler[son].toLowerCase() === "onay") return [];
  return [`${not} satır ${son + 1}: son karar maddesi 'onay' değil (bulunan: ${JSON.stringify(degerler[son])}); kararı '## Karar:' satırında verin, kapanmış ret maddesini silin`];
}

/** Nottaki bir onayın hataları; onay notun bütün okumalarında (`notOkumalari`) geçerli olmalıdır. */
const onayHatalari = (not, okumalar, sartlar) => [...new Set(okumalar.flatMap((satirlar) => okumaHatalari(not, satirlar, sartlar)))];

/**
 * Notun bir okumasındaki onayı denetler: `baslik` (`## Karar:`) ile başlayan tam bir satır ve değeri `onay`; `ozetAdi` (`Kural-ozeti`) taşıyan tam bir satır ve değeri `guncel`.
 * Kuralın hukuki onayı ile kart onayı aynı denetimden geçer. `sart`: onayın neden arandığı; `degisen`: özeti eskiten değişikliğin öznesi.
 * @returns {string[]} hata iletileri
 */
function okumaHatalari(not, satirlar, { baslik, sart, ozetAdi, guncel, degisen, aciklama }) {
  const hatalar = [];
  const kararlar = satirlar.filter((s) => s.startsWith(baslik));
  if (kararlar.length === 0) hatalar.push(`${not} içinde '${baslik} onay' satırı yok (satır başında, kod bloğunun dışında olmalı): ${sart}`);
  else if (kararlar.length > 1) hatalar.push(`${not} içinde ${kararlar.length} '${baslik}' satırı var; tam olarak bir tane olmalı (${kararlar.map((k) => JSON.stringify(k)).join(", ")})`);
  else if (kararlar[0] !== `${baslik} onay`) hatalar.push(`${not} içinde '${baslik} onay' satırı yok (bulunan: ${JSON.stringify(kararlar[0])}): ${sart}`);

  const ozetler = satirlar.filter((s) => s.startsWith(`${ozetAdi}:`));
  if (ozetler.length === 0) hatalar.push(`${not} içinde '${ozetAdi}: <sha256>' satırı yok (satır başında, kod bloğunun dışında olmalı). ${aciklama}`);
  else if (ozetler.length > 1) hatalar.push(`${not} içinde ${ozetler.length} '${ozetAdi}:' satırı var; tam olarak bir tane olmalı. ${aciklama}`);
  else {
    const yazilan = ozetler[0].slice(`${ozetAdi}:`.length).trim();
    if (!/^[0-9a-f]{64}$/.test(yazilan)) hatalar.push(`${not}: ${ozetAdi} 64 haneli küçük harfli onaltılık olmalı (bulunan: ${JSON.stringify(yazilan)}). Bu kuralın bugünkü özeti: ${guncel}. ${aciklama}`);
    else if (yazilan !== guncel) hatalar.push(`${not}: ${ozetAdi} kuralla uyuşmuyor (notta ${yazilan}, kuralın bugünkü özeti ${guncel}): ${degisen} onaydan sonra değişti, eski onay geçersiz; bağımsız inceleme yenilenmeli ve nottaki özet güncellenmeli. ${aciklama}`);
  }
  return hatalar;
}

/** Kuralın hukuki onayı: `.inceleme.md` notunda `## Karar: onay` ve güncel `Kural-ozeti`; son karar maddesi de ret olamaz. */
const incelemeHatalari = (kural, dosyaAdi, metin) => [
  ...onayHatalari(`${dosyaAdi}.inceleme.md`, notOkumalari(metin), {
    baslik: "## Karar:",
    sart: `durumu '${kural.durum}' olan kural incelemede onay almış olmalı`,
    ozetAdi: "Kural-ozeti",
    guncel: kuralOzeti(kural),
    degisen: "kural",
    aciklama: OZET_ACIKLAMASI,
  }),
  ...kararMaddesiHatalari(`${dosyaAdi}.inceleme.md`, metin),
];

/**
 * Kart onayı (kit spec §6.4), taslak olmayan kuralda. Kart varsa notta `## Kart: onay` ve güncel `Kart-ozeti` aranır (not hiç yoksa ikisi de eksiktir); kart yoksa notta kart onayı kalamaz.
 * `zorunlu` (`--kart-zorunlu`): kartın kendisi de şarttır.
 */
function kartOnayiHatalari(kural, dosyaAdi, inceleme, zorunlu) {
  const not = `${dosyaAdi}.inceleme.md`;
  const okumalar = notOkumalari(inceleme ?? "");
  if (kural.kart === undefined) {
    const hatalar = [];
    if (zorunlu) hatalar.push(`kart alanı zorunlu (--kart-zorunlu): durumu '${kural.durum}' olan kural iş kartındaki karşılığını taşımalı`);
    if (okumalar[0].some((s) => s.startsWith("## Kart:") || s.startsWith("Kart-ozeti:"))) {
      hatalar.push(`öksüz kart onayı: ${not} '## Kart:' ya da 'Kart-ozeti:' satırı taşıyor ama kuralda kart alanı yok (kart silindiyse satırlar da silinmeli)`);
    }
    return hatalar;
  }
  return onayHatalari(not, okumalar, {
    baslik: "## Kart:",
    sart: "kart, kuralın kendi onayından ayrı bir inceleme onayı almış olmalı",
    ozetAdi: "Kart-ozeti",
    guncel: kartOzeti(kural),
    degisen: "kart ya da kural",
    aciklama: KART_OZETI_ACIKLAMASI,
  }).map((hata) => `Kart-ozeti onayı güncel değil: ${hata}`);
}

/** İnceleme notunu okur: yalnız düz dosya (bağlantı değil) okunur; yoksa ya da düz dosya değilse null (bağlantı/dizin dosya keşfinde ayrıca bildirilir). */
function notOku(yol) {
  let durum;
  try {
    durum = lstatSync(yol);
  } catch {
    return null;
  }
  return durum.isFile() ? metinOku(yol) : null;
}

/**
 * Kuralın `uyum_kontrol` yanıtında ajana aynen giden serbest metinleri: [yer, metin]. `alinti` yoktur: resmî metnin birebir alıntısıdır, onu `kural-dogrula` sınar.
 * Parametrenin `ad`ı da yoktur: şema yalnız küçük harfli kimlik kabul eder. Kartın metinlerini `kartHatalari` denetler.
 */
const serbestMetinler = (kural) =>
  [
    ["baslik", kural.baslik],
    ["yukumluluk", kural.yukumluluk],
    ...kural.parametreler.flatMap((p, i) => ["deger", "birim", "olcum_baslangici"].map((alan) => [`parametreler[${i}].${alan}`, p[alan]])),
    ...(kural.istisnalar ?? []).map((x, i) => [`istisnalar[${i}].ozet`, x.ozet]),
    ["celiski_notu.not", kural.celiski_notu?.not],
  ].filter(([, metin]) => typeof metin === "string"); // parametre değeri sayı/mantıksal, birim ve çelişki notu null olabilir

/** Bir kuralın şema dışı (anlamsal) hatalarını döndürür. `goreli`: `kurallar/`a göre yol (örn. "kvkk/x.yaml"). */
function kuralHatalari(kural, dosyaAdi, goreli, inceleme, bugun, kartZorunlu) {
  const hatalar = [];
  if (kural.kimlik !== dosyaAdi) hatalar.push(`kimlik (${JSON.stringify(kural.kimlik)}) dosya adıyla (${JSON.stringify(dosyaAdi)}) aynı olmalı`);

  // yerleşim: kurallar/<alan>/<kimlik>.yaml ve kimlik <alan>. ile başlar
  const parcalar = goreli.split("/");
  if (parcalar.length !== 2) hatalar.push(`yerleşim kurallar/<alan>/<kimlik>.yaml olmalı (bulunan: kurallar/${goreli})`);
  else if (parcalar[0] !== kural.alan) hatalar.push(`dizin '${parcalar[0]}' kuralın alanıyla ('${kural.alan}') aynı olmalı (kurallar/<alan>/<kimlik>.yaml)`);
  if (kural.kimlik.split(".")[0] !== kural.alan) hatalar.push(`kimlik (${JSON.stringify(kural.kimlik)}) alanıyla ('${kural.alan}') başlamalı ('${kural.alan}.…')`);

  // durum kapıları (son inceleme R2 I-4, I-5): `hukukcu_onayli` bu depoda HİÇBİR kural için kabul edilmez (kullanıcı kararı 2026-12-21: gerçek hukukçu yok; bu durum yalnız bir hukukçu
  // incelemesi gerçekten yapılıp karar verilince, bu satır bilinçli olarak değiştirilerek açılır); `terfi_kilidi` taşıyan kural taslaktan yukarı çıkamaz (kilit insan kararıyla kaldırılır).
  if (kural.durum === "hukukcu_onayli") {
    hatalar.push("durum 'hukukcu_onayli' kabul edilmez: bu katalogda gerçek hukukçu onayı yoktur (en çok 'ajan_incelemeli', yanıtta 'hukukçu onaylı değil' diye açıkça söylenir)");
  }
  if (kural.terfi_kilidi === true && kural.durum !== "taslak") {
    hatalar.push(`terfi_kilidi: true olan kural 'taslak' kalmalı (durum '${kural.durum}'); kilit yalnız bir insan kararıyla (alanı silerek, kaynak karşılaştırması ve inceleme sonrası) kaldırılır`);
  }

  const parametreYeri = new Map();
  kural.parametreler.forEach((p, i) => {
    if (parametreYeri.has(p.ad)) hatalar.push(`parametreler[${i}].ad ${JSON.stringify(p.ad)} parametreler[${parametreYeri.get(p.ad)}] ile aynı (parametre adları tekil olmalı)`);
    else parametreYeri.set(p.ad, i);
  });

  hatalar.push(...calismaNotuHatalari(serbestMetinler(kural)), ...kartHatalari(kural));

  // kuralın dayanakları ve istisnalarının dayanakları AYNI denetimden geçer (istisna dayanağı da kaynak doğrulaması ister)
  const dayanakYerleri = [
    ...kural.dayanaklar.map((d, i) => ({ d, yer: `dayanaklar[${i}]` })),
    ...(kural.istisnalar ?? []).map((x, i) => ({ d: x.dayanak, yer: `istisnalar[${i}].dayanak` })),
  ];
  for (const { d, yer } of dayanakYerleri) {
    if (d.dogrulama_tarihi !== null) {
      if (!gercekTakvimGunu(d.dogrulama_tarihi)) hatalar.push(`${yer}.dogrulama_tarihi: ${d.dogrulama_tarihi} gerçek bir takvim günü değil`);
      else if (d.dogrulama_tarihi > bugun) hatalar.push(`${yer}.dogrulama_tarihi: ${d.dogrulama_tarihi} gelecekte (bugün ${bugun}, İstanbul); doğrulama geleceğe tarihlenemez`);
      else if (d.dogrulama_kaynagi === "arsiv_tohum" && d.dogrulama_tarihi > TOHUM.goruntuTarihi) {
        hatalar.push(`${yer}.dogrulama_tarihi: ${d.dogrulama_tarihi} tohum görüntüsünden (${TOHUM.goruntuTarihi}) sonra; tohumdan doğrulanan kayıt en çok görüntü gününü taşır (güncel kaynak: kural-dogrula --kapi <url> --taze)`);
      }
    }
    if (kural.durum !== "taslak") {
      const eksik = [];
      if (d.metin_sha256 === null) eksik.push("metin_sha256");
      if (d.dogrulama_tarihi === null) eksik.push("dogrulama_tarihi");
      if (d.dogrulama_kaynagi === null) eksik.push("dogrulama_kaynagi");
      for (const alan of eksik) hatalar.push(`${yer}.${alan} boş: durumu '${kural.durum}' olan kuralda dolu olmalı (taslak olmayan kural kaynak doğrulaması ister)`);
    }
    hatalar.push(...baglantiHatalari(d, yer));
  }

  if (inceleme !== null) hatalar.push(...notBicimHatalari(`${dosyaAdi}${INCELEME_SONEKI}`, inceleme));
  if (kural.durum === "ajan_incelemeli" || kural.durum === "hukukcu_onayli") {
    if (inceleme === null) hatalar.push(`durumu '${kural.durum}' olan kuralın yanında ${dosyaAdi}.inceleme.md olmalı (bağımsız hukuki inceleme notu)`);
    else hatalar.push(...incelemeHatalari(kural, dosyaAdi, inceleme));
    if (kural.celiski_taramasi !== "yapildi" && kural.celiski_taramasi !== "kismi") hatalar.push(`durumu '${kural.durum}' olan kuralda celiski_taramasi 'yapildi' ya da 'kismi' olmalı (şu an '${kural.celiski_taramasi}')`);
  }
  if (kural.durum !== "taslak") hatalar.push(...kartOnayiHatalari(kural, dosyaAdi, inceleme, kartZorunlu));
  return hatalar;
}

// --- üretim -----------------------------------------------------------------------------------------------------

/** `kok` altındaki kurallardan çıktı metnini üretir. Hata varsa hepsini içeren bir UretimHatasi fırlatır. `kartZorunlu`: taslak olmayan her kural `kart` taşımalıdır. */
function uret(kok, kartZorunlu) {
  const kurallarDizini = join(kok, KURALLAR_DIZINI);
  if (!existsSync(kurallarDizini)) throw new UretimHatasi(`${kurallarDizini}: kurallar dizini yok`);

  const { ajv, kural: dogrula, dalAdlari, tetikSemasi } = kuralDogrulayicilari();
  const goster = (yol) => relative(kok, yol).split(sep).join("/");
  const bugun = bugunIstanbul();
  const hatalar = [];
  const hataliDosyalar = new Set();
  const hataEkle = (ad, ileti) => {
    hataliDosyalar.add(ad);
    hatalar.push(`${ad}: ${ileti}`);
  };
  const kurallar = [];
  const kimlikYeri = new Map();

  const { yamller, incelemeler, tanimsizlar } = dosyalariTopla(kurallarDizini);
  for (const yol of tanimsizlar) hatalar.push(`tanınmayan dosya/bağlantı: ${yol}`);
  for (const { yol, goreli, uzantiHatali } of yamller) {
    const ad = goster(yol);
    if (uzantiHatali) {
      hataEkle(ad, "uzantı '.yaml' (küçük harf) olmalı");
      continue;
    }
    const { deger: kural, hatalar: yamlHatalari } = yamlOku(yol);
    if (yamlHatalari.length > 0) {
      for (const h of yamlHatalari) hataEkle(ad, h);
      continue;
    }
    let gecerli;
    try {
      gecerli = dogrula(kural);
    } catch (hata) {
      hataEkle(ad, `şema: ${dogrulamaCokmesi(hata)}`);
      continue;
    }
    if (!gecerli) {
      for (const satir of semaSatirlari(dogrula.errors, dalAdlari, tetikSemasi)) hataEkle(ad, `şema: ${satir}`);
      continue;
    }

    const dosyaAdi = goreli.slice(goreli.lastIndexOf("/") + 1, -".yaml".length);
    const incelemeYolu = join(dirname(yol), `${dosyaAdi}${INCELEME_SONEKI}`);
    const inceleme = notOku(incelemeYolu);
    for (const hata of kuralHatalari(kural, dosyaAdi, goreli, inceleme, bugun, kartZorunlu)) hataEkle(ad, hata);

    if (kimlikYeri.has(kural.kimlik)) hataEkle(ad, `kimlik ${JSON.stringify(kural.kimlik)} ${kimlikYeri.get(kural.kimlik)} dosyasında da var (kimlikler tekil olmalı)`);
    else kimlikYeri.set(kural.kimlik, ad);
    kurallar.push({ kural, ad });
  }

  for (const { kural, ad } of kurallar) {
    for (const ilgili of kural.ilgili) {
      if (!kimlikYeri.has(ilgili)) hataEkle(ad, `ilgili kimlik ${JSON.stringify(ilgili)} katalogda yok`);
    }
  }

  // Öksüz inceleme notu: yanında kural dosyası olmayan .inceleme.md
  for (const { yol } of incelemeler) {
    const kuralYolu = join(dirname(yol), `${basename(yol).slice(0, -INCELEME_SONEKI.length)}.yaml`);
    if (!existsSync(kuralYolu)) hataEkle(goster(yol), `öksüz inceleme notu: yanında ${goster(kuralYolu)} yok (kural silindi ya da yeniden adlandırıldıysa not da silinmeli ya da taşınmalı)`);
  }

  const siniflandirma = siniflandirmaOku(kok, goster, hatalar);
  const kartSozlugu = kartSozluguOku(kok, goster, hatalar, { ajv, dalAdlari, tetikSemasi });
  if (kartSozlugu !== null) {
    for (const hata of sozlukHatalari(kartSozlugu, kurallar.map((k) => k.kural), { zorunlu: kartZorunlu })) hatalar.push(`${KURALLAR_DIZINI}/${KART_DIZINI}: ${hata}`);
  }
  const saklamaSozlugu = saklamaSozluguOku(kok, goster, hatalar, ajv);
  if (saklamaSozlugu !== null) {
    for (const hata of saklamaHatalari(saklamaSozlugu, kurallar.map((k) => k.kural))) hatalar.push(`${KURALLAR_DIZINI}/${SAKLAMA_DIZINI}/kayitlar.yaml: ${hata}`);
  }

  // Kapanış güvencesi: her kural dosyası ya kurala dönüştü ya da hata verdi; sessizce düşen dosya olamaz.
  const kurallarArasinda = new Set(kurallar.map((k) => k.ad));
  for (const { yol } of yamller) {
    const ad = goster(yol);
    if (!kurallarArasinda.has(ad) && !hataliDosyalar.has(ad)) hataEkle(ad, "işlenemedi ve kataloğa girmedi (derleyici hatası; dosya sessizce atlanamaz)");
  }

  if (hatalar.length > 0) {
    throw new UretimHatasi([`kurallar derlenemedi (${hatalar.length} hata):`, ...hatalar.map((h) => `  ${h}`)].join("\n"));
  }

  const sirali = kurallar.map((k) => k.kural).sort((a, b) => karsilastir(a.kimlik, b.kimlik));
  const icerik = sirala({
    kurallar: sirali,
    ...(siniflandirma === null ? {} : { siniflandirma }),
    ...(kartSozlugu === null ? {} : { kart_sozlugu: kartSozlugu }),
    ...(saklamaSozlugu === null ? {} : { saklama_sozlugu: saklamaSozlugu }),
  });
  const surum = createHash("sha256").update(JSON.stringify(icerik)).digest("hex").slice(0, KATALOG_SURUMU_HANE);
  return JSON.stringify(sirala({ katalog_surumu: surum, ...icerik }), null, 2) + "\n";
}

/** `--ozet <dosya>` ve (`kartin`) `--kart-ozet <dosya>`: tek bir kural dosyasının Kural-ozeti'ni ya da Kart-ozeti'ni döndürür (dosya şemaya uymalıdır). */
function ozetHesapla(yol, kartin) {
  if (!existsSync(yol)) throw new UretimHatasi(`${yol}: dosya yok`);
  const { deger: kural, hatalar } = yamlOku(yol);
  if (hatalar.length > 0) throw new UretimHatasi(hatalar.map((h) => `${yol}: ${h}`).join("\n"));
  const { kural: dogrula, dalAdlari, tetikSemasi } = kuralDogrulayicilari();
  let gecerli;
  try {
    gecerli = dogrula(kural);
  } catch (hata) {
    throw new UretimHatasi(`${yol}: şema: ${dogrulamaCokmesi(hata)}`);
  }
  if (!gecerli) throw new UretimHatasi(semaSatirlari(dogrula.errors, dalAdlari, tetikSemasi).map((s) => `${yol}: şema: ${s}`).join("\n"));
  if (!kartin) return kuralOzeti(kural);
  if (kural.kart === undefined) throw new UretimHatasi(`${yol}: kart alanı yok (Kart-ozeti yalnız kart taşıyan kural için hesaplanır)`);
  return kartOzeti(kural);
}

// --- komut satırı -----------------------------------------------------------------------------------------------

function ilkFark(a, b) {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return i + 1;
  return 0;
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, "kart-zorunlu": false, kok: DEPO_KOKU, cikti: null, ozet: null, "kart-ozet": null };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol" || a === "--kart-zorunlu") sonuc[a.slice(2)] = true;
    else if (a === "--kok" || a === "--cikti" || a === "--ozet" || a === "--kart-ozet") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi(`${a} için değer gerekli`);
      sonuc[a.slice(2)] = resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --kart-zorunlu, --kok <dizin>, --cikti <dosya>, --ozet <kural.yaml>, --kart-ozet <kural.yaml>)`);
  }
  if (sonuc.ozet !== null && sonuc["kart-ozet"] !== null) throw new UretimHatasi("--ozet ile --kart-ozet birlikte verilemez (yazdırılan özetin hangisi olduğu belli olmazdı)");
  sonuc.cikti ??= join(sonuc.kok, ...CIKTI_YOLU);
  return sonuc;
}

function main(argumanlar) {
  const { kontrol, kok, cikti, ozet, "kart-ozet": kartOzet, "kart-zorunlu": kartZorunlu } = secenekler(argumanlar);
  if (ozet !== null || kartOzet !== null) {
    console.log(ozetHesapla(ozet ?? kartOzet, kartOzet !== null));
    return 0;
  }
  const yeni = uret(kok, kartZorunlu);
  if (kontrol) {
    const eski = existsSync(cikti) ? lf(metinOku(cikti)) : null;
    if (eski === yeni) {
      console.log(`${cikti}: güncel`);
      return 0;
    }
    const ayrinti = eski === null ? "dosya yok" : `ilk fark ${ilkFark(eski, yeni)}. satırda`;
    console.error(`${cikti}: güncel değil (${ayrinti}). \`npm run kurallar\` çalıştırıp sonucu commit edin.`);
    return 1;
  }
  mkdirSync(dirname(cikti), { recursive: true });
  writeFileSync(cikti, yeni, "utf-8");
  console.log(`${cikti}: yazıldı`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (hata) {
  if (!(hata instanceof UretimHatasi)) throw hata;
  console.error(hata.message);
  process.exitCode = 1;
}
