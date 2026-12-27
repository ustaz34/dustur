// `uyum-karsilastir.mjs`in girişi: `docs/hukuk/` altındaki karar kayıtlarını bugünkü kurallarla karşılaştırır (tasarım 2026-12-23 §6). Kural sürümü arttı mı, kaynağı değişti mi, varsayım hâlâ
// profildeki gibi mi? Bugünkü hâli `uyum_kontrol` yanıtı söyler: ajan dosya olarak verir (`--yanit`) ya da CI'da betik kapıdan ister (`--kapi`). Ağ kodu yalnız `kapi.mjs`tedir.
//
// Çıktı «karşılaştırılamadı»yı «aynı»dan ayırır: görülemeyen kural, okunamayan kayıt ve bakılmayan konular her zaman yazılır. Profilin içeriği, anahtar ve yanıtın kendisi yazılmaz.

import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { gercekSaat, KAPI_ANAHTAR_DEGISKENI, KapiHatasi, kapiKur, zarfCoz } from "./kapi.mjs";
import { dizinOku, okunmayanlar } from "./kayit.mjs";

/**
 * İstek başına kural sayısı, sırayla denenir. `uyum_kontrol` en çok 12 kimlik alır ve yanıtı 24 KiB'da tutar: sığmayan kural yalnız alan grubunda sayılır, sürümü görünmez.
 * Görünmeyenler daha küçük istekle yeniden sorulur. Gerçek katalogda 20 örnek profilin hepsinde üç adım yetti (kapi.test.ts aynı yolu sınar).
 */
const ISTEK_BOYLARI = [12, 4, 1];
const YANIT_ESKI_GUN = 7;
const GUN_MS = 86_400_000;
const KAPI_SURESI_DK = 10; // bütün `--kapi` koşusu: dolunca kalan kurallar «görülemedi» olur
const ESKI_DIZIN = "eski";

const KULLANIM = `Kullanım: node uyum-karsilastir.mjs [--dizin docs/hukuk] <biri> [--bulguda-dur]
  --istek              ajanın uyum_kontrol'e göndereceği çağrıları yazar
  --yanit <dosya>…     dönen yanıtlarla karşılaştırır (her yanıt ayrı JSON dosyası)
  --kapi <https adresi>  yanıtları kapıdan kendisi ister (CI; en çok ${KAPI_SURESI_DK} dakika); anahtar ${KAPI_ANAHTAR_DEGISKENI} ortam değişkeninden okunur
  --bulguda-dur        bulgu, okunamayan kayıt, eksik profil ya da alt dizinde kalmış kayıt varsa 3 ile çıkar; kayıt yoksa da 3
Çıkış kodu: 0 karşılaştırıldı ya da karşılaştırılacak kayıt yok, 2 karşılaştırılamadı, 3 yalnız --bulguda-dur ile.`;

const BAKILMAYAN = [
  "Kayıtlarda geçmeyen kurallar: profile yeni bir kural eklenmiş olabilir (ajan uyum_kontrol'ü kimliksiz çağırıp görür).",
  "Kaynak nöbeti yalnız kanun maddelerini okur; yönetmelik, tebliğ, Kurul kararı, içtihat ve ileri tarihli değişiklik görülmez.",
  "Projenin kodu ve kayıtların düz metni (seçilen yol, eldeki belge).",
];
const NOBET_NEDENLERI = { alinti_yok: "kuraldaki alıntı maddede bulunamadı", madde_yok: "madde bulunamadı", metin_degisti: "madde metni farklı" };
const KAYNAGI_DEGISTI = "kaynagi_degisti:";
const BAYAT_KURAL = "bayat_kural:";
const DUZELTILMEDI = "kural henüz düzeltilmedi";
const YENI_KAYIT = "yeni kayıt yazılır ve eskisi eski/ altına taşınır";
const PROFILE_BAK = "önce profil.json'un projenin bugünkü hâlini anlattığına bakın";
/**
 * Öğüt → uyulunca bulguyu kapatan tek cümle; projede kapatılamayan bulguda metin bunu söyler. Çıktıdaki sıra budur.
 * Kaydı değiştiren her öğüt önce kuralın bugünkü metnini ya da profili okutur: yoksa öğüde uyan, hiçbir şeye bakmadan kaydı güncel gösterirdi.
 */
const OGUTLER = {
  yeni_surum: `Sürümü artan kural: bugünkü metnini okuyun; karar aynı kalıyorsa kayıtta surum, katalog ve tarih güncellenir, değişiyorsa ${YENI_KAYIT}.`,
  buyuk_surum: `Kayıttaki sürümü büyük kural: kapı eski olabilir ya da sürüm yanlış yazılmıştır; kuralın bugünkü metnini okuyun, karar aynı kalıyorsa kayda yanıttaki surum ve katalog yazılır, tarih güncellenir, değişiyorsa ${YENI_KAYIT}.`,
  varsayim_degisti: `Değişen varsayım: ${PROFILE_BAK} (eksik alana projenin bugünkü değeri yazılır, kayıttaki eski değer değil); karar bugünkü değerle de geçerliyse kayıtta varsayim ve tarih güncellenir, değilse ${YENI_KAYIT}.`,
  artik_donmuyor: `Artık dönmeyen kural: ${PROFILE_BAK}, yanlışsa düzeltip yeniden sorun; profil doğruysa ve karar kurala bağlı değilse kural kayıttaki kurallar listesinden çıkarılır, bağlıysa ${YENI_KAYIT}.`,
  kaynagi_degisti: "Kaynağı değişen kural: maddeyi kaynağından okuyup kararı gözden geçirin; kural kapıda düzeltilene kadar bu bulgu sürer.",
  bayat_kural: "Doğrulaması eskiyen kural: maddeyi kaynağından okuyup kararı gözden geçirin; kural kapıda yeniden doğrulanana kadar bu bulgu sürer.",
  gorulemedi: "Görülemeyen kural: aynı kaldığı söylenemez, uyum_kontrol'e yeniden sorun.",
  sure_yetmedi: "Süre yetmeyen kural: aynı kaldığı söylenemez, betiği yeniden çalıştırın; yine yetmezse yanıtları ajan --istek ve --yanit ile alır.",
  nobet_guncel_degil: "Kaynak nöbeti: nöbet kapıda çalışır, projede yapılacak bir şey yoktur; yenilenene kadar bu bulgu sürer.",
};

const nesneMi = (d) => d !== null && typeof d === "object" && !Array.isArray(d);
const uyar = (desen, d) => typeof d === "string" && desen.test(d);
const tarihMi = (d) => uyar(/^\d{4}-\d{2}-\d{2}$/, d) && new Date(`${d}T00:00:00Z`).toJSON()?.startsWith(d) === true;
const ZAMAN = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/;
const BILINMIYOR = "bilinmiyor";
/** Profil değerleri aynı mı: yazılmayan alan «bilinmiyor» demektir, dizide sıra önemsizdir. */
function ayniMi(a = BILINMIYOR, b = BILINMIYOR) {
  if (Array.isArray(a) && Array.isArray(b)) return a.every((x) => b.includes(x)) && b.every((x) => a.includes(x));
  return JSON.stringify(a) === JSON.stringify(b);
}
const ayniProfilMi = (a, b) => Object.keys({ ...a, ...b }).every((alan) => ayniMi(a[alan], b[alan]));
const parcala = (liste, boy) => Array.from({ length: Math.ceil(liste.length / boy) }, (_, i) => liste.slice(i * boy, (i + 1) * boy));
const kimlikleri = (kayitlar) => [...new Set(kayitlar.flatMap((k) => k.kurallar.map((r) => r.kimlik)))].sort();

/** Bir yanıtta hangi kural hangi sürümle görünüyor, hangisi görünmüyor. */
function yanitiCoz(zarf) {
  const s = zarf.sonuclar[0];
  const kayitli = [s.yukumlulukler, s.kosullu, s.yukumlulukler_ozeti, s.kosullu_ozeti].flatMap((liste) => liste ?? []);
  const gruplar = [s.yukumlulukler_gruplari, s.kosullu_gruplari].flatMap((liste) => liste ?? []);
  const surumler = new Map(kayitli.filter((r) => Number.isInteger(r.surum)).map((r) => [r.kimlik, r.surum]));
  const donen = new Set([...kayitli.map((r) => r.kimlik), ...gruplar.flatMap((g) => g.kimlikler)]);
  const istenen = zarf.sorgu?.kimlikler ?? [];
  const gorunmeyen = istenen.filter((kimlik) => !donen.has(kimlik));
  const gizliVar = gruplar.some((g) => g.sayi > g.kimlikler.length);
  // Kapı, dönmeyen kuralı istersek `filtre_yok_sayildi` der ama hangisi olduğunu yalnız düz metinde yazar: görünmeyen tek kural varsa odur, birden çoksa küçük istek ayırır.
  const yokSayilan = zarf.uyari.includes("filtre_yok_sayildi") && gorunmeyen.length === 1 ? gorunmeyen[0] : null;
  return { surumler, istenen, donmuyor: (kimlik) => !donen.has(kimlik) && (!gizliVar || kimlik === yokSayilan) };
}

/** Kuralın bugünkü sürümü (sayı), `null`: bu profilde dönmüyor, `undefined`: yanıtlardan anlaşılmıyor. */
function bugunku(kimlik, cozulenler) {
  const surumler = cozulenler.flatMap((y) => y.surumler.get(kimlik) ?? []);
  if (surumler.length > 0) return Math.max(...surumler);
  return cozulenler.some((y) => y.donmuyor(kimlik)) ? null : undefined;
}

/**
 * `uyum_kontrol`e gönderilecek girdiler: kayıtlardaki kurallar, tekil ve sıralı, istek başına en çok 12. `yanitlar` verilirse yalnız onlarda görünmeyen kurallar, daha küçük isteklerle;
 * tek başına sorulup yine görünmeyen kural yeniden sorulmaz.
 */
export function istekleriKur(kayitlar, profil, yanitlar = []) {
  const cozulenler = yanitlar.map(yanitiCoz);
  const boyaGore = new Map(ISTEK_BOYLARI.map((boy) => [boy, []]));
  for (const kimlik of kimlikleri(kayitlar)) {
    if (bugunku(kimlik, cozulenler) !== undefined) continue;
    const sorulan = Math.min(...cozulenler.filter((y) => y.istenen.includes(kimlik)).map((y) => y.istenen.length)); // hiç sorulmadıysa Infinity
    boyaGore.get(ISTEK_BOYLARI.find((boy) => boy < sorulan))?.push(kimlik);
  }
  return [...boyaGore].flatMap(([boy, liste]) => parcala(liste, boy)).map((kimlikler) => ({ profil, kimlikler }));
}

/** Kuralın kaydedilen sürümüyle bugünkünün farkı; fark yoksa null. `ogut`, türden başkaysa ayrıca yazılır: «görülemedi»nin üç nedeni üç ayrı iş ister. */
function surumBulgusu(kayitli, bugun) {
  if (bugun === undefined) return { durum: "gorulemedi", ayrinti: "bugünkü sürümü görünmüyor: yanıtlarda yok ya da yalnız alan grubunda sayılmış" };
  if (bugun === null) return { durum: "artik_donmuyor", ayrinti: "bugünkü profille dönmüyor: profil değişmiş ya da kural kaldırılmış olabilir" };
  if (bugun > kayitli) return { durum: "yeni_surum", ayrinti: `kayıtta sürüm ${kayitli}, bugün ${bugun}` };
  if (bugun < kayitli) return { durum: "gorulemedi", ayrinti: `kayıtta sürüm ${kayitli}, yanıtta ${bugun}`, ogut: "buyuk_surum" };
  return null;
}
const SURE_YETMEDI = { durum: "gorulemedi", ayrinti: `${KAPI_SURESI_DK} dakikalık süre dolduğu için sorulamadı`, ogut: "sure_yetmedi" };

/** Kaynağı değişen kurallar: kimlik → çıktıdaki açıklama. Uyarıda olup nöbet bölümünde olmayan da alınır. */
function kaynagiDegisenler(yanitlar) {
  const degisen = new Map();
  for (const zarf of yanitlar) {
    for (const u of zarf.uyari) if (u.startsWith(KAYNAGI_DEGISTI)) degisen.set(u.slice(KAYNAGI_DEGISTI.length), `dayandığı kaynak değişti; ${DUZELTILMEDI}`);
  }
  for (const d of yanitlar.flatMap((zarf) => zarf.sonuclar[0].kaynak_nobeti?.degisen ?? [])) {
    const maddeler = d.maddeler.filter((m) => uyar(/^[\p{L}\p{N} ./-]{1,60}$/u, m)).join(", ");
    const neden = Object.hasOwn(NOBET_NEDENLERI, d.neden) ? NOBET_NEDENLERI[d.neden] : "nedeni bilinmiyor";
    degisen.set(d.kimlik, `dayandığı kaynak değişti${maddeler === "" ? "" : ` (${maddeler})`}: ${neden}; ${DUZELTILMEDI}`);
  }
  return degisen;
}

const bayatKurallar = (yanitlar) => new Set(yanitlar.flatMap((zarf) => zarf.uyari).flatMap((u) => (u.startsWith(BAYAT_KURAL) ? [u.slice(BAYAT_KURAL.length)] : [])));

/** `karsilastir`ın gövdesi; her bulgu ayrıca `ogut` taşır (`OGUTLER` anahtarı). */
function bulgulariBul(kayitlar, profil, yanitlar, sureDoldu) {
  const cozulenler = yanitlar.map(yanitiCoz);
  const sirada = new Set(sureDoldu ? istekleriKur(kayitlar, profil, yanitlar).flatMap((i) => i.kimlikler) : []);
  const degisen = kaynagiDegisenler(yanitlar);
  const bayat = bayatKurallar(yanitlar);
  const bulgular = [];
  const ekle = (no, kimlik, { durum, ayrinti, ogut = durum }) => bulgular.push({ no, kimlik, durum, ayrinti, ogut });
  for (const { no, kurallar, varsayim } of kayitlar) {
    for (const { kimlik, surum } of kurallar) {
      const fark = sirada.has(kimlik) ? SURE_YETMEDI : surumBulgusu(surum, bugunku(kimlik, cozulenler));
      if (fark !== null) ekle(no, kimlik, fark);
      if (degisen.has(kimlik)) ekle(no, kimlik, { durum: "kaynagi_degisti", ayrinti: degisen.get(kimlik) });
      if (bayat.has(kimlik)) ekle(no, kimlik, { durum: "bayat_kural", ayrinti: "kapıdaki doğrulaması eski: dayandığı madde o günden sonra değişmiş olabilir" });
    }
    for (const [alan, deger] of profil === null ? [] : Object.entries(varsayim)) {
      if (ayniMi(deger, profil[alan])) continue;
      ekle(no, null, { durum: "varsayim_degisti", ayrinti: `«${alan}» varsayımı ${Object.hasOwn(profil, alan) ? "profil.json ile aynı değil" : "profil.json'da yok"}` });
    }
  }
  const nobetler = yanitlar.map((zarf) => zarf.sonuclar[0].kaynak_nobeti ?? null);
  if (nobetler.some((n) => n?.durum !== "guncel" || !tarihMi(n.son_denetim))) {
    ekle(null, null, { durum: "nobet_guncel_degil", ayrinti: "kaynak nöbeti güncel değil: kanun maddelerinin aynı kaldığı söylenemez" });
  }
  const tarihler = nobetler.map((n) => (tarihMi(n?.son_denetim) ? n.son_denetim : null));
  return { bulgular, son_denetim: tarihler.length === 0 || tarihler.includes(null) ? null : tarihler.sort()[0] };
}

/**
 * Kayıtları `uyum_kontrol` yanıtlarıyla (zarf) karşılaştırır. `profil: null` ise varsayımlar karşılaştırılmaz; çağıran bunu söyler.
 * `sureDoldu`: kapıya sorma süresi bitti; sırada kalan kuralların nedeni buna göre yazılır.
 * → `{ bulgular: [{ no, kimlik, durum, ayrinti }], son_denetim }`; `no` ve `kimlik`, bulgu bir kayda ya da kurala bağlı değilse null.
 */
export function karsilastir(kayitlar, profil, yanitlar, { sureDoldu = false } = {}) {
  const { bulgular, son_denetim } = bulgulariBul(kayitlar, profil, yanitlar, sureDoldu);
  return { bulgular: bulgular.map(({ no, kimlik, durum, ayrinti }) => ({ no, kimlik, durum, ayrinti })), son_denetim };
}

/** Yanıtın bu karşılaştırmada kullanılamamasının nedeni; kullanılabiliyorsa null. */
function yanitinNedeni(zarf, profil, simdi) {
  const s = zarf?.sonuclar?.[0];
  const listeler = [zarf?.uyari, s?.yukumlulukler, s?.kosullu];
  if (s?.tip !== "uyum" || !nesneMi(s.profil) || !listeler.every(Array.isArray)) return "uyum_kontrol yanıtı değil";
  if (zarf.sorgu?.alanlar !== undefined) return "alanlar süzgeciyle alınmış: süzgecin dışındaki kurallar görünmez, süzgeçsiz yeniden çağırın";
  // iki değer çıktıya da yazılır: biçime uymayan reddedilir ve yansıtılmaz
  if (!uyar(/^[0-9a-f]{12}$/, s.katalog_surumu)) return "katalog sürümü okunamıyor: yeniden çağırın";
  const yas = uyar(ZAMAN, zarf.olcum_zamani) ? simdi - Date.parse(zarf.olcum_zamani) : NaN;
  if (!(yas >= -GUN_MS && yas <= YANIT_ESKI_GUN * GUN_MS)) return `tarihi ${YANIT_ESKI_GUN} günden eski, gelecekte ya da okunamıyor: yeniden çağırın`;
  if (profil !== null && !ayniProfilMi(profil, s.profil)) return "profil.json'un bugünkü içeriğiyle alınmamış: aynı profille yeniden çağırın";
  return null;
}
const katalogu = (zarf) => zarf.sonuclar[0].katalog_surumu;
const FARKLI_KATALOG = "yanıtlar farklı katalog sürümlerinden: hepsini yeniden alın";

/** Kullanıcıya gösterilen, işi durduran sorun (çıkış kodu 2). */
class DurduranSorun extends Error {}

function dosyadanOku(yollar, profil, simdi) {
  const yanitlar = yollar.map((yol) => {
    let ham;
    try {
      ham = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(yol)));
    } catch {
      throw new DurduranSorun(`${yol}: okunamadı (UTF-8 yazılmış JSON olmalı)`);
    }
    const zarf = zarfCoz(ham);
    const neden = yanitinNedeni(zarf, profil, simdi);
    if (neden !== null) throw new DurduranSorun(`${yol}: ${neden}`);
    return zarf;
  });
  if (new Set(yanitlar.map(katalogu)).size > 1) throw new DurduranSorun(FARKLI_KATALOG);
  // profil.json varken her yanıt ona karşı denetlendi; yokken en azından birbirlerini tutmalılar
  if (yanitlar.some((z) => !ayniProfilMi(yanitlar[0].sonuclar[0].profil, z.sonuclar[0].profil))) throw new DurduranSorun("yanıtlar farklı profillerle alınmış: hepsini aynı profille yeniden alın");
  return yanitlar;
}

/** Kapıdan alınan yanıtlar; süre dolarsa o ana kadarkiler ve `sureDoldu: true`. */
async function kapidanAl(kayitlar, profil, { adres, ortam, getir, saat }) {
  const yanitlar = [];
  let istekler = istekleriKur(kayitlar, profil);
  if (istekler.length === 0) return { yanitlar, sureDoldu: false };
  const kapi = kapiKur({ adres, anahtar: ortam[KAPI_ANAHTAR_DEGISKENI], getir, saat, bitis: saat.simdi() + KAPI_SURESI_DK * 60_000 });
  while (istekler.length > 0) {
    for (const istek of istekler) {
      let zarf;
      try {
        zarf = await kapi.sor(istek);
      } catch (hata) {
        if (hata.kod === "kapi_suresi_doldu") return { yanitlar, sureDoldu: true };
        throw hata;
      }
      const neden = yanitinNedeni(zarf, profil, saat.simdi());
      if (neden !== null) throw new DurduranSorun(`kapının yanıtı: ${neden}`);
      if (JSON.stringify(zarf.sorgu?.kimlikler) !== JSON.stringify(istek.kimlikler)) throw new DurduranSorun("kapının yanıtı istenen kurallara ait değil"); // yoksa aynı kural durmadan sorulurdu
      if (yanitlar.length > 0 && katalogu(yanitlar[0]) !== katalogu(zarf)) throw new DurduranSorun(FARKLI_KATALOG);
      yanitlar.push(zarf);
    }
    istekler = istekleriKur(kayitlar, profil, yanitlar);
  }
  return { yanitlar, sureDoldu: false };
}

// --- çıktı ---------------------------------------------------------------------------------------------------------------------------

const KAYIT_BASI = `Kaydın başı (her satır «anahtar: JSON değeri»):
---
no: "0001"
tarih: "YYYY-AA-GG"
varsayim: {"<profil alanı>": <değer>}
kurallar: [{"kimlik": "<kural kimliği>", "surum": <yanıttaki sürüm>}]
katalog: "<yanıttaki katalog_surumu>"
---`.split("\n");
const kayitYok = (dizin) => [
  `${dizin}: karar kaydı yok, hiçbir şey karşılaştırılmadı. Bu, projede yapılacak bir iş olmadığı anlamına gelmez.`,
  `Hukuku ilgilendiren bir karar verirken ajan uyum_kontrol'ü projenin profiliyle çağırır, profili ${dizin}/profil.json'a, kararı ${dizin}/0001-<konu>.md dosyasına yazar. Depo herkese açıksa kaydın yerini önce kullanıcıya sorar.`,
  ...KAYIT_BASI,
];

/** Nedenler `kayit.mjs`in sabit metinleridir: profilin içeriğini taşımaz. */
function profilYok(dizin, okunamayan) {
  const neden = okunamayan.find((o) => o.dosya === "profil.json")?.neden;
  return `${dizin}/profil.json ${neden === undefined ? "yok" : `okunamadı (${neden})`}: varsayımlar karşılaştırılmadı. Ajan, uyum_kontrol'e en son verdiği profili bu dosyaya yazmalı.`;
}

const okunamayanSatirlari = (okunamayan) => (okunamayan.length === 0 ? [] : ["", `Okunamayan: ${okunamayan.length}`, ...okunamayan.map((o) => `- ${o.dosya}: ${o.neden}`)]);

/** Kaydı alt dizinde kalmış, yani karşılaştırılmayan dizinler; `eski/` bilerek okunmaz. */
const kayitliAltDizinler = ({ dizinler }) => dizinler.filter((d) => d.kayitVar && d.ad !== ESKI_DIZIN);

function okunmayanSatirlari(okunmayan, dizin) {
  const { dizinler, dosyalar } = okunmayan;
  const obur = dizinler.filter((d) => !d.kayitVar && d.ad !== ESKI_DIZIN);
  return [
    ...(dizinler.some((d) => d.ad === ESKI_DIZIN) ? [`- ${ESKI_DIZIN}/: yerine yenisi yazılan kayıtlar.`] : []),
    ...kayitliAltDizinler(okunmayan).map((d) => `- ${d.ad}/: alt dizin okunmaz, içinde kayıt var ya da dizin açılamadı; kayıtları ${dizin} altına taşıyın.`),
    ...(obur.length === 0 ? [] : [`- Okunmayan alt dizin: ${obur.map((d) => `${d.ad}/`).join(", ")}.`]),
    ...(dosyalar.length === 0 ? [] : [`- Kayıt sayılmayan dosya: ${dosyalar.join(", ")} (kayıt dosyasının adı .md ile biter).`]),
  ];
}

const istekSatirlari = (istekler, dizin) => [
  ...istekler.map((i, n) => `${n + 1}. kimlikler: ${JSON.stringify(i.kimlikler)}`),
  `Her çağrıda profil: ${dizin}/profil.json dosyasının içeriği, olduğu gibi. alanlar süzgeci verilmez.`,
];

function denetimSatiri(sonDenetim, soruldu, simdi) {
  if (!soruldu) return "Son kaynak denetimi: sorulmadı (kayıtlarda kural yok).";
  if (sonDenetim === null) return "Son kaynak denetimi: bilinmiyor.";
  const gun = Math.max(0, Math.floor((simdi - Date.parse(sonDenetim)) / GUN_MS));
  return `Son kaynak denetimi: ${sonDenetim} (${gun === 0 ? "bugün" : `${gun} gün önce`})`;
}

/** Bakılanın sonucu tek cümleyle; karşılaştırılmayan şey (profil yoksa varsayım, kural yoksa sürüm) anılmaz. */
function sonucCumlesi(bulgular, kuralSayisi, varsayimSayisi) {
  if (kuralSayisi + varsayimSayisi === 0) return ["Karşılaştırılacak kural ya da varsayım yoktu."];
  if (bulgular.some((b) => b.no !== null)) return [];
  const bakilan = varsayimSayisi === 0 ? "sürümlerde" : kuralSayisi === 0 ? "varsayımlarda" : "sürüm ve varsayımlarda";
  return [`Bakılan ${bakilan} fark görülmedi. Bu, kararların doğru olduğunu göstermez.`];
}

function ogutSatirlari(bulgular) {
  const gereken = Object.keys(OGUTLER).filter((ogut) => bulgular.some((b) => b.ogut === ogut));
  return gereken.length === 0 ? [] : ["", "Ne yapılır:", ...gereken.map((ogut) => `- ${OGUTLER[ogut]}`)];
}

function rapor({ dizin, kayitlar, okunamayan, okunmayan, profil, yanitlar, sureDoldu, simdi }) {
  const { bulgular, son_denetim } = bulgulariBul(kayitlar, profil, yanitlar, sureDoldu);
  const varsayimSayisi = profil === null ? 0 : kayitlar.reduce((t, k) => t + Object.keys(k.varsayim).length, 0);
  const kimlikler = kimlikleri(kayitlar);
  const kuralsiz = kayitlar.filter((k) => k.kurallar.length === 0).map((k) => k.no);
  const kalan = yanitlar.length === 0 || sureDoldu ? [] : istekleriKur(kayitlar, profil, yanitlar);
  const yanitTarihi = yanitlar.map((z) => z.olcum_zamani.slice(0, 10)).sort()[0];
  const satirlar = [
    `Karar kayıtları bugünkü kurallarla karşılaştırıldı: ${dizin}`,
    `Bakılan: ${kayitlar.length} kayıt, ${kimlikler.length} kural, ${varsayimSayisi} varsayım.${yanitTarihi === undefined ? "" : ` Yanıt tarihi ${yanitTarihi}, katalog ${katalogu(yanitlar[0])}.`}`,
    "",
    `Bulgu: ${bulgular.length}`,
    ...bulgular.map((b) => `- ${b.no === null ? "" : `Kayıt ${b.no}: `}${b.kimlik === null ? "" : `${b.kimlik}: `}${b.ayrinti}`),
    ...sonucCumlesi(bulgular, kimlikler.length, varsayimSayisi),
    ...ogutSatirlari(bulgular),
  ];
  if (kalan.length > 0) satirlar.push("", "Görünmeyen kurallar için uyum_kontrol'ü yeniden çağırın, yeni yanıtları öncekilerle birlikte verin:", ...istekSatirlari(kalan, dizin));
  satirlar.push("", denetimSatiri(son_denetim, yanitlar.length > 0 || sureDoldu, simdi), ...okunamayanSatirlari(okunamayan), "", "Bakılmayan:");
  if (profil === null) satirlar.push(`- ${profilYok(dizin, okunamayan)}`);
  satirlar.push(...okunmayanSatirlari(okunmayan, dizin));
  if (kuralsiz.length > 0) satirlar.push(`- Kuralı olmayan kayıt: ${kuralsiz.join(", ")}. Dayandığı madde karşılaştırılmadı.`);
  satirlar.push(...BAKILMAYAN.map((b) => `- ${b}`), "Bu çıktı hukuki görüş değildir. Kurallar ajan incelemelidir, hukukçu onayı yok.");
  return { satirlar, durdur: bulgular.length > 0 || okunamayan.length > 0 || profil === null || kayitliAltDizinler(okunmayan).length > 0 };
}

// --- komut satırı -------------------------------------------------------------------------------------------------------------------------

/** Seçenekler; yanlışsa null (argüman yansıtılmaz: yanlış yere anahtar yazılmış olabilir). */
function secenekler(argumanlar) {
  const s = { dizin: "docs/hukuk", kip: null, yanitlar: [], adres: null, bulgudaDur: false };
  const kipSec = (kip) => (s.kip === null || s.kip === kip ? ((s.kip = kip), true) : false);
  const deger = (i) => (argumanlar[i] === undefined || argumanlar[i].startsWith("--") ? null : argumanlar[i]);
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--bulguda-dur") s.bulgudaDur = true;
    else if (a === "--istek" && kipSec("istek")) continue;
    else if (a === "--dizin" && deger(i + 1) !== null) s.dizin = argumanlar[++i].replace(/[\\/]+$/, "");
    else if (a === "--kapi" && deger(i + 1) !== null && kipSec("kapi")) s.adres = argumanlar[++i];
    else if (a === "--yanit" && deger(i + 1) !== null && kipSec("yanit")) while (deger(i + 1) !== null) s.yanitlar.push(argumanlar[++i]);
    else return null;
  }
  return s.kip === null ? null : s;
}

/** Satırları birleştirir; dosya adından ya da yanıttan gelen denetim karakteri (satır sonu, kaçış dizisi) günlüğe geçmez. */
const metne = (satirlar) => satirlar.map((s) => s.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "?")).join("\n");

/** Betiğin bütünü → çıkış kodu. Dikişler testler içindir. */
export async function calistir(argumanlar, { ortam, getir, saat = gercekSaat, yaz, hataYaz }) {
  const s = secenekler(argumanlar);
  if (s === null) return hataYaz(KULLANIM), 2;
  const { dizin } = s;
  const { kayitlar, okunamayan, profil } = dizinOku(dizin);
  const okunmayan = okunmayanlar(dizin);
  if (okunamayan.some((o) => o.dosya === dizin)) return hataYaz(metne([`${dizin}: dizin okunamadı.`])), yaz(metne(kayitYok(dizin))), 2;
  if (kayitlar.length === 0 && okunamayan.length === 0) {
    const bakilmayan = okunmayanSatirlari(okunmayan, dizin);
    yaz(metne([...kayitYok(dizin), ...(bakilmayan.length === 0 ? [] : ["", "Bakılmayan:", ...bakilmayan])]));
    return s.bulgudaDur ? 3 : 0;
  }

  if (s.kip === "istek") {
    const istekler = istekleriKur(kayitlar, profil);
    const bakilmayan = okunmayanSatirlari(okunmayan, dizin);
    yaz(
      metne([
        ...(profil === null ? [profilYok(dizin, okunamayan)] : []),
        ...(istekler.length === 0
          ? ["Kayıtlarda kural yok: uyum_kontrol çağrısı gerekmez."]
          : [`uyum_kontrol'ü ${istekler.length} kez çağırın:`, ...istekSatirlari(istekler, dizin), "Her yanıtı olduğu gibi ayrı bir JSON dosyasına yazın (içinde profil vardır, depoya eklemeyin), sonra dosyaları --yanit ile verin."]),
        ...okunamayanSatirlari(okunamayan),
        ...(bakilmayan.length === 0 ? [] : ["", "Bakılmayan:", ...bakilmayan]),
      ]),
    );
    return 0;
  }
  try {
    if (s.kip === "kapi" && profil === null) throw new DurduranSorun(profilYok(dizin, okunamayan));
    const { yanitlar, sureDoldu } =
      s.kip === "kapi" ? await kapidanAl(kayitlar, profil, { adres: s.adres, ortam, getir, saat }) : { yanitlar: dosyadanOku(s.yanitlar, profil, saat.simdi()), sureDoldu: false };
    const { satirlar, durdur } = rapor({ dizin, kayitlar, okunamayan, okunmayan, profil, yanitlar, sureDoldu, simdi: saat.simdi() });
    yaz(metne(satirlar));
    return s.bulgudaDur && durdur ? 3 : 0;
  } catch (hata) {
    // beklenmeyen hatanın iletisi yazılmaz: yanıttan ya da profilden parça taşıyabilir
    const neden = hata instanceof DurduranSorun || hata instanceof KapiHatasi ? hata.message : `beklenmeyen hata (${hata?.name})`;
    hataYaz(metne([neden, "Karar kayıtları için karşılaştırma yapılmadı.", ...okunamayanSatirlari(okunamayan)]));
    return 2;
  }
}

// Yalnız doğrudan çalıştırılınca. Gerçek yollar karşılaştırılır: bağlı bir dizinden çalıştırılan betik kendini içe aktarılmış sanıp sessizce 0 ile bitmesin.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = await calistir(process.argv.slice(2), { ortam: process.env, yaz: (s) => console.log(s), hataYaz: (s) => console.error(s) });
}
