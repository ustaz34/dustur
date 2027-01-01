// Yayından sonra duman sınaması: canlı kapıya sekiz araç çağrısı, her birinin beklenen sözü denetlenir.
//
//   KAPI_URL=<kapının MCP adresi> HUKUK_MCP_TOKEN=<anahtar> node tools/yayin/duman.mjs
//
// Çıkış: 0 hepsi geçti; 1 en az biri düştü; 2 ayar eksik ya da geçersiz.
//
// GİZLİLİK: adres ve anahtar yalnız ortam değişkeninden okunur ve hiçbir çıktıya girmez. Hata iletisi (fetch'inki adresi taşır) ve sunucudan gelen serbest metin yazdırılmaz; yalnız bu dosyadaki
// sabit sözler ile biçimi denetlenmiş `durum` / `sebep` kodları yazılır. Her satır ayrıca yazılmadan önce taranır.
//
// İstemci eski protokol yolunu kullanır (initialize → tools/call), bağımlılığı yoktur. TLS doğrulaması açıktır; şifresiz adres yalnız bu makine (localhost) için kabul edilir.

import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export const SURE_AZAMI_MS = 30_000;
/** Yayından hemen sonra ilk çağrı eski sürüme düşebilir: bir kez, bu kadar bekleyip yinelenir. */
const YINELEME_BEKLEMESI_MS = 5_000;
const YANIT_AZAMI_BAYT = 5 * 1024 * 1024;
const PROTOKOL = "2025-03-26";

/**
 * Sekiz çağrı ve beklentileri. `durumlar`: kabul edilen zarf durumları. `gecmeli`: yanıtta geçmesi gereken söz (büyük/küçük harf ayrılmaz). `yer`: `icerik` yalnız `sonuclar` ve `belgeler`de
 * arar (girdinin yankısı ya da not, boş yanıtı geçirmesin); `zarf` girdi yankısı dışındaki her yerde.
 * Girdilerde kişi adı yoktur: arşivdeki norm denetimi kararı (docs/yayin-notlari.md'de arşivden okunduğu yazılı) ve izin kaydında geçen KVKK Kurul kararı (docs/izinler/kvkk-2026-12-20.md).
 */
export const CAGRILAR = [
  { arac: "kaynak_saglik", girdi: {}, durumlar: ["sonuc_var", "sonuc_yok"], yer: "zarf", gecmeli: "kanarya" },
  { arac: "mevzuat_getir", girdi: { mevzuat_no: "6098", madde: "344" }, durumlar: ["sonuc_var"], yer: "icerik", gecmeli: "kira bedeli" },
  { arac: "mevzuat_ara", girdi: { ifade: "mesafeli sözleşmede cayma hakkı" }, durumlar: ["sonuc_var"], yer: "icerik", gecmeli: "6502" },
  { arac: "karar_getir", girdi: { tr_uri: "tr://aym/norm/2019-85", depth: "skeleton" }, durumlar: ["sonuc_var"], yer: "icerik", gecmeli: "2019/85" },
  { arac: "kunye_dogrula", girdi: { metin: "6098 sayılı Kanun'un 344. maddesi" }, durumlar: ["sonuc_var"], yer: "icerik", gecmeli: '"var":true' },
  { arac: "hesapla", girdi: { sure: "cayma", baslangic: "2027-01-04" }, durumlar: ["sonuc_var"], yer: "icerik", gecmeli: '"en_erken":{"tarih":"2027-01-' },
  { arac: "uyum_kontrol", girdi: { profil: {}, kimlikler: ["kvkk.veri_ihlali.bildirim_en_kisa_surede"] }, durumlar: ["sonuc_var"], yer: "icerik", gecmeli: "kvkk.veri_ihlali.bildirim_en_kisa_surede" },
  { arac: "kurum_karari_getir", girdi: { kurum: "kvkk", karar_id: "2024/2196" }, durumlar: ["sonuc_var"], yer: "icerik", gecmeli: "2024/2196" },
];

/** Bizim sabit iletimizi taşıyan hata; başka her hata adres taşıyabileceğinden yazdırılmaz. */
class DumanHatasi extends Error {}

const kod = (s) => (typeof s === "string" && /^[a-z0-9_]{1,40}$/.test(s) ? s : "?");
const kucuk = (s) => s.toLocaleLowerCase("tr");

/** Adresi denetler; geçersizse `null`. Kök adrese `/mcp` eklenir. */
function adresCoz(ham) {
  try {
    const u = new URL(ham);
    const yerel = u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]";
    if (u.protocol !== "https:" && !(u.protocol === "http:" && yerel)) return null;
    if (u.pathname === "/") u.pathname = "/mcp";
    return u;
  } catch {
    return null;
  }
}

/** Yanıttan istenen kimlikli JSON-RPC iletisini okur. SSE akışı açık kalabilir: ileti gelince bırakılır. */
async function iletiOku(yanit, kimlik) {
  const akis = (yanit.headers.get("content-type") ?? "").includes("text/event-stream");
  const cozucu = new TextDecoder();
  let metin = "";
  let boy = 0;
  const bul = (govde) => {
    try {
      const n = JSON.parse(govde);
      return (Array.isArray(n) ? n : [n]).find((m) => m?.id === kimlik);
    } catch {
      return undefined;
    }
  };
  for await (const parca of yanit.body ?? []) {
    boy += parca.length;
    if (boy > YANIT_AZAMI_BAYT) throw new DumanHatasi("yanıt çok büyük");
    metin += cozucu.decode(parca, { stream: true });
    if (!akis) continue;
    const olaylar = metin.split(/\r?\n\r?\n/);
    metin = olaylar.pop();
    for (const olay of olaylar) {
      const veri = olay
        .split(/\r?\n/)
        .filter((s) => s.startsWith("data:"))
        .map((s) => s.slice(5).replace(/^ /, ""))
        .join("\n");
      const m = bul(veri);
      if (m !== undefined) return m;
    }
  }
  const m = akis ? undefined : bul(metin);
  if (m === undefined) throw new DumanHatasi("yanıtta beklenen JSON-RPC iletisi yok");
  return m;
}

function istemciKur(adres, anahtar) {
  let oturum = null;
  let kimlik = 0;

  const basliklar = () => ({
    accept: "application/json, text/event-stream",
    "content-type": "application/json",
    authorization: `Bearer ${anahtar}`,
    "user-agent": "duman.mjs",
    ...(oturum === null ? {} : { "mcp-session-id": oturum, "mcp-protocol-version": PROTOKOL }),
  });

  async function gonder(govde, sinyal) {
    // Yönlendirme izlenmez: anahtar başka adrese gitmesin.
    const yanit = await fetch(adres, { method: "POST", headers: basliklar(), body: JSON.stringify(govde), redirect: "manual", signal: sinyal });
    if (!yanit.ok) {
      await yanit.body?.cancel().catch(() => {});
      throw new DumanHatasi(`HTTP ${yanit.status}`);
    }
    return yanit;
  }

  async function rpc(method, params, sinyal) {
    const id = ++kimlik;
    const yanit = await gonder({ jsonrpc: "2.0", id, method, params }, sinyal);
    const ileti = await iletiOku(yanit, id);
    if (ileti.error !== undefined) throw new DumanHatasi(`JSON-RPC hatası ${Number(ileti.error?.code) || "?"}`);
    return { yanit, sonuc: ileti.result };
  }

  return {
    async cagir(arac, girdi, sinyal) {
      if (oturum === null) {
        const { yanit } = await rpc("initialize", { protocolVersion: PROTOKOL, capabilities: {}, clientInfo: { name: "duman.mjs", version: "1" } }, sinyal);
        oturum = yanit.headers.get("mcp-session-id");
        const bildirim = await gonder({ jsonrpc: "2.0", method: "notifications/initialized" }, sinyal);
        await bildirim.body?.cancel().catch(() => {});
      }
      return (await rpc("tools/call", { name: arac, arguments: girdi }, sinyal)).sonuc;
    },
    /** Oturumu bırakır (en iyi çaba). */
    async kapat() {
      if (oturum === null) return;
      const basligi = basliklar();
      oturum = null;
      await fetch(adres, { method: "DELETE", headers: basligi, redirect: "manual", signal: AbortSignal.timeout(5_000) })
        .then((y) => y.body?.cancel())
        .catch(() => {});
    },
  };
}

/** Yanıtı beklentiyle karşılaştırır; uyuyorsa `null`, uymuyorsa neden. */
function degerlendir(cagri, sonuc) {
  if (sonuc?.isError === true) return "araç hata döndü";
  const zarf = sonuc?.structuredContent;
  if (zarf === null || typeof zarf !== "object") return "yanıtta zarf yok";
  if (!cagri.durumlar.includes(zarf.durum)) return `durum=${kod(zarf.durum)}${zarf.sebep ? `, sebep=${kod(zarf.sebep)}` : ""}`;
  const { sorgu: _yanki, ...gerisi } = zarf;
  const aranan = JSON.stringify(cagri.yer === "zarf" ? gerisi : [zarf.sonuclar, zarf.belgeler]);
  return kucuk(aranan).includes(kucuk(cagri.gecmeli)) ? null : `beklenen söz yok: ${cagri.gecmeli}`;
}

async function dene(istemci, cagri, sureMs) {
  const sinyal = AbortSignal.timeout(sureMs);
  try {
    return degerlendir(cagri, await istemci.cagir(cagri.arac, cagri.girdi, sinyal));
  } catch (h) {
    if (sinyal.aborted) return `süre aşıldı (${sureMs} ms)`;
    return h instanceof DumanHatasi ? h.message : "bağlantı kurulamadı ya da yanıt yarıda kaldı";
  }
}

/**
 * Sekiz çağrıyı sırayla koşar; çağrı başına bir satır, sonda `geçen/toplam`. Dönen değer çıkış kodudur.
 *
 * @param {{ adres?: string, anahtar?: string, yaz?: (satir: string) => void, sureMs?: number, bekleMs?: number }} secenek
 */
export async function dumanKos({ adres: ham, anahtar, yaz = console.log, sureMs = SURE_AZAMI_MS, bekleMs = YINELEME_BEKLEMESI_MS }) {
  if (!ham || !anahtar) {
    yaz("ayar eksik: KAPI_URL ve HUKUK_MCP_TOKEN ortam değişkenleri gerekir");
    return 2;
  }
  const adres = adresCoz(ham);
  if (adres === null) {
    yaz("KAPI_URL geçersiz: https ile başlayan MCP adresi olmalı");
    return 2;
  }
  // Başlığa konamayacak anahtarda `fetch`in hata iletisi değeri taşır: istek kurulmadan reddedilir.
  if (!/^[\x21-\x7e]+$/.test(anahtar)) {
    yaz("HUKUK_MCP_TOKEN geçersiz: boşluk, satır sonu ya da ASCII dışı karakter taşıyor");
    return 2;
  }
  const gizliler = [anahtar, ham, adres.href, adres.host, adres.hostname];
  const satir = (s) => yaz(gizliler.reduce((m, g) => m.split(g).join("***"), s));

  const istemci = istemciKur(adres, anahtar);
  let gecen = 0;
  for (const [i, cagri] of CAGRILAR.entries()) {
    let basladi = Date.now();
    let neden = await dene(istemci, cagri, sureMs);
    let ek = "";
    if (i === 0 && neden !== null) {
      await istemci.kapat();
      await new Promise((r) => setTimeout(r, bekleMs));
      basladi = Date.now();
      neden = await dene(istemci, cagri, sureMs);
      ek = ", ikinci denemede";
    }
    const sure = `(${Date.now() - basladi} ms${ek})`;
    if (neden === null) gecen += 1;
    satir(neden === null ? `GEÇTİ ${i + 1}/${CAGRILAR.length} ${cagri.arac} ${sure}` : `DÜŞTÜ ${i + 1}/${CAGRILAR.length} ${cagri.arac} ${sure}: ${neden}`);
  }
  await istemci.kapat();
  satir(`${gecen}/${CAGRILAR.length}`);
  return gecen === CAGRILAR.length ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  dumanKos({ adres: process.env.KAPI_URL, anahtar: process.env.HUKUK_MCP_TOKEN }).then(
    (k) => {
      process.exitCode = k;
    },
    () => {
      console.log("duman sınaması beklenmeyen bir hatayla durdu");
      process.exitCode = 1;
    },
  );
}
