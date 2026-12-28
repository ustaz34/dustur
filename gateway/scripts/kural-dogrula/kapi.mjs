// kural-dogrula: YEDEK kaynak = yayındaki kapı (spec §5.6, adım 2: "tohumda yoksa kapıya geliştirme anahtarıyla tek tek `mevzuat_getir`").
// Kaynak sitelere (mevzuat.gov.tr, Resmî Gazete, Bedesten) bu makineden GİDİLMEZ; yalnız kapıya MCP (Streamable HTTP) ile bağlanılır, kapı kendi bekçi kurallarını uygular.
//
// Kurallar:
//   - Anahtar YALNIZ ortam değişkeninden (`HUKUK_MCP_TOKEN`) gelir ve yalnız `Authorization: Bearer` başlığına yazılır; komut satırına, günlüğe, hata iletisine girmez.
//   - Adres `https:` olmalıdır (yalnız döngü adresi/localhost için `http:` serbesttir: yerel sahte sunucu), kullanıcı bilgisi/sorgu/parça taşıyamaz
//     (anahtar adrese gizlenemesin, düz metin ağa çıkmasın).
//   - Araç ÇAĞRILARI arasında en az 3,5 sn (`KAPI_ARALIK_MS`), bir çalışmada en çok 50 çağrı (`KAPI_CAGRI_AZAMI`); sınır dolunca çağrı YAPILMAZ.
//     (Bağlantı el sıkışması kaynak çağrısı sayılmaz.) Aynı madde bir çalışmada bir kez istenir (sonuç, başarısızlık dahil, hatırlanır).
//   - Kapıdan gelen hata iletileri ve gövdeler hiçbir yere yazılmaz; yalnız sabit sebep kodları döner.
//
// Saat dikişi: `saat = { simdi(): ms, bekle(ms): Promise }` (testlerde sahte; varsayılan gerçek). İstemci dikişi: `istemciKur(url, anahtar)` →
// `{ cagir(ad, argumanlar): Promise<CallToolResult>, kapat(): Promise }`.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { baslikMaddeNo } from "./dogrulama.mjs";

export const KAPI_ARALIK_MS = 3500;
export const KAPI_CAGRI_AZAMI = 50;
export const KAPI_ANAHTAR_DEGISKENI = "HUKUK_MCP_TOKEN";
const MEVZUAT_TURLERI = new Set(["kanun", "khk", "cbk", "yonetmelik", "teblig"]);
const MAX_TOKEN = 20000; // mevzuat_getir üst sınırı: bir madde metni bunu aşarsa kesilir (devam_imleci) ve doğrulanmaz
/** Kapının metni alabildiği CANLI kaynaklar: şemadaki `dogrulama_kaynagi` kümesinin tohum dışındaki değerleri. */
export const CANLI_KAYNAKLAR = new Set(["bedesten", "mevzuat_gov", "kvkk"]);
/** Bu uyarılardan biri varsa kapının döndürdüğü metin istenen madde olmayabilir: doğrulama dayanağı yapılmaz. */
const GUVENSIZ_UYARILAR = ["eslesme_belirsiz", "ayristirma_kaymasi_olasi"];
/** Kapı `tr://kanun/<no>` isteğine, kanun yürürlükten kalkmışsa kaldırılmış metni bu uyarıyla verir: kaldırılmış metin bugünkü kuralın dayanağı olamaz. */
const MULGA_UYARISI = "mulga_mevzuat";
/** Kapı, maddenin dipnotlarını metnin sonuna bu başlıkla ekler (src/araclar/dipnot.ts `dipnotluMetin`). Dipnot değişen ibarenin eskisini de anar: alıntı orada aranmaz, parmak izine girmez. */
const DIPNOT_BASLIGI = "\n\nDipnotlar:\n";
/** Yönetmelik ve tebliğde metin mevzuat.gov.tr'den seçildiyse kapının notlarından biri bu sözle başlar (src/araclar/metin-tarihi.ts `GOV_METNI_SOZU`; eşitliği test denetler). */
export const GOV_METNI_SOZU = "metin mevzuat.gov.tr'den alındı";

/**
 * Kapı metni CANLI kaynaktan mı? Canlı kaynak düşükse `mevzuat_getir` arşiv kopyasını `sonuc_var` + `bayat_veri` ile sunar; arşivin tohum kayıtları künyede `kaynak: "bedesten"` taşıdığından yalnız kaynak adına
 * bakmak donuk metni "bugünkü Bedesten metni" diye damgalatırdı (N-I1). Arşiv kopyası doğrulama dayanağı olmaz (`kaynak_kolu` yoksa sonuç canlıdır; bkz. src/tipler.ts).
 */
const arsivKopyasiMi = (zarf, belge) => (Array.isArray(zarf.uyari) && zarf.uyari.includes("bayat_veri")) || (belge?.kunye?.kaynak_kolu ?? "canli") !== "canli";

export class KapiHatasi extends Error {
  constructor(kod) {
    super(kod);
    this.name = "KapiHatasi";
    this.kod = kod;
  }
}

export const gercekSaat = Object.freeze({
  simdi: () => Date.now(),
  bekle: (ms) => new Promise((coz) => setTimeout(coz, ms)),
});

/** `--kapi` adresini doğrular. İleti adresi YANSITMAZ (içinde anahtar olabilir). */
export function kapiAdresi(ham) {
  let url;
  try {
    url = new URL(ham);
  } catch {
    throw new KapiHatasi("kapi_adresi_gecersiz");
  }
  const yerel = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && yerel)) throw new KapiHatasi("kapi_adresi_https_degil");
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") throw new KapiHatasi("kapi_adresi_ek_bilgi_iceriyor");
  return url;
}

/** Gerçek MCP istemcisi (SDK). Bağlantı ilk çağrıda kurulur. */
export function mcpIstemcisi(url, anahtar) {
  let istemci = null;
  return {
    async cagir(ad, argumanlar) {
      if (istemci === null) {
        const tasima = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${anahtar}` } } });
        const aday = new Client({ name: "kural-dogrula", version: "0.1.0" });
        await aday.connect(tasima);
        istemci = aday;
      }
      return istemci.callTool({ name: ad, arguments: argumanlar });
    },
    async kapat() {
      const kapatilacak = istemci;
      istemci = null;
      await kapatilacak?.close();
    },
  };
}

const basarisiz = (kod) => ({ durum: "basarisiz", kod });

/** Madde düzeyindeki adres (fıkra/bent kapıya gönderilmez: kapı fıkra düzeyini desteklemez, tam madde döner). */
function maddeDuzeyi(ayrisik, uret) {
  const { no, madde } = ayrisik.parcalar;
  return uret({ tur: ayrisik.tur, parcalar: { no, madde } });
}

function zarfCoz(sonuc) {
  if (sonuc?.isError === true) return null;
  if (sonuc?.structuredContent !== null && typeof sonuc?.structuredContent === "object") return sonuc.structuredContent;
  const metin = sonuc?.content?.find((c) => c?.type === "text")?.text;
  try {
    const nesne = typeof metin === "string" ? JSON.parse(metin) : null;
    return nesne !== null && typeof nesne === "object" ? nesne : null;
  } catch {
    return null;
  }
}

/**
 * Metnin ASIL kaynağı (`dogrulama_kaynagi`; şemadaki kümeden); belirlenemezse `null`. Mevzuatta künye buna yetmez (S2-M1): `mevzuat_getir` künyeyi HER ZAMAN Bedesten kaydından yazar, metin mevzuat.gov.tr
 * yedeğinden gelse de. Yedeği `bedesten_metin_servisi_yok` uyarısı söyler (src/araclar/mevzuat.ts `yedekMetinden`: uyarı mevzuat.gov.tr metni ALINDIKTAN sonra eklenir); yönetmelik ve tebliğde güncel metin olarak
 * seçildiyse uyarı düşmez, `GOV_METNI_SOZU` ile başlayan not yazılır.
 * Uyarının tek öbür çıkışı: mevzuat.gov.tr metninden madde ayıklanamayıp belge ARŞİVDEN sunulduğunda da zarfta kalır (`bayat_veri` ile birlikte). Çağıran arşiv kopyasını bu işlevden ÖNCE eler; sıra bu
 * yüzden önemlidir.
 */
function kaynakAdi(ayrisik, belge, uyarilar, notlar) {
  if (ayrisik.tur === "kurul") return ayrisik.parcalar.kurul === "kvkk" ? "kvkk" : null;
  if (uyarilar.includes("bedesten_metin_servisi_yok") || notlar.some((n) => typeof n === "string" && n.startsWith(GOV_METNI_SOZU))) return "mevzuat_gov";
  const ad = String(belge?.kunye?.kaynak ?? "");
  const kimlik = String(belge?.kunye?.kimlik ?? "");
  const aday = ad.startsWith("bedesten") || kimlik.startsWith("bedesten") ? "bedesten" : ad.startsWith("mevzuat_gov") || kimlik.startsWith("mevzuat_gov") ? "mevzuat_gov" : null;
  return aday !== null && CANLI_KAYNAKLAR.has(aday) ? aday : null;
}

/**
 * @param {{ url: URL, anahtar: string, uret: (k: object) => string, saat?: object, istemciKur?: Function, aralikMs?: number, cagriAzami?: number }} secenek
 * @returns {{ getir(ayrisik): Promise<{ durum: "bulundu", metin: string, kaynak: string } | { durum: "basarisiz", kod: string }>, kapat(): Promise<void>, cagriSayisi(): number }}
 */
export function kapiKur({ url, anahtar, uret, saat = gercekSaat, istemciKur = mcpIstemcisi, aralikMs = KAPI_ARALIK_MS, cagriAzami = KAPI_CAGRI_AZAMI }) {
  let istemci = null;
  let cagrilar = 0;
  let sonBitis = null;
  let baglantiKodu = null; // yetki hatasında sonraki dayanaklar için yeniden denenmez
  const hatirla = new Map();

  async function araciCagir(ad, argumanlar) {
    if (baglantiKodu !== null) return basarisiz(baglantiKodu);
    if (cagrilar >= cagriAzami) return basarisiz("kapi_cagri_siniri");
    if (sonBitis !== null && saat.simdi() - sonBitis < aralikMs) await saat.bekle(aralikMs - (saat.simdi() - sonBitis));
    cagrilar++;
    try {
      istemci ??= istemciKur(url, anahtar);
      return { durum: "tamam", sonuc: await istemci.cagir(ad, argumanlar) };
    } catch (hata) {
      // Ayrıntı (ileti, gövde) yazılmaz: yalnız yetki sorunu ayrı kodlanır ve kalıcıdır (yanlış anahtarla çağrı tekrarlanmaz).
      const yetkisiz = hata?.code === 401 || hata?.name === "UnauthorizedError" || hata?.constructor?.name === "UnauthorizedError";
      if (yetkisiz) baglantiKodu = "kapi_yetkisiz";
      return basarisiz(yetkisiz ? "kapi_yetkisiz" : "kapi_baglanti_hatasi");
    } finally {
      sonBitis = saat.simdi();
    }
  }

  async function getirYeni(ayrisik) {
    const { tur, parcalar } = ayrisik;
    let arac;
    let argumanlar;
    if (MEVZUAT_TURLERI.has(tur)) {
      if (parcalar.madde === undefined) return basarisiz("madde_yok");
      arac = "mevzuat_getir";
      argumanlar = { tr_uri: maddeDuzeyi(ayrisik, uret), depth: "full", max_tokens: MAX_TOKEN };
    } else if (tur === "kurul") {
      arac = "kurum_karari_getir";
      argumanlar = { kurum: parcalar.kurul, karar_id: parcalar.karar_no };
    } else {
      return basarisiz("kapi_tur_desteklenmiyor");
    }

    const cevap = await araciCagir(arac, argumanlar);
    if (cevap.durum === "basarisiz") return cevap;
    const zarf = zarfCoz(cevap.sonuc);
    if (zarf === null) return basarisiz("kapi_arac_hatasi");
    if (zarf.durum === "kaynak_erisilemedi") return basarisiz("kapi_kaynak_erisilemedi");
    if (zarf.durum !== "sonuc_var") return basarisiz("kapi_sonuc_yok");
    if (Array.isArray(zarf.uyari) && zarf.uyari.includes(MULGA_UYARISI)) return basarisiz("kapi_mulga_mevzuat");
    if (Array.isArray(zarf.uyari) && zarf.uyari.some((u) => GUVENSIZ_UYARILAR.includes(u))) return basarisiz("kapi_eslesme_belirsiz");
    const belge = Array.isArray(zarf.belgeler) ? zarf.belgeler.find((b) => b?.rol === "ana") : undefined;
    if (arsivKopyasiMi(zarf, belge)) return basarisiz("kapi_arsiv_kopyasi");
    if (typeof belge?.metin !== "string" || belge.metin === "") return basarisiz("kapi_belge_yok");
    if (belge.devam_imleci !== null && belge.devam_imleci !== undefined) return basarisiz("kapi_metin_kesik"); // kesik metnin parmak izi yanlış olur
    // İstenen madde mi? Kapının döndürdüğü metnin `MADDE n-` başlığı adresteki maddeyle aynı olmalı; başlık yoksa ya da başkasıysa doğrulama dayanağı yapılmaz.
    if (MEVZUAT_TURLERI.has(tur) && baslikMaddeNo(belge.metin) !== parcalar.madde) return basarisiz("madde_eslesmedi");
    const kaynak = kaynakAdi(ayrisik, belge, Array.isArray(zarf.uyari) ? zarf.uyari : [], Array.isArray(zarf.sorgu_yorumu?.notlar) ? zarf.sorgu_yorumu.notlar : []);
    if (kaynak === null) return basarisiz("kapi_kaynak_belirsiz");
    return { durum: "bulundu", metin: belge.metin.split(DIPNOT_BASLIGI, 1)[0], kaynak };
  }

  return {
    async getir(ayrisik) {
      if (ayrisik.parcalar.onek !== undefined) return basarisiz("onekli_madde_desteklenmiyor"); // istek, anahtar ve başlık karşılaştırması düz maddeye göredir
      const anahtarMadde = `${ayrisik.tur}|${ayrisik.parcalar.no ?? ""}|${ayrisik.parcalar.madde ?? ""}|${ayrisik.parcalar.kurul ?? ""}|${ayrisik.parcalar.karar_no ?? ""}`;
      if (!hatirla.has(anahtarMadde)) {
        const sonuc = await getirYeni(ayrisik);
        if (sonuc.kod === "kapi_cagri_siniri") return sonuc; // sınır sonucu hatırlanmaz (sayaç sıfırlanmaz ama durum kalıcı değildir)
        hatirla.set(anahtarMadde, sonuc);
      }
      return hatirla.get(anahtarMadde);
    },
    async kapat() {
      try {
        await istemci?.kapat();
      } catch {
        // kapatma hatası çalışmayı etkilemez
      }
    },
    cagriSayisi: () => cagrilar,
  };
}
