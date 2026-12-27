// ÜRETİLDİ — elle düzenlemeyin. Üretici: gateway/scripts/uyum-proje.mjs (`npm run uyum-proje`); kaynak: tools/uyum-proje/.

// tools/uyum-proje/karsilastir.mjs
import { readFileSync as readFileSync2, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

// tools/uyum-proje/kapi.mjs
var KAPI_ANAHTAR_DEGISKENI = "HUKUK_MCP_TOKEN";
var KAPI_ARALIK_MS = 3500;
var SURE_MS = 6e4;
var YANIT_AZAMI_BAYT = 1024 * 1024;
var PROTOKOL = "2025-06-18";
var NEDENLER = {
  kapi_adresi_gecersiz: "--kapi adresi https:// ile başlamalı; kullanıcı bilgisi, sorgu ve parça taşımamalı",
  kapi_anahtari_yok: `${KAPI_ANAHTAR_DEGISKENI} ortam değişkeni boş ya da anahtar biçiminde değil; istek gönderilmedi`,
  kapi_yetkisiz: "kapı anahtarı kabul etmedi",
  kapi_yonlendirme: "adres başka bir adrese yönlendiriyor; izlenmedi (anahtar başka adrese gönderilmez)",
  kapi_http_hatasi: "kapı isteği geri çevirdi: ",
  kapi_baglanti_hatasi: `kapıya bağlanılamadı ya da yanıt ${SURE_MS / 1e3} saniyede gelmedi`,
  kapi_arac_hatasi: "uyum_kontrol isteği reddetti; profil.json aracın girdisine uymuyor olabilir (ajan aynı profille uyum_kontrol'ü çağırıp nedenini görebilir)",
  kapi_yanit_bicimi: "kapının yanıtı okunamadı",
  kapi_yanit_buyuk: "kapının yanıtı 1 MiB'ı aşıyor; okunmadı",
  kapi_suresi_doldu: "toplam süre doldu"
};
var KapiHatasi = class extends Error {
  constructor(kod, ek = "") {
    super(NEDENLER[kod] + ek);
    this.name = "KapiHatasi";
    this.kod = kod;
  }
};
var gercekSaat = { simdi: () => Date.now(), bekle: (ms) => new Promise((coz) => setTimeout(coz, ms)) };
function httpHatasi(durum) {
  const oneri = durum === 404 ? "; adresi denetleyin" : durum === 429 || durum >= 500 ? "; bir süre sonra yeniden deneyin" : "";
  return new KapiHatasi("kapi_http_hatasi", `HTTP ${durum}${oneri}`);
}
function kapiAdresi(ham) {
  let url;
  try {
    url = new URL(ham);
  } catch {
    throw new KapiHatasi("kapi_adresi_gecersiz");
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") throw new KapiHatasi("kapi_adresi_gecersiz");
  return url.href;
}
function zarfCoz(sonuc) {
  if (sonuc?.structuredContent) return sonuc.structuredContent;
  const icerik = Array.isArray(sonuc) ? sonuc : sonuc?.content;
  if (!Array.isArray(icerik)) return sonuc ?? null;
  try {
    return JSON.parse(icerik.find((p) => p?.type === "text").text);
  } catch {
    return null;
  }
}
async function* metinler(yanit) {
  const akisMi = (yanit.headers.get("content-type") ?? "").includes("text/event-stream");
  const cozucu = new TextDecoder();
  let kalan = "";
  let boy = 0;
  for await (const parca of yanit.body ?? []) {
    boy += parca.length;
    if (boy > YANIT_AZAMI_BAYT) throw new KapiHatasi("kapi_yanit_buyuk");
    kalan += cozucu.decode(parca, { stream: true });
    if (!akisMi) continue;
    const hazir = kalan.split(/\r?\n\r?\n/);
    kalan = hazir.pop();
    for (const olay of hazir) {
      const veri = olay.split(/\r?\n/).filter((s) => s.startsWith("data:")).map((s) => s.slice(5)).join("\n");
      if (veri !== "") yield veri;
    }
  }
  if (!akisMi) yield kalan;
}
async function iletiOku(yanit, id) {
  for await (const metin of metinler(yanit)) {
    let ileti;
    try {
      ileti = JSON.parse(metin);
    } catch {
      break;
    }
    if (ileti?.id === id) return ileti;
  }
  throw new KapiHatasi("kapi_yanit_bicimi");
}
var birak = (yanit) => void yanit.body?.cancel().catch(() => {
});
function kapiKur({ adres, anahtar, getir = fetch, saat = gercekSaat, bitis = Infinity }) {
  const url = kapiAdresi(adres);
  const belirtec = (anahtar ?? "").trim();
  if (!/^[\x21-\x7e]+$/.test(belirtec)) throw new KapiHatasi("kapi_anahtari_yok");
  let oturum = null;
  let sonId = 0;
  let sonBitis = null;
  function kalanSure(bekleme = 0) {
    const kalan = bitis - saat.simdi() - bekleme;
    if (kalan <= 0) throw new KapiHatasi("kapi_suresi_doldu");
    return kalan;
  }
  const kopma = () => new KapiHatasi(saat.simdi() >= bitis - 1e3 ? "kapi_suresi_doldu" : "kapi_baglanti_hatasi");
  async function gonder(ileti) {
    const sure = Math.min(SURE_MS, kalanSure());
    let yanit;
    try {
      yanit = await getir(url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(sure),
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${belirtec}`, ...oturum },
        body: JSON.stringify({ jsonrpc: "2.0", ...ileti })
      });
    } catch {
      throw kopma();
    }
    if (yanit.ok) return yanit;
    birak(yanit);
    if (yanit.status >= 300 && yanit.status < 400) throw new KapiHatasi("kapi_yonlendirme");
    if (yanit.status === 401 || yanit.status === 403) throw new KapiHatasi("kapi_yetkisiz");
    throw httpHatasi(yanit.status);
  }
  async function cagir(method, params) {
    const id = ++sonId;
    const yanit = await gonder({ id, method, params });
    let ileti;
    try {
      ileti = await iletiOku(yanit, id);
    } catch (hata) {
      throw hata instanceof KapiHatasi ? hata : kopma();
    }
    if (!ileti.result || ileti.result.isError === true) throw new KapiHatasi("kapi_arac_hatasi");
    return { sonuc: ileti.result, basliklar: yanit.headers };
  }
  return {
    async sor(istek) {
      if (oturum === null) {
        const { sonuc, basliklar } = await cagir("initialize", { protocolVersion: PROTOKOL, capabilities: {}, clientInfo: { name: "uyum-karsilastir", version: "1.0.0" } });
        const kimlik = basliklar.get("mcp-session-id");
        oturum = { "mcp-protocol-version": String(sonuc.protocolVersion ?? PROTOKOL), ...kimlik === null ? {} : { "mcp-session-id": kimlik } };
        birak(await gonder({ method: "notifications/initialized" }));
      }
      const bekleme = sonBitis === null ? 0 : KAPI_ARALIK_MS - (saat.simdi() - sonBitis);
      if (bekleme > 0) {
        kalanSure(bekleme);
        await saat.bekle(bekleme);
      }
      try {
        const zarf = zarfCoz((await cagir("tools/call", { name: "uyum_kontrol", arguments: istek })).sonuc);
        if (zarf === null) throw new KapiHatasi("kapi_yanit_bicimi");
        return zarf;
      } finally {
        sonBitis = saat.simdi();
      }
    }
  };
}

// tools/uyum-proje/kayit.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
var ALANLAR = ["no", "tarih", "varsayim", "kurallar", "katalog"];
var KIMLIK = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/u;
var KIMLIK_AZAMI = 200;
var UST_BOLUM_YOK = "üst bölüm yok ya da kapanmıyor: dosya --- satırıyla başlar, alanlardan sonra ikinci bir --- satırı gelir";
var nesneMi = (d) => d !== null && typeof d === "object" && !Array.isArray(d);
var bomsuz = (metin) => metin.replace(/^\uFEFF/, "");
var KAYIT_UZANTISI = /\.(md|markdown|txt)$/i;
var citsiz = (metin) => metin.replace(/^```[\s\S]*?^```/gm, "");
function utf8Metni(ham) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(ham);
  } catch {
    return null;
  }
}
var gevsekMetin = (ham) => utf8Metni(ham) ?? new TextDecoder().decode(ham).replaceAll("\0", "");
function anahtarYineleniyorMu(metin, deger) {
  const yazili = [...metin.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)].filter((e) => e[1] !== void 0).length;
  const say = (d) => d === null || typeof d !== "object" ? 0 : Object.values(d).reduce((t, x) => t + say(x), Array.isArray(d) ? 0 : Object.keys(d).length);
  return yazili > say(deger);
}
var YINELENEN_ANAHTAR = "bir anahtar birden çok kez yazılmış";
function takvimGunuMu(d) {
  if (typeof d !== "string" || !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(d)) return false;
  const t = /* @__PURE__ */ new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}
var varsayimDegeriMi = (d) => typeof d === "boolean" || typeof d === "string" || Number.isFinite(d) || Array.isArray(d) && d.every((x) => typeof x === "string");
function kurallarinNedeni(kurallar) {
  if (!Array.isArray(kurallar)) return "kurallar: {kimlik, surum} kayıtlarının dizisi olmalı";
  for (const k of kurallar) {
    if (!nesneMi(k) || Object.keys(k).sort().join() !== "kimlik,surum") return "kurallar: her kayıt yalnız kimlik ve surum taşır";
    if (typeof k.kimlik !== "string" || k.kimlik.length > KIMLIK_AZAMI || !KIMLIK.test(k.kimlik)) return "kurallar: kimlik kural kimliği biçiminde değil (örnek: kvkk.imha.sebeplerin_ortadan_kalkmasi)";
    if (!Number.isInteger(k.surum) || k.surum < 1) return "kurallar: surum 1 ya da daha büyük bir tam sayı olmalı";
  }
  return null;
}
function alanlarinNedeni(a) {
  const eksik = ALANLAR.filter((ad) => !Object.hasOwn(a, ad));
  if (eksik.length > 0) return `${eksik.join(", ")}: yazılmamış`;
  if (typeof a.no !== "string" || !/^[0-9]{4}$/.test(a.no)) return "no: tırnak içinde dört rakam olmalı";
  if (!takvimGunuMu(a.tarih)) return "tarih: YYYY-AA-GG biçiminde bir gün olmalı";
  if (!nesneMi(a.varsayim)) return "varsayim: profil alanlarının nesnesi olmalı (yoksa {})";
  for (const [alan, deger] of Object.entries(a.varsayim)) {
    if (!/^[a-z][a-z0-9_]*$/.test(alan)) return "varsayim: alan adı profildeki gibi yazılır (küçük harf, rakam ve _)";
    if (!varsayimDegeriMi(deger)) return "varsayim: değer true, false, sayı, metin ya da metin dizisi olmalı";
    if (Array.isArray(deger) && new Set(deger).size !== deger.length) return "varsayim: dizide aynı değer birden çok kez yazılmış";
  }
  const kural = kurallarinNedeni(a.kurallar);
  if (kural !== null) return kural;
  if (typeof a.katalog !== "string" || !/^[0-9a-f]{12}$/.test(a.katalog)) return "katalog: 12 haneli katalog sürümü olmalı (yanıttaki katalog_surumu)";
  return null;
}
function kaydiOku(metin, dosyaAdi) {
  const olmadi = (neden2) => ({ tamam: false, neden: neden2 });
  const satirlar = bomsuz(metin).split(/\r?\n/);
  const son = satirlar.findIndex((s, i) => i > 0 && s.trimEnd() === "---");
  if (satirlar[0].trimEnd() !== "---" || son === -1) return olmadi(UST_BOLUM_YOK);
  if (/^no: *["'][0-9]{4}["'][ \t]*$/m.test(citsiz(satirlar.slice(son + 1).join("\n")))) return olmadi("dosyada ikinci bir kayıt var: bir dosyada bir kayıt durur");
  const alanlar = {};
  for (const satir of satirlar.slice(1, son)) {
    if (satir.trim() === "") continue;
    const e = /^([a-z_]+): +(.+)$/.exec(satir);
    if (e === null) return olmadi("üst bölümde okunamayan satır: her satır «anahtar: JSON değeri» biçimindedir");
    const [, ad, deger] = e;
    if (!ALANLAR.includes(ad)) return olmadi(`${ad}: bilinmeyen alan (alanlar: ${ALANLAR.join(", ")})`);
    if (Object.hasOwn(alanlar, ad)) return olmadi(`${ad}: birden çok kez yazılmış`);
    try {
      alanlar[ad] = JSON.parse(deger);
    } catch {
      return olmadi(`${ad}: değer tek satırda yazılmış JSON olmalı`);
    }
    if (anahtarYineleniyorMu(deger, alanlar[ad])) return olmadi(`${ad}: ${YINELENEN_ANAHTAR}`);
  }
  const neden = alanlarinNedeni(alanlar);
  if (neden !== null) return olmadi(neden);
  const numara = /^[0-9]*/.exec(dosyaAdi.split(/[\\/]/).at(-1))[0];
  if (numara !== alanlar.no) return olmadi("no, dosya adının başındaki numarayla aynı değil");
  const { no, tarih, varsayim, kurallar, katalog } = alanlar;
  return { tamam: true, kayit: { no, tarih, varsayim, kurallar: kurallar.map(({ kimlik, surum }) => ({ kimlik, surum })), katalog } };
}
var numaraliMi = (metin) => /^no: *["']?[0-9]{4}["']?[ \t]*$/m.test(citsiz(metin));
var kayitMi = (ad, metin) => /\.(md|markdown)$/i.test(ad) && (/^[0-9]/.test(ad) || metin.startsWith("---")) || numaraliMi(metin);
function kayitVarMi(dizin) {
  try {
    return readdirSync(dizin, { withFileTypes: true }).some((d) => {
      const yol = `${dizin}/${d.name}`;
      return d.isDirectory() ? kayitVarMi(yol) : KAYIT_UZANTISI.test(d.name) && numaraliMi(gevsekMetin(readFileSync(yol)));
    });
  } catch {
    return true;
  }
}
function okunmayanlar(dizin) {
  const sonuc = { dizinler: [], dosyalar: [] };
  let adlar;
  try {
    adlar = readdirSync(dizin).sort();
  } catch {
    return sonuc;
  }
  for (const ad of adlar) {
    try {
      const yol = `${dizin}/${ad}`;
      if (statSync(yol).isDirectory()) {
        if (!KAYIT_UZANTISI.test(ad)) sonuc.dizinler.push({ ad, kayitVar: kayitVarMi(yol) });
      } else if (/^[0-9]{4}(?![0-9])/.test(ad) && !(KAYIT_UZANTISI.test(ad) && kayitMi(ad, gevsekMetin(readFileSync(yol))))) sonuc.dosyalar.push(ad);
    } catch {
      if (!KAYIT_UZANTISI.test(ad)) sonuc.dosyalar.push(ad);
    }
  }
  return sonuc;
}
function dizinOku(dizin) {
  const sonuc = { kayitlar: [], okunamayan: [], profil: null };
  let adlar;
  try {
    adlar = readdirSync(dizin).sort();
  } catch {
    sonuc.okunamayan.push({ dosya: dizin, neden: "dizin okunamadı" });
    return sonuc;
  }
  const numaralar = /* @__PURE__ */ new Map();
  for (const ad of adlar) {
    const olmadi = (neden) => sonuc.okunamayan.push({ dosya: ad, neden });
    const profilMi = ad === "profil.json";
    if (!profilMi && !KAYIT_UZANTISI.test(ad)) continue;
    let ham;
    try {
      ham = readFileSync(`${dizin}/${ad}`);
    } catch {
      olmadi("dosya okunamadı");
      continue;
    }
    const metin = utf8Metni(ham);
    if (!profilMi && !kayitMi(ad, gevsekMetin(ham))) continue;
    if (metin === null) {
      olmadi("dosya UTF-8 değil");
      continue;
    }
    if (profilMi) {
      let profil = null;
      try {
        profil = JSON.parse(metin);
      } catch {
      }
      if (!nesneMi(profil)) olmadi("profil.json bir JSON nesnesi olmalı");
      else if (anahtarYineleniyorMu(metin, profil)) olmadi(YINELENEN_ANAHTAR);
      else sonuc.profil = profil;
      continue;
    }
    const s = kaydiOku(metin, ad);
    if (!s.tamam) olmadi(s.neden);
    else if (numaralar.has(s.kayit.no)) olmadi(`${s.kayit.no} numarası ${numaralar.get(s.kayit.no)} dosyasında da var: birine yeni numara verin`);
    else {
      numaralar.set(s.kayit.no, ad);
      sonuc.kayitlar.push(s.kayit);
    }
  }
  return sonuc;
}

// tools/uyum-proje/karsilastir.mjs
var ISTEK_BOYLARI = [12, 4, 1];
var YANIT_ESKI_GUN = 7;
var GUN_MS = 864e5;
var KAPI_SURESI_DK = 10;
var ESKI_DIZIN = "eski";
var KULLANIM = `Kullanım: node uyum-karsilastir.mjs [--dizin docs/hukuk] <biri> [--bulguda-dur]
  --istek              ajanın uyum_kontrol'e göndereceği çağrıları yazar
  --yanit <dosya>…     dönen yanıtlarla karşılaştırır (her yanıt ayrı JSON dosyası)
  --kapi <https adresi>  yanıtları kapıdan kendisi ister (CI; en çok ${KAPI_SURESI_DK} dakika); anahtar ${KAPI_ANAHTAR_DEGISKENI} ortam değişkeninden okunur
  --bulguda-dur        bulgu, okunamayan kayıt, eksik profil ya da alt dizinde kalmış kayıt varsa 3 ile çıkar; kayıt yoksa da 3
Çıkış kodu: 0 karşılaştırıldı ya da karşılaştırılacak kayıt yok, 2 karşılaştırılamadı, 3 yalnız --bulguda-dur ile.`;
var BAKILMAYAN = [
  "Kayıtlarda geçmeyen kurallar: profile yeni bir kural eklenmiş olabilir (ajan uyum_kontrol'ü kimliksiz çağırıp görür).",
  "Kaynak nöbeti yalnız kanun maddelerini okur; yönetmelik, tebliğ, Kurul kararı, içtihat ve ileri tarihli değişiklik görülmez.",
  "Projenin kodu ve kayıtların düz metni (seçilen yol, eldeki belge)."
];
var NOBET_NEDENLERI = { alinti_yok: "kuraldaki alıntı maddede bulunamadı", madde_yok: "madde bulunamadı", metin_degisti: "madde metni farklı" };
var KAYNAGI_DEGISTI = "kaynagi_degisti:";
var BAYAT_KURAL = "bayat_kural:";
var DUZELTILMEDI = "kural henüz düzeltilmedi";
var YENI_KAYIT = "yeni kayıt yazılır ve eskisi eski/ altına taşınır";
var PROFILE_BAK = "önce profil.json'un projenin bugünkü hâlini anlattığına bakın";
var OGUTLER = {
  yeni_surum: `Sürümü artan kural: bugünkü metnini okuyun; karar aynı kalıyorsa kayıtta surum, katalog ve tarih güncellenir, değişiyorsa ${YENI_KAYIT}.`,
  buyuk_surum: `Kayıttaki sürümü büyük kural: kapı eski olabilir ya da sürüm yanlış yazılmıştır; kuralın bugünkü metnini okuyun, karar aynı kalıyorsa kayda yanıttaki surum ve katalog yazılır, tarih güncellenir, değişiyorsa ${YENI_KAYIT}.`,
  varsayim_degisti: `Değişen varsayım: ${PROFILE_BAK} (eksik alana projenin bugünkü değeri yazılır, kayıttaki eski değer değil); karar bugünkü değerle de geçerliyse kayıtta varsayim ve tarih güncellenir, değilse ${YENI_KAYIT}.`,
  artik_donmuyor: `Artık dönmeyen kural: ${PROFILE_BAK}, yanlışsa düzeltip yeniden sorun; profil doğruysa ve karar kurala bağlı değilse kural kayıttaki kurallar listesinden çıkarılır, bağlıysa ${YENI_KAYIT}.`,
  kaynagi_degisti: "Kaynağı değişen kural: maddeyi kaynağından okuyup kararı gözden geçirin; kural kapıda düzeltilene kadar bu bulgu sürer.",
  bayat_kural: "Doğrulaması eskiyen kural: maddeyi kaynağından okuyup kararı gözden geçirin; kural kapıda yeniden doğrulanana kadar bu bulgu sürer.",
  gorulemedi: "Görülemeyen kural: aynı kaldığı söylenemez, uyum_kontrol'e yeniden sorun.",
  sure_yetmedi: "Süre yetmeyen kural: aynı kaldığı söylenemez, betiği yeniden çalıştırın; yine yetmezse yanıtları ajan --istek ve --yanit ile alır.",
  nobet_guncel_degil: "Kaynak nöbeti: nöbet kapıda çalışır, projede yapılacak bir şey yoktur; yenilenene kadar bu bulgu sürer."
};
var nesneMi2 = (d) => d !== null && typeof d === "object" && !Array.isArray(d);
var uyar = (desen, d) => typeof d === "string" && desen.test(d);
var tarihMi = (d) => uyar(/^\d{4}-\d{2}-\d{2}$/, d) && (/* @__PURE__ */ new Date(`${d}T00:00:00Z`)).toJSON()?.startsWith(d) === true;
var ZAMAN = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/;
var BILINMIYOR = "bilinmiyor";
function ayniMi(a = BILINMIYOR, b = BILINMIYOR) {
  if (Array.isArray(a) && Array.isArray(b)) return a.every((x) => b.includes(x)) && b.every((x) => a.includes(x));
  return JSON.stringify(a) === JSON.stringify(b);
}
var ayniProfilMi = (a, b) => Object.keys({ ...a, ...b }).every((alan) => ayniMi(a[alan], b[alan]));
var parcala = (liste, boy) => Array.from({ length: Math.ceil(liste.length / boy) }, (_, i) => liste.slice(i * boy, (i + 1) * boy));
var kimlikleri = (kayitlar) => [...new Set(kayitlar.flatMap((k) => k.kurallar.map((r) => r.kimlik)))].sort();
function yanitiCoz(zarf) {
  const s = zarf.sonuclar[0];
  const kayitli = [s.yukumlulukler, s.kosullu, s.yukumlulukler_ozeti, s.kosullu_ozeti].flatMap((liste) => liste ?? []);
  const gruplar = [s.yukumlulukler_gruplari, s.kosullu_gruplari].flatMap((liste) => liste ?? []);
  const surumler = new Map(kayitli.filter((r) => Number.isInteger(r.surum)).map((r) => [r.kimlik, r.surum]));
  const donen = /* @__PURE__ */ new Set([...kayitli.map((r) => r.kimlik), ...gruplar.flatMap((g) => g.kimlikler)]);
  const istenen = zarf.sorgu?.kimlikler ?? [];
  const gorunmeyen = istenen.filter((kimlik) => !donen.has(kimlik));
  const gizliVar = gruplar.some((g) => g.sayi > g.kimlikler.length);
  const yokSayilan = zarf.uyari.includes("filtre_yok_sayildi") && gorunmeyen.length === 1 ? gorunmeyen[0] : null;
  return { surumler, istenen, donmuyor: (kimlik) => !donen.has(kimlik) && (!gizliVar || kimlik === yokSayilan) };
}
function bugunku(kimlik, cozulenler) {
  const surumler = cozulenler.flatMap((y) => y.surumler.get(kimlik) ?? []);
  if (surumler.length > 0) return Math.max(...surumler);
  return cozulenler.some((y) => y.donmuyor(kimlik)) ? null : void 0;
}
function istekleriKur(kayitlar, profil, yanitlar = []) {
  const cozulenler = yanitlar.map(yanitiCoz);
  const boyaGore = new Map(ISTEK_BOYLARI.map((boy) => [boy, []]));
  for (const kimlik of kimlikleri(kayitlar)) {
    if (bugunku(kimlik, cozulenler) !== void 0) continue;
    const sorulan = Math.min(...cozulenler.filter((y) => y.istenen.includes(kimlik)).map((y) => y.istenen.length));
    boyaGore.get(ISTEK_BOYLARI.find((boy) => boy < sorulan))?.push(kimlik);
  }
  return [...boyaGore].flatMap(([boy, liste]) => parcala(liste, boy)).map((kimlikler) => ({ profil, kimlikler }));
}
function surumBulgusu(kayitli, bugun) {
  if (bugun === void 0) return { durum: "gorulemedi", ayrinti: "bugünkü sürümü görünmüyor: yanıtlarda yok ya da yalnız alan grubunda sayılmış" };
  if (bugun === null) return { durum: "artik_donmuyor", ayrinti: "bugünkü profille dönmüyor: profil değişmiş ya da kural kaldırılmış olabilir" };
  if (bugun > kayitli) return { durum: "yeni_surum", ayrinti: `kayıtta sürüm ${kayitli}, bugün ${bugun}` };
  if (bugun < kayitli) return { durum: "gorulemedi", ayrinti: `kayıtta sürüm ${kayitli}, yanıtta ${bugun}`, ogut: "buyuk_surum" };
  return null;
}
var SURE_YETMEDI = { durum: "gorulemedi", ayrinti: `${KAPI_SURESI_DK} dakikalık süre dolduğu için sorulamadı`, ogut: "sure_yetmedi" };
function kaynagiDegisenler(yanitlar) {
  const degisen = /* @__PURE__ */ new Map();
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
var bayatKurallar = (yanitlar) => new Set(yanitlar.flatMap((zarf) => zarf.uyari).flatMap((u) => u.startsWith(BAYAT_KURAL) ? [u.slice(BAYAT_KURAL.length)] : []));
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
  const tarihler = nobetler.map((n) => tarihMi(n?.son_denetim) ? n.son_denetim : null);
  return { bulgular, son_denetim: tarihler.length === 0 || tarihler.includes(null) ? null : tarihler.sort()[0] };
}
function karsilastir(kayitlar, profil, yanitlar, { sureDoldu = false } = {}) {
  const { bulgular, son_denetim } = bulgulariBul(kayitlar, profil, yanitlar, sureDoldu);
  return { bulgular: bulgular.map(({ no, kimlik, durum, ayrinti }) => ({ no, kimlik, durum, ayrinti })), son_denetim };
}
function yanitinNedeni(zarf, profil, simdi) {
  const s = zarf?.sonuclar?.[0];
  const listeler = [zarf?.uyari, s?.yukumlulukler, s?.kosullu];
  if (s?.tip !== "uyum" || !nesneMi2(s.profil) || !listeler.every(Array.isArray)) return "uyum_kontrol yanıtı değil";
  if (zarf.sorgu?.alanlar !== void 0) return "alanlar süzgeciyle alınmış: süzgecin dışındaki kurallar görünmez, süzgeçsiz yeniden çağırın";
  if (!uyar(/^[0-9a-f]{12}$/, s.katalog_surumu)) return "katalog sürümü okunamıyor: yeniden çağırın";
  const yas = uyar(ZAMAN, zarf.olcum_zamani) ? simdi - Date.parse(zarf.olcum_zamani) : NaN;
  if (!(yas >= -GUN_MS && yas <= YANIT_ESKI_GUN * GUN_MS)) return `tarihi ${YANIT_ESKI_GUN} günden eski, gelecekte ya da okunamıyor: yeniden çağırın`;
  if (profil !== null && !ayniProfilMi(profil, s.profil)) return "profil.json'un bugünkü içeriğiyle alınmamış: aynı profille yeniden çağırın";
  return null;
}
var katalogu = (zarf) => zarf.sonuclar[0].katalog_surumu;
var FARKLI_KATALOG = "yanıtlar farklı katalog sürümlerinden: hepsini yeniden alın";
var DurduranSorun = class extends Error {
};
function dosyadanOku(yollar, profil, simdi) {
  const yanitlar = yollar.map((yol) => {
    let ham;
    try {
      ham = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync2(yol)));
    } catch {
      throw new DurduranSorun(`${yol}: okunamadı (UTF-8 yazılmış JSON olmalı)`);
    }
    const zarf = zarfCoz(ham);
    const neden = yanitinNedeni(zarf, profil, simdi);
    if (neden !== null) throw new DurduranSorun(`${yol}: ${neden}`);
    return zarf;
  });
  if (new Set(yanitlar.map(katalogu)).size > 1) throw new DurduranSorun(FARKLI_KATALOG);
  if (yanitlar.some((z) => !ayniProfilMi(yanitlar[0].sonuclar[0].profil, z.sonuclar[0].profil))) throw new DurduranSorun("yanıtlar farklı profillerle alınmış: hepsini aynı profille yeniden alın");
  return yanitlar;
}
async function kapidanAl(kayitlar, profil, { adres, ortam, getir, saat }) {
  const yanitlar = [];
  let istekler = istekleriKur(kayitlar, profil);
  if (istekler.length === 0) return { yanitlar, sureDoldu: false };
  const kapi = kapiKur({ adres, anahtar: ortam[KAPI_ANAHTAR_DEGISKENI], getir, saat, bitis: saat.simdi() + KAPI_SURESI_DK * 6e4 });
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
      if (JSON.stringify(zarf.sorgu?.kimlikler) !== JSON.stringify(istek.kimlikler)) throw new DurduranSorun("kapının yanıtı istenen kurallara ait değil");
      if (yanitlar.length > 0 && katalogu(yanitlar[0]) !== katalogu(zarf)) throw new DurduranSorun(FARKLI_KATALOG);
      yanitlar.push(zarf);
    }
    istekler = istekleriKur(kayitlar, profil, yanitlar);
  }
  return { yanitlar, sureDoldu: false };
}
var KAYIT_BASI = `Kaydın başı (her satır «anahtar: JSON değeri»):
---
no: "0001"
tarih: "YYYY-AA-GG"
varsayim: {"<profil alanı>": <değer>}
kurallar: [{"kimlik": "<kural kimliği>", "surum": <yanıttaki sürüm>}]
katalog: "<yanıttaki katalog_surumu>"
---`.split("\n");
var kayitYok = (dizin) => [
  `${dizin}: karar kaydı yok, hiçbir şey karşılaştırılmadı. Bu, projede yapılacak bir iş olmadığı anlamına gelmez.`,
  `Hukuku ilgilendiren bir karar verirken ajan uyum_kontrol'ü projenin profiliyle çağırır, profili ${dizin}/profil.json'a, kararı ${dizin}/0001-<konu>.md dosyasına yazar. Depo herkese açıksa kaydın yerini önce kullanıcıya sorar.`,
  ...KAYIT_BASI
];
function profilYok(dizin, okunamayan) {
  const neden = okunamayan.find((o) => o.dosya === "profil.json")?.neden;
  return `${dizin}/profil.json ${neden === void 0 ? "yok" : `okunamadı (${neden})`}: varsayımlar karşılaştırılmadı. Ajan, uyum_kontrol'e en son verdiği profili bu dosyaya yazmalı.`;
}
var okunamayanSatirlari = (okunamayan) => okunamayan.length === 0 ? [] : ["", `Okunamayan: ${okunamayan.length}`, ...okunamayan.map((o) => `- ${o.dosya}: ${o.neden}`)];
var kayitliAltDizinler = ({ dizinler }) => dizinler.filter((d) => d.kayitVar && d.ad !== ESKI_DIZIN);
function okunmayanSatirlari(okunmayan, dizin) {
  const { dizinler, dosyalar } = okunmayan;
  const obur = dizinler.filter((d) => !d.kayitVar && d.ad !== ESKI_DIZIN);
  return [
    ...dizinler.some((d) => d.ad === ESKI_DIZIN) ? [`- ${ESKI_DIZIN}/: yerine yenisi yazılan kayıtlar.`] : [],
    ...kayitliAltDizinler(okunmayan).map((d) => `- ${d.ad}/: alt dizin okunmaz, içinde kayıt var ya da dizin açılamadı; kayıtları ${dizin} altına taşıyın.`),
    ...obur.length === 0 ? [] : [`- Okunmayan alt dizin: ${obur.map((d) => `${d.ad}/`).join(", ")}.`],
    ...dosyalar.length === 0 ? [] : [`- Kayıt sayılmayan dosya: ${dosyalar.join(", ")} (kayıt dosyasının adı .md ile biter).`]
  ];
}
var istekSatirlari = (istekler, dizin) => [
  ...istekler.map((i, n) => `${n + 1}. kimlikler: ${JSON.stringify(i.kimlikler)}`),
  `Her çağrıda profil: ${dizin}/profil.json dosyasının içeriği, olduğu gibi. alanlar süzgeci verilmez.`
];
function denetimSatiri(sonDenetim, soruldu, simdi) {
  if (!soruldu) return "Son kaynak denetimi: sorulmadı (kayıtlarda kural yok).";
  if (sonDenetim === null) return "Son kaynak denetimi: bilinmiyor.";
  const gun = Math.max(0, Math.floor((simdi - Date.parse(sonDenetim)) / GUN_MS));
  return `Son kaynak denetimi: ${sonDenetim} (${gun === 0 ? "bugün" : `${gun} gün önce`})`;
}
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
    `Bakılan: ${kayitlar.length} kayıt, ${kimlikler.length} kural, ${varsayimSayisi} varsayım.${yanitTarihi === void 0 ? "" : ` Yanıt tarihi ${yanitTarihi}, katalog ${katalogu(yanitlar[0])}.`}`,
    "",
    `Bulgu: ${bulgular.length}`,
    ...bulgular.map((b) => `- ${b.no === null ? "" : `Kayıt ${b.no}: `}${b.kimlik === null ? "" : `${b.kimlik}: `}${b.ayrinti}`),
    ...sonucCumlesi(bulgular, kimlikler.length, varsayimSayisi),
    ...ogutSatirlari(bulgular)
  ];
  if (kalan.length > 0) satirlar.push("", "Görünmeyen kurallar için uyum_kontrol'ü yeniden çağırın, yeni yanıtları öncekilerle birlikte verin:", ...istekSatirlari(kalan, dizin));
  satirlar.push("", denetimSatiri(son_denetim, yanitlar.length > 0 || sureDoldu, simdi), ...okunamayanSatirlari(okunamayan), "", "Bakılmayan:");
  if (profil === null) satirlar.push(`- ${profilYok(dizin, okunamayan)}`);
  satirlar.push(...okunmayanSatirlari(okunmayan, dizin));
  if (kuralsiz.length > 0) satirlar.push(`- Kuralı olmayan kayıt: ${kuralsiz.join(", ")}. Dayandığı madde karşılaştırılmadı.`);
  satirlar.push(...BAKILMAYAN.map((b) => `- ${b}`), "Bu çıktı hukuki görüş değildir. Kurallar ajan incelemelidir, hukukçu onayı yok.");
  return { satirlar, durdur: bulgular.length > 0 || okunamayan.length > 0 || profil === null || kayitliAltDizinler(okunmayan).length > 0 };
}
function secenekler(argumanlar) {
  const s = { dizin: "docs/hukuk", kip: null, yanitlar: [], adres: null, bulgudaDur: false };
  const kipSec = (kip) => s.kip === null || s.kip === kip ? (s.kip = kip, true) : false;
  const deger = (i) => argumanlar[i] === void 0 || argumanlar[i].startsWith("--") ? null : argumanlar[i];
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
var metne = (satirlar) => satirlar.map((s) => s.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "?")).join("\n");
async function calistir(argumanlar, { ortam, getir, saat = gercekSaat, yaz, hataYaz }) {
  const s = secenekler(argumanlar);
  if (s === null) return hataYaz(KULLANIM), 2;
  const { dizin } = s;
  const { kayitlar, okunamayan, profil } = dizinOku(dizin);
  const okunmayan = okunmayanlar(dizin);
  if (okunamayan.some((o) => o.dosya === dizin)) return hataYaz(metne([`${dizin}: dizin okunamadı.`])), yaz(metne(kayitYok(dizin))), 2;
  if (kayitlar.length === 0 && okunamayan.length === 0) {
    const bakilmayan = okunmayanSatirlari(okunmayan, dizin);
    yaz(metne([...kayitYok(dizin), ...bakilmayan.length === 0 ? [] : ["", "Bakılmayan:", ...bakilmayan]]));
    return s.bulgudaDur ? 3 : 0;
  }
  if (s.kip === "istek") {
    const istekler = istekleriKur(kayitlar, profil);
    const bakilmayan = okunmayanSatirlari(okunmayan, dizin);
    yaz(
      metne([
        ...profil === null ? [profilYok(dizin, okunamayan)] : [],
        ...istekler.length === 0 ? ["Kayıtlarda kural yok: uyum_kontrol çağrısı gerekmez."] : [`uyum_kontrol'ü ${istekler.length} kez çağırın:`, ...istekSatirlari(istekler, dizin), "Her yanıtı olduğu gibi ayrı bir JSON dosyasına yazın (içinde profil vardır, depoya eklemeyin), sonra dosyaları --yanit ile verin."],
        ...okunamayanSatirlari(okunamayan),
        ...bakilmayan.length === 0 ? [] : ["", "Bakılmayan:", ...bakilmayan]
      ])
    );
    return 0;
  }
  try {
    if (s.kip === "kapi" && profil === null) throw new DurduranSorun(profilYok(dizin, okunamayan));
    const { yanitlar, sureDoldu } = s.kip === "kapi" ? await kapidanAl(kayitlar, profil, { adres: s.adres, ortam, getir, saat }) : { yanitlar: dosyadanOku(s.yanitlar, profil, saat.simdi()), sureDoldu: false };
    const { satirlar, durdur } = rapor({ dizin, kayitlar, okunamayan, okunmayan, profil, yanitlar, sureDoldu, simdi: saat.simdi() });
    yaz(metne(satirlar));
    return s.bulgudaDur && durdur ? 3 : 0;
  } catch (hata) {
    const neden = hata instanceof DurduranSorun || hata instanceof KapiHatasi ? hata.message : `beklenmeyen hata (${hata?.name})`;
    hataYaz(metne([neden, "Karar kayıtları için karşılaştırma yapılmadı.", ...okunamayanSatirlari(okunamayan)]));
    return 2;
  }
}
if (process.argv[1] !== void 0 && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = await calistir(process.argv.slice(2), { ortam: process.env, yaz: (s) => console.log(s), hataYaz: (s) => console.error(s) });
}
export {
  calistir,
  istekleriKur,
  karsilastir
};
