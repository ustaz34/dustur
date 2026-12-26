// Konu sözlüğü: günlük addan kanun maddesine (`mevzuat_ara` konu aramasında önerir; src/konu-sozlugu.ts okur).
//
//   npm run konu-sozlugu                  sozluk/konu-sozlugu.yaml → src/uretilen/konu-sozlugu.json (yazar)
//   npm run konu-sozlugu -- --kontrol     dosya YAML'dan üretilenle aynı değilse 1 ile çıkar
//   npm run konu-sozlugu -- --oku <no>    o kanunu gösteren girişleri, kanıtlarını ve madde metinlerini basar; bir şey yazmaz
//   --onbellek <dizin>                    tohumun bulunduğu dizin (varsayılan: .tohum-onbellek)
//   --cikti <dosya>                       çıktı yolu
//
// Önce DENETİM (`konu/sozluk-denetimi.mjs`): her adres ve kanıt yerel kanun metnine karşı sınanır; biri bile tutmazsa bütün hatalar basılır, 1 ile çıkılır, dosya yazılmaz. `inceleme: taslak` giriş denetlenir ama JSON'a
// girmez: girişi yazan değil, metinden okuyan ajan `ajan_incelemeli` yapar. Hukukçu onayı yoktur.
//
// KAYNAK: kanun metni `konu/tohum-kanunlari.mjs`ten gelir, indirilmez; yoksa hata verilir. Metin CI'da bulunmadığından CI yalnız YAML ile JSON'un eşliğini ve terimlerin güncelliğini sınar (test/konu-sozlugu.test.ts).
// `yaml_sha256`, YAML'ın LF satır sonlu hâlinin özetidir: Windows'ta çalışma kopyası CRLF olabilir.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";

import { GENEL_SOZCUKLER, denetle, maddeyiCoz, sozlukTerimleri } from "./konu/sozluk-denetimi.mjs";
import { tohumKanunlari } from "./konu/tohum-kanunlari.mjs";
import { ONBELLEK_DIZINI, TOHUM, TohumHatasi } from "./kural-dogrula/tohum.mjs";
import basliklar from "../src/uretilen/kenar-basliklari.json" with { type: "json" };

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const YAML_YOLU = join(GATEWAY, "..", "sozluk", "konu-sozlugu.yaml");
const VARSAYILAN_CIKTI = join(GATEWAY, "src", "uretilen", "konu-sozlugu.json");

class UretimHatasi extends Error {}

function yamlOku() {
  const metin = readFileSync(YAML_YOLU, "utf-8").replace(/\r\n/gu, "\n");
  const belge = parseDocument(metin);
  const sorunlar = [...belge.errors, ...belge.warnings];
  if (sorunlar.length > 0) throw new UretimHatasi(sorunlar.map((s) => `${YAML_YOLU}: ${s.message}`).join("\n"));
  const girisler = belge.toJS();
  if (!Array.isArray(girisler)) throw new UretimHatasi(`${YAML_YOLU}: giriş listesi değil`);
  return { girisler, yaml_sha256: createHash("sha256").update(metin, "utf-8").digest("hex") };
}

function derle({ girisler, yaml_sha256 }, kanunlar) {
  const alinan = girisler.filter((g) => g.inceleme === "ajan_incelemeli");
  const sozluk = {
    kaynak: { yaml_sha256, tohum_sha256: TOHUM.sha256 },
    terimler: sozlukTerimleri(alinan, GENEL_SOZCUKLER),
    genel: GENEL_SOZCUKLER,
    girisler: alinan.map(({ sozler, haric, yalin, maddeler }) => ({
      sozler,
      haric, // `haric` ve `yalin` yoksa JSON'a yazılmaz
      yalin,
      maddeler: maddeler.map((m) => {
        const { id, no, madde_no, tr_uri } = maddeyiCoz(m, kanunlar);
        return { kimlik: `bedesten_mevzuat:${id}`, kanun: no, madde_no, tr_uri };
      }),
    })),
  };
  return { json: JSON.stringify(sozluk, null, 2) + "\n", ozet: `${alinan.length} giriş yazıldı, ${girisler.length - alinan.length} taslak` };
}

/** Bir kanunun girişleri, madde madde; metin her maddede bir kez. */
function oku({ girisler }, kanunlar, no) {
  const maddeler = new Map();
  for (const g of girisler)
    for (const m of g.maddeler) {
      const c = maddeyiCoz(m, kanunlar);
      if (c.no !== no) continue;
      if (!maddeler.has(c.madde_no)) maddeler.set(c.madde_no, { c, satirlar: [] });
      maddeler.get(c.madde_no).satirlar.push(`  ${g.sozler.join(" ; ")}   [${g.inceleme}]   kanıt: «${m.kanit}»`);
    }
  if (maddeler.size === 0) throw new UretimHatasi(`sözlükte ${no} sayılı kanunu gösteren giriş yok`);
  for (const { c, satirlar } of maddeler.values()) console.log(`=== ${c.adi} · ${kanunlar.get(c.id).ad}\n${satirlar.join("\n")}\n\n${c.metin}\n`);
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, oku: null, onbellek: ONBELLEK_DIZINI, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--oku" || a === "--onbellek" || a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi(`${a} için değer gerekli`);
      sonuc[a.slice(2)] = a === "--oku" ? deger : resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --oku <kanun no>, --onbellek <dizin>, --cikti <dosya>)`);
  }
  return sonuc;
}

async function main(argumanlar) {
  const secim = secenekler(argumanlar);
  const yaml = yamlOku();
  const kanunlar = await tohumKanunlari(secim.onbellek);
  const hatalar = denetle(yaml.girisler, kanunlar, basliklar.kanunlar);
  if (hatalar.length > 0) throw new UretimHatasi(`${hatalar.join("\n")}\n${hatalar.length} hata; dosya yazılmadı`);
  if (secim.oku !== null) {
    oku(yaml, kanunlar, secim.oku);
    return 0;
  }
  const { json, ozet } = derle(yaml, kanunlar);
  if (secim.kontrol) {
    const guncel = existsSync(secim.cikti) && readFileSync(secim.cikti, "utf-8").replace(/\r\n/gu, "\n") === json;
    if (guncel) console.log(`${secim.cikti}: güncel (${ozet})`);
    else console.error(`${secim.cikti}: güncel değil. \`npm run konu-sozlugu\` çalıştırıp sonucu commit edin.`);
    return guncel ? 0 : 1;
  }
  mkdirSync(dirname(secim.cikti), { recursive: true });
  writeFileSync(secim.cikti, json, "utf-8");
  console.log(`${secim.cikti}: ${ozet}`);
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (hata) {
  if (!(hata instanceof UretimHatasi) && !(hata instanceof TohumHatasi)) throw hata;
  console.error(hata.message);
  process.exitCode = 1;
}
