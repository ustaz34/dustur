// Dayanağın `tertip` ve `resmi_link` alanlarının şemanın ifade edemediği denetimleri (kural derleyicisi `kurallar.mjs`; bağlantı yanıtta bu alanlardan kurulur,
// bkz. src/uyum/resmi-link.ts). Ayrı modüldür ki testler bağlantı biçimlerini derleme çalıştırmadan sınayabilsin.
//
// Kurallar:
//   - `tertip` yalnız `tr://kanun/<no>` adresinde anlamlıdır (kanun dışı türlerin bağlantısı tertipten kurulmaz; onlar için açık `resmi_link` yazılır).
//   - `resmi_link` mevzuat.gov.tr'nin bildiği iki yolla mevzuat NUMARASI taşıyabilir; ikisi de denetlenir:
//       · sorgu parametreleri, büyük/küçük harfe DUYARSIZ: `MevzuatNo`, `mevzuatNo`, `MEVZUATNO` ... (`/mevzuat?MevzuatNo=…`, `/File/GeneratePdf?mevzuatNo=…`),
//       · yol biçimi: `/MevzuatMetin/<tür>.<tertip>.<no>.<uzantı>` (örn. `/MevzuatMetin/1.5.6698.pdf`; ham `URL.searchParams` bunu görmez).
//     Yol ÖNCE normalleştirilir (yüzde kodlaması çözülür, en çok 3 kez; çözülemeyen ya da hâlâ kodlu kalan bağlantı hatadır), `;` ile başlayan yol parametreleri atılır, `\\` ve
//     art arda `/` sadeleşir, sondaki `/` önemsizdir; ardından BÜTÜN yol parçaları (alt klasör, önek, `%4D`/`%2E`/`%2F` kodlu yazımlar dâhil) `<tür>.<tertip>.<no>[.uzantı]` kalıbı için
//     taranır ve bulunan numara tür ve tertiple birlikte denetlenir. `MevzuatMetin` klasöründen sonra rakam taşıyan ama bu kalıba (tek parça) uymayan her yazım TANINMAYAN yoldur:
//     numarasının hangi mevzuata ait olduğu söylenemeyeceğinden hata verir (varsayılan ret; numarasız yollar serbesttir). ASCII OLMAYAN her rakam (tam genişlikli, Arap-Hint,
//     Devanagari… `\p{Nd}`; yüzde kodlu ya da ham, yolun ya da parçanın HERHANGİ bir yerinde) da tanınmayan yoldur: `[0-9]` ve `UCLU_PARCA` yalnız ASCII okur, Unicode rakam sessizce geçmesin.
//     Alt klasörlü yol (`/MevzuatMetin/yonetmelik/7.5.<no>.pdf`) numarası DOĞRU olsa da bilinçli olarak reddedilir (R4-M1): sitenin kanun dışı PDF yolunun biçimi bu ortamda doğrulanamadı
//     (ağ yok) ve doğrulanmamış bir yol biçimini kabul etmek denetimi gevşetirdi; sorgu biçimi (`/mevzuat?MevzuatNo=<no>&MevzuatTur=<tür>&MevzuatTertip=<tertip>`) her mevzuat türünde
//     açıktır ve hata iletisi onu söyler. Bugün kataloğun hiçbir dayanağı açık `resmi_link` taşımıyor (hepsi `tr://kanun` + `tertip`); bu karar yalnız yeni kanun dışı bağlantıları etkiler.
//     Bulunan her numara dayanağın `tr://` adresindeki numarayla AYNI olmalıdır (başka mevzuata bağlantı verilemez; baştaki sıfırlar önemsizdir).
//   - Kanun dayanağında bağlantı `MevzuatTur` taşıyorsa 1 (ya da `Kanun`), `MevzuatTertip` taşıyorsa dayanağın `tertip`i ile (varsa) aynı olmalıdır.
//   - Kanun DIŞI dayanakta (yönetmelik, tebliğ, CBK, KHK) olağan numaralı bağlantı (`…/mevzuat?MevzuatNo=<no>&MevzuatTur=<tür>&MevzuatTertip=<tertip>`) serbesttir,
//     ama numara taşıyorsa `MevzuatTur` (adresin türüyle uyuşan sayısal kod) ve `MevzuatTertip` (1–99) da bulunmalıdır; uyuşmayan tür hatadır.
//     (Kanun dışı türlerin tertibi `tr://` adresinden çıkmadığından değeri doğrulanmaz; yalnız biçimi ve varlığı denetlenir.)
//   - Numara taşımayan bağlantılar (örn. numarasız PDF yolu) bu denetimlere takılmaz.

const KANUN_ADRESI = /^tr:\/\/kanun\/([0-9]+)(?:\/|$)/;
const DIGER_ADRES = /^tr:\/\/(yonetmelik|teblig|cbk|khk)\/([0-9]+)(?:\/|$)/;
const TERTIP_DESENI = /^[1-9][0-9]?$/;
const SAYI_DESENI = /^[0-9]+$/;
/** Bir yol parçası `<tür>.<tertip>.<no>[.uzantı]` kalıbında mı (tür, tertip, no rakam dizisi; uzantı isteğe bağlı). */
const UCLU_PARCA = /^([0-9]+)\.([0-9]+)\.([0-9]+)(?:\.[A-Za-z0-9]+)?$/;
const KODLU = /%[0-9A-Fa-f]{2}/;
/** ASCII olmayan Unicode ondalık rakamı (tam genişlikli, Arap-Hint, Devanagari …). */
const ASCII_DISI_RAKAM = /(?![0-9])\p{Nd}/u;
/** Yüzde kodlamasını en çok 3 kez çözer; çözülemeyen (bozuk kodlama) ya da hâlâ kodlu kalan metin için `null`. */
function kodCoz(metin) {
  let m = metin;
  for (let i = 0; i < 3 && KODLU.test(m); i++) {
    try {
      m = decodeURIComponent(m);
    } catch {
      return null;
    }
  }
  return KODLU.test(m) ? null : m;
}

/**
 * `tr://` türü → mevzuat.gov.tr `MevzuatTur` sayısal kodları (Bedesten tür kimlikleriyle aynı; ölçüm: docs/olcum/2026-12-mevzuat-turleri.json).
 * `src/mevzuat-turleri.ts` (HEDEF_TUR_KODLARI × BEDESTEN_TUR_ID) ile birebir eşitliği testle sınanır.
 */
export const MEVZUAT_TUR_KODLARI = Object.freeze({
  kanun: Object.freeze([1]),
  yonetmelik: Object.freeze([3, 7, 8, 21]),
  teblig: Object.freeze([9]),
  cbk: Object.freeze([19]),
  khk: Object.freeze([4]),
});

/** Bağlantıdaki numara/tür/tertip değerleri (her biri dizi: bağlantı aynı alanı birden çok kez taşıyabilir). Çözülemeyen bağlantı için `null`. */
export function baglantiDegerleri(baglanti) {
  let url;
  try {
    url = new URL(baglanti);
  } catch {
    return null; // şema deseni zaten geçerli bir https adresi şart koşar; çözülemeyen bağlantıda denetim yapılmaz
  }
  const d = { nolar: [], turler: [], tertipler: [], taninmayan: [] };
  for (const [anahtar, deger] of url.searchParams) {
    const a = anahtar.toLowerCase();
    if (a === "mevzuatno") d.nolar.push(deger);
    else if (a === "mevzuattur") d.turler.push(deger);
    else if (a === "mevzuattertip") d.tertipler.push(deger);
  }
  yoluTara(url.pathname, d);
  if (url.hash.length > 1) yoluTara(url.hash.slice(1), d); // parça (#…) kaynağa gitmez ama numara taşıyan bir yol gibi yazılmış olabilir
  return d;
}

/**
 * Yolu normalleştirip tarar (bkz. dosya başı): kodlama çözülür, `;` parametreleri atılır, `\\` ve çoklu `/` sadeleşir, parçalara bölünür. `<tür>.<tertip>.<no>` kalıbındaki her parça
 * `d`ye eklenir; `MevzuatMetin` klasöründen sonra rakam taşıyıp kalıba uymayan parça (ya da birden çok parça) `d.taninmayan`a yazılır.
 */
function yoluTara(ham, d) {
  const cozulmus = kodCoz(ham);
  if (cozulmus === null) {
    d.taninmayan.push("yol_cozulemedi");
    return;
  }
  if (ASCII_DISI_RAKAM.test(cozulmus)) {
    d.taninmayan.push("ascii_disi_rakam");
    return;
  }
  const parcalar = cozulmus
    .replace(/\\/g, "/")
    .split("/")
    .map((p) => p.split(";")[0])
    .filter((p) => p !== "");
  let metinKlasorunde = false;
  let metinSonrasi = 0;
  for (const parca of parcalar) {
    const e = UCLU_PARCA.exec(parca);
    if (e !== null) {
      d.turler.push(e[1]);
      d.tertipler.push(e[2]);
      d.nolar.push(e[3]);
    }
    if (metinKlasorunde) {
      metinSonrasi++;
      if (/[0-9]/.test(parca) && (e === null || metinSonrasi > 1)) d.taninmayan.push("mevzuatmetin_alt_yolu");
    }
    if (parca.toLowerCase() === "mevzuatmetin") metinKlasorunde = true;
  }
}

const sayiMetni = (s) => (SAYI_DESENI.test(s) ? String(Number(s)) : null);

/**
 * @param {{ tr_uri?: unknown, tertip?: unknown, resmi_link?: unknown }} d  dayanak (`dayanaklar[]` ya da `istisnalar[].dayanak`)
 * @param {string} yer  hata önekindeki yol (örn. `dayanaklar[0]`)
 * @returns {string[]} hata iletileri
 */
export function baglantiHatalari(d, yer) {
  const hatalar = [];
  const kanun = typeof d.tr_uri === "string" ? KANUN_ADRESI.exec(d.tr_uri) : null;
  const diger = typeof d.tr_uri === "string" ? DIGER_ADRES.exec(d.tr_uri) : null;
  if (d.tertip !== undefined && kanun === null) hatalar.push(`${yer}.tertip: yalnız tr://kanun/<no> adresinde yazılabilir (kanun dışı türler için resmi_link kullanılır)`);
  if (d.resmi_link === undefined) return hatalar;

  const deger = baglantiDegerleri(d.resmi_link);
  if (deger === null) return hatalar;
  if (deger.taninmayan.length > 0) {
    // numara taşıyabilecek ama çözülemeyen/tanınmayan yol: numarası denetlenemez, varsayılan ret
    hatalar.push(`${yer}.resmi_link: yol biçimi tanınmıyor (${[...new Set(deger.taninmayan)].join(", ")}); numaralı yol yalnız /MevzuatMetin/<tür>.<tertip>.<no>.<uzantı> biçiminde (alt klasörsüz, ASCII rakamlı) yazılabilir; ` +
        "başka yazımlar için her mevzuat türünde açık olan sorgu biçimini kullanın: https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=<no>&MevzuatTur=<tür>&MevzuatTertip=<tertip>");
    return hatalar;
  }
  const tur = kanun !== null ? "kanun" : diger !== null ? diger[1] : null;
  const adresNo = kanun !== null ? sayiMetni(kanun[1]) : diger !== null ? sayiMetni(diger[2]) : null;
  const adresSekli = kanun !== null ? "tr://kanun/<no>" : diger !== null ? `tr://${diger[1]}/<no>` : "tr://kanun/<no>";

  // numara: bulunan her değer dayanağın numarasıyla aynı (kanun ya da kanun dışı mevzuat adresi şart)
  for (const no of deger.nolar) {
    const sayi = sayiMetni(no);
    if (tur === null || sayi === null || sayi !== adresNo) {
      hatalar.push(`${yer}.resmi_link: MevzuatNo, dayanağın ${adresSekli} numarasıyla aynı olmalı (başka mevzuata bağlantı verilemez)`);
      return hatalar; // tür/tertip denetimi yanlış mevzuat için anlamsız
    }
  }
  if (tur === null) return hatalar;

  // tür: sayısal kod, adresin türüyle uyuşmalı (kanunda `Kanun` yazımı da kabul)
  const izinli = MEVZUAT_TUR_KODLARI[tur];
  for (const t of deger.turler) {
    const kod = sayiMetni(t);
    const kanunMetni = tur === "kanun" && t.toLowerCase() === "kanun";
    if (!kanunMetni && (kod === null || !izinli.includes(Number(kod)))) {
      hatalar.push(`${yer}.resmi_link: MevzuatTur, dayanağın ${adresSekli} türüyle uyuşmalı (sayısal kod; beklenen: ${izinli.join(", ")})`);
    }
  }
  // tertip: biçim (1–99); kanunda dayanağın `tertip`i varsa aynı olmalı
  for (const t of deger.tertipler) {
    if (!TERTIP_DESENI.test(t)) hatalar.push(`${yer}.resmi_link: MevzuatTertip 1–99 arası sayı olmalı`);
    else if (tur === "kanun" && typeof d.tertip === "string" && t !== d.tertip) hatalar.push(`${yer}.resmi_link: MevzuatTertip, dayanağın tertip alanıyla (${d.tertip}) aynı olmalı`);
  }
  // kanun dışı mevzuatta numaralı bağlantı tür ve tertibi de taşır (bunlar adresten çıkmaz; yoksa bağlantı kaynakta açılmaz)
  if (tur !== "kanun" && deger.nolar.length > 0) {
    if (deger.turler.length === 0) hatalar.push(`${yer}.resmi_link: numaralı bağlantı MevzuatTur da taşımalı (${adresSekli} için: ${izinli.join(", ")})`);
    if (deger.tertipler.length === 0) hatalar.push(`${yer}.resmi_link: numaralı bağlantı MevzuatTertip de taşımalı`);
  }
  return hatalar;
}
