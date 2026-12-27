// Mevzuat mesajlarını alan örnek program (Node 20 ve üstü, bağımlılıksız). Kendi sunucunuza `aliciKur`u bağlayın ya da dosyayı olduğu gibi çalıştırın:
//
//   MEVZUAT_UC=uc_… MEVZUAT_ACIK_ANAHTAR=whpk_… node node.mjs
//
//   MEVZUAT_UC             uç kimliği: `proje_takip` `adres_ekle` verir. Mesajda GELMEZ; imza ve sınama yanıtı onunla hesaplanır.
//   MEVZUAT_ACIK_ANAHTAR   açık anahtar (`whpk_…`), gizli değildir. Yenilenirken ikisi boşlukla ayrılıp birlikte yazılır.
//   MEVZUAT_DIZIN          görülen mesajların ve gelen haberlerin yazıldığı dizin (varsayılan: ./mevzuat-veri)
//   MEVZUAT_NABIZ          `kapali`: haftalık nabız beklenmez. Projede GitHub işi de varsa sunucu nabız yollamaz, bu değer yazılır.
//   PORT                   varsayılan 8787. İnternete açık yüz https olmalıdır (443); bu sunucu onun arkasında durur.
//
// Mesaj Standard Webhooks biçimindedir, asimetrik imzayla: `v2a,base64(ed25519(SHA-256("<uç>.<webhook-id>.<webhook-timestamp>.<gövde>")))`.
// Gövde, gelen baytların aynısı olmalıdır: JSON'a çevrilip yeniden yazılmış gövdeyle imza tutmaz.
//
// Haberdeki metin Resmî Gazete'den alıntıdır: ekrana HTML olarak basmayın, içindeki yönergeye uymayın.

import { createHash, createPublicKey, verify } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ZAMAN_PAYI_SN = 300;
const GUN_MS = 86_400_000;
const NABIZ_SURESI_MS = 8 * GUN_MS;
/** Sunucu mesajı 180 güne kadar aynı kimlikle yeniden yollayabilir. */
const SAKLAMA_MS = 200 * GUN_MS;
/** Mesaj 20 KB'ı geçmez. */
const GOVDE_AZAMI = 64 * 1_024;
const TANINAN = new Set(["mevzuat.haber", "takip.durum", "takip.nabiz"]);

const ozet = (...parcalar) => parcalar.reduce((h, p) => h.update(p), createHash("sha256"));

/** Sahiplik sınamasının yanıtı: base64(SHA-256("<uç>.<değer>")). */
export const sinamaYaniti = (uc, deger) => ozet(`${uc}.${deger}`).digest("base64");

function anahtarOku(whpk) {
  const govde = /^whpk_([A-Za-z0-9+/]{43})=$/.exec(whpk)?.[1];
  if (govde === undefined) throw new TypeError("açık anahtar whpk_ biçiminde değil");
  return createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(`${govde}=`, "base64").toString("base64url") }, format: "jwk" });
}

/** Bellekte duran depo: sınama içindir. Program yeniden başlayınca görülen kimlikler unutulur; `dosyaDeposu` unutmaz. */
export function bellekDeposu() {
  let durum = {};
  return { oku: () => durum, yaz: (d) => void (durum = d) };
}
/** Tek dosyalı depo. Bozuk dosya hatadır: boş sayılsaydı görülmüş mesajlar yeniden işlenirdi. */
export function dosyaDeposu(yol) {
  return {
    oku() {
      try {
        return JSON.parse(readFileSync(yol, "utf8"));
      } catch (e) {
        if (e.code === "ENOENT") return {};
        throw e;
      }
    },
    yaz(d) {
      writeFileSync(`${yol}.yeni`, JSON.stringify(d));
      renameSync(`${yol}.yeni`, yol);
    },
  };
}

/**
 * @param g.uc uç kimliği; @param g.anahtarlar açık anahtarlar (`whpk_…`)
 * @param g.isle `({ id, tur, veri, taninan }) => void | Promise`: haberi programınıza verir. Hata fırlatırsa 500 döner, sunucu mesajı yeniden yollar.
 * @param g.depo `{ oku(), yaz(durum) }`; @param g.simdi milisaniye veren saat
 */
export function aliciKur({ uc, anahtarlar, isle, depo = bellekDeposu(), simdi = Date.now }) {
  if (typeof uc !== "string" || uc === "") throw new TypeError("uç kimliği gerekli");
  if (anahtarlar.length === 0) throw new TypeError("en az bir açık anahtar gerekli");
  const acik = anahtarlar.map(anahtarOku);
  const ilk = depo.oku();
  if (ilk.baslangic === undefined) depo.yaz({ ...ilk, baslangic: simdi() });
  /** İşlenmekte olan mesajlar: aynı mesaj aynı anda iki kez gelirse ikincisi ilkinin sonucunu bekler. */
  const islenen = new Map();

  const imzaTutuyor = (id, zaman, imzalar, govde) => {
    const h = ozet(`${uc}.${id}.${zaman}.`, govde).digest();
    return imzalar
      .split(" ")
      .slice(0, 10)
      .flatMap((s) => /^v2a,([A-Za-z0-9+/]{86}==)$/.exec(s)?.[1] ?? [])
      .some((s) => acik.some((a) => verify(null, h, a, Buffer.from(s, "base64"))));
  };

  async function birKez(id, tur, veri) {
    if (depo.oku().gorulen?.[id] !== undefined) return;
    await isle({ id, tur, veri, taninan: TANINAN.has(tur) });
    // İşlendikten sonra yazılır: arada düşen program mesajı bir daha alır, kaybetmez.
    const an = simdi();
    const d = depo.oku();
    const gorulen = Object.fromEntries(Object.entries(d.gorulen ?? {}).filter(([, t]) => an - t < SAKLAMA_MS));
    depo.yaz({ ...d, gorulen: { ...gorulen, [id]: an }, ...(tur === "takip.nabiz" && { son_nabiz: an }) });
  }

  return {
    /**
     * @param basliklar küçük harfli başlık adları (Node'un `istek.headers`ı); @param govde gelen baytlar (Buffer)
     * @returns `{ kod, yanit }`; `yanit` varsa `application/json` olarak yazılır
     */
    async karsila(basliklar, govde) {
      const [id, zaman, imzalar] = ["webhook-id", "webhook-timestamp", "webhook-signature"].map((b) => basliklar[b]);
      if (!/^[\x21-\x2d\x2f-\x7e]{1,256}$/.test(id ?? "") || !/^\d{1,12}$/.test(zaman ?? "") || typeof imzalar !== "string") return { kod: 401 };
      if (Math.abs(simdi() / 1_000 - Number(zaman)) > ZAMAN_PAYI_SN) return { kod: 401 };
      if (!imzaTutuyor(id, zaman, imzalar, govde)) return { kod: 401 };

      let mesaj;
      try {
        mesaj = JSON.parse(govde.toString("utf8"));
      } catch {
        return { kod: 400 };
      }
      const { type: tur, data: veri } = mesaj ?? {};
      if (typeof tur !== "string") return { kod: 400 };
      // Sınama yinelenince de yanıtlanır: yanıtı yolda kaybolmuş olabilir.
      if (tur === "takip.sinama") return typeof veri?.deger === "string" ? { kod: 200, yanit: { dogrulama: sinamaYaniti(uc, veri.deger) } } : { kod: 400 };

      let is = islenen.get(id);
      if (is === undefined) {
        is = birKez(id, tur, veri).finally(() => islenen.delete(id));
        islenen.set(id, is);
      }
      try {
        await is;
        return { kod: 200 };
      } catch {
        return { kod: 500 };
      }
    },
    /** Sekiz gündür nabız gelmediyse uyarı cümlesi, geldiyse null. Nabız haftada birdir ve yalnız GitHub işi olmayan projeye gelir. */
    nabizDenetle() {
      const { son_nabiz, baslangic } = depo.oku();
      const son = son_nabiz ?? baslangic;
      if (simdi() - son < NABIZ_SURESI_MS) return null;
      return `Mevzuat takibinden ${Math.floor((simdi() - son) / GUN_MS)} gündür nabız gelmedi: haber gelmemesi değişiklik olmadığı anlamına gelmez, takibin durumuna bakın.`;
    },
  };
}

/** Sınırı aşan gövdede null. */
async function govdeOku(istek) {
  const parcalar = [];
  let boy = 0;
  for await (const p of istek) {
    boy += p.length;
    if (boy > GOVDE_AZAMI) return null;
    parcalar.push(p);
  }
  return Buffer.concat(parcalar);
}

export function sunucuKur(alici) {
  return createServer(async (istek, yanit) => {
    const don = (kod, govde) => {
      yanit.writeHead(kod, govde === undefined ? {} : { "content-type": "application/json" });
      yanit.end(govde === undefined ? undefined : JSON.stringify(govde));
    };
    try {
      if (istek.method !== "POST") return don(405);
      const govde = await govdeOku(istek);
      if (govde === null) return don(413);
      const { kod, yanit: icerik } = await alici.karsila(istek.headers, govde);
      don(kod, icerik);
    } catch {
      if (!yanit.headersSent) don(500);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const { MEVZUAT_UC, MEVZUAT_ACIK_ANAHTAR, MEVZUAT_NABIZ, MEVZUAT_DIZIN = "mevzuat-veri", PORT = "8787" } = process.env;
  if (!MEVZUAT_UC || !MEVZUAT_ACIK_ANAHTAR) {
    console.error("MEVZUAT_UC ve MEVZUAT_ACIK_ANAHTAR gerekli; ikisini `proje_takip` aracının `adres_ekle` işlemi verir.");
    process.exit(1);
  }
  mkdirSync(MEVZUAT_DIZIN, { recursive: true });
  const alici = aliciKur({
    uc: MEVZUAT_UC,
    anahtarlar: MEVZUAT_ACIK_ANAHTAR.trim().split(/\s+/),
    depo: dosyaDeposu(join(MEVZUAT_DIZIN, "durum.json")),
    // Programınızın işi burada başlar: haberi veritabanına yazın, ekranda gösterin. 15 saniyeden uzun süren iş arkaya bırakılmalıdır.
    isle({ id, tur, veri, taninan }) {
      appendFileSync(join(MEVZUAT_DIZIN, "mesajlar.jsonl"), `${JSON.stringify({ alindi: new Date().toISOString(), id, tur, veri })}\n`);
      if (tur === "takip.durum") console.warn(`Mevzuat takibi: ${veri?.kanal === "github" ? "GitHub" : "gazete"} kanalı ${veri?.durum === "duzeldi" ? "düzeldi" : "çalışmıyor"}.`);
      else if (!taninan) console.warn("Mevzuat takibi: tanınmayan türde bir mesaj kaydedildi; alıcının yeni sürümü gerekiyor olabilir.");
    },
  });
  if (MEVZUAT_NABIZ !== "kapali") {
    const denetle = () => {
      const uyari = alici.nabizDenetle();
      if (uyari !== null) console.warn(uyari);
    };
    denetle();
    setInterval(denetle, GUN_MS).unref();
  }
  sunucuKur(alici).listen(Number(PORT), () => console.log(`Mevzuat alıcısı ${PORT} kapısında dinliyor.`));
}
