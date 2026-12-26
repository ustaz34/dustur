// Kapıya giden tek yol (`uyum-karsilastir.mjs --kapi <adres>`): MCP'nin akışlı HTTP taşıması, bağımlılıksız. Yalnız `uyum_kontrol` çağırır.
// Anahtar yalnız çağırandan (ortam değişkeni) gelir ve yalnız `Authorization` başlığına yazılır. Hata iletileri sabittir: adresi, anahtarı, yanıt gövdesini ve alttaki hatayı taşımaz.

export const KAPI_ANAHTAR_DEGISKENI = "HUKUK_MCP_TOKEN";
export const KAPI_ARALIK_MS = 3500;
const SURE_MS = 60_000;
const YANIT_AZAMI_BAYT = 1024 * 1024; // uyum_kontrol yanıtı 24 KiB'ı hedefler
const PROTOKOL = "2025-06-18";

const NEDENLER = {
  kapi_adresi_gecersiz: "--kapi adresi https:// ile başlamalı; kullanıcı bilgisi, sorgu ve parça taşımamalı",
  kapi_anahtari_yok: `${KAPI_ANAHTAR_DEGISKENI} ortam değişkeni boş ya da anahtar biçiminde değil; istek gönderilmedi`,
  kapi_yetkisiz: "kapı anahtarı kabul etmedi",
  kapi_yonlendirme: "adres başka bir adrese yönlendiriyor; izlenmedi (anahtar başka adrese gönderilmez)",
  kapi_http_hatasi: "kapı isteği geri çevirdi: ",
  kapi_baglanti_hatasi: `kapıya bağlanılamadı ya da yanıt ${SURE_MS / 1000} saniyede gelmedi`,
  kapi_arac_hatasi: "uyum_kontrol isteği reddetti; profil.json aracın girdisine uymuyor olabilir (ajan aynı profille uyum_kontrol'ü çağırıp nedenini görebilir)",
  kapi_yanit_bicimi: "kapının yanıtı okunamadı",
  kapi_yanit_buyuk: "kapının yanıtı 1 MiB'ı aşıyor; okunmadı",
  kapi_suresi_doldu: "toplam süre doldu",
};

export class KapiHatasi extends Error {
  constructor(kod, ek = "") {
    super(NEDENLER[kod] + ek);
    this.name = "KapiHatasi";
    this.kod = kod;
  }
}

export const gercekSaat = { simdi: () => Date.now(), bekle: (ms) => new Promise((coz) => setTimeout(coz, ms)) };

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

/** Araç sonucundaki zarf: `structuredContent`, yoksa ilk metin parçası. Zarfın kendisi ve yalnız içerik dizisi de kabul edilir (ajan yanıtı dosyaya böyle de yazar). Okunamazsa null. */
export function zarfCoz(sonuc) {
  if (sonuc?.structuredContent) return sonuc.structuredContent;
  const icerik = Array.isArray(sonuc) ? sonuc : sonuc?.content;
  if (!Array.isArray(icerik)) return sonuc ?? null;
  try {
    return JSON.parse(icerik.find((p) => p?.type === "text").text);
  } catch {
    return null;
  }
}

/** Gövdedeki JSON metinleri: düz yanıtta bütünü, akışta (SSE) olayların `data` alanları. Akış açık kalabilir: çağıran aradığını bulunca durur, bağlantı bırakılır. */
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

/** JSON-RPC yanıtı (`id`si eşleşen ileti). Gövde okunurken kopan bağlantı olduğu gibi fırlar. */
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

/** Okunmayacak gövdeyi bırakır: açık kalan bağlantı süreci bekletmesin. */
const birak = (yanit) => void yanit.body?.cancel().catch(() => {});

/**
 * → `{ sor({ profil, kimlikler }): Promise<zarf> }`; her hata `KapiHatasi`dir. Adres ve anahtar istek gönderilmeden denetlenir.
 * İki araç çağrısı arasında, öncekinin bitişinden sayılan en az 3,5 sn vardır. `bitis` (ms): o andan sonra istek çıkmaz, süren istek kesilir; ikisi de `kapi_suresi_doldu` verir.
 */
export function kapiKur({ adres, anahtar, getir = fetch, saat = gercekSaat, bitis = Infinity }) {
  const url = kapiAdresi(adres);
  const belirtec = (anahtar ?? "").trim();
  if (!/^[\x21-\x7e]+$/.test(belirtec)) throw new KapiHatasi("kapi_anahtari_yok");
  let oturum = null; // el sıkışmadan sonra her isteğe eklenen başlıklar
  let sonId = 0;
  let sonBitis = null;

  /** `bekleme`den sonra kalan süre; kalmadıysa fırlatır. */
  function kalanSure(bekleme = 0) {
    const kalan = bitis - saat.simdi() - bekleme;
    if (kalan <= 0) throw new KapiHatasi("kapi_suresi_doldu");
    return kalan;
  }
  // zamanlayıcı saatten bir iki ms önce dolabilir: son saniyedeki kopma toplam süreye sayılır
  const kopma = () => new KapiHatasi(saat.simdi() >= bitis - 1000 ? "kapi_suresi_doldu" : "kapi_baglanti_hatasi");

  async function gonder(ileti) {
    const sure = Math.min(SURE_MS, kalanSure());
    let yanit;
    try {
      yanit = await getir(url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(sure),
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${belirtec}`, ...oturum },
        body: JSON.stringify({ jsonrpc: "2.0", ...ileti }),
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
        oturum = { "mcp-protocol-version": String(sonuc.protocolVersion ?? PROTOKOL), ...(kimlik === null ? {} : { "mcp-session-id": kimlik }) };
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
    },
  };
}
