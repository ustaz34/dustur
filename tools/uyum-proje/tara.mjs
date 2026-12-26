// `uyum-tara.mjs`in girişi: kod değişikliğini projede, ağa çıkmadan tarar.
//
//   git diff -U10 main | node uyum-tara.mjs [--dizin docs/hukuk] [--json] [--bulguda-dur] [--diff <dosya>]
//
// Çıkış kodu: 0; `--bulguda-dur` ile işaret varsa 3; fark okunamazsa, seçenek yanlışsa ya da `--bulguda-dur` boş fark görürse 2.

import { existsSync, readFileSync } from "node:fs";

import kurallar from "../../gateway/src/uretilen/kurallar.json" with { type: "json" };
import { katalogSiniflandirmasi } from "../../gateway/src/uyum/sema.ts";
import { diffOku } from "./diff.mjs";
import { eksikNotlari, etkilenenAlanlar, etkilenenKayitlar, gorunur, isaretleriBul, jsonMetni, raporMetni } from "./isaretler.mjs";
import { dizinOku } from "./kayit.mjs";

const VARSAYILAN_DIZIN = "docs/hukuk";
/** Kör ölçümde eşik tutmadığı için çıkarılan işaret türü (`README.md`, «Ölçüm»); `--json` biçimindeki listesi hep boştur. */
const TARANMAYAN_SINIFLAR = ["silinen_onay"];

const KULLANIM = `Kullanım: git diff -U10 main | node uyum-tara.mjs [seçenekler]

  --dizin <dizin>   karar kayıtlarının dizini (verilmezse, varsa ${VARSAYILAN_DIZIN})
  --json            sonucu JSON olarak basar
  --bulguda-dur     işaret varsa 3, fark boşsa 2 ile çıkar (CI için)
  --diff <dosya>    farkı standart girdi yerine dosyadan okur

Taranır: yeni kişisel veri sütunu, yeni paket, yeni dış adres.
Taranmaz: silinen rıza ve onay kutusu, zorunluluğu kalkan onay; bunlara elle bakın.

Ölçüm (25 Aralık 2026, 60 değişiklik; etiketleri bir ajan yazdı, hukukçu onayı yok):
  bulunan: yeni sütun ve paket 19/20, yeni adres 10/10, silinen onay 9/10
  etkisiz değişiklikte yanlış uyarı: 4/20 (sınır 2); ikisi yeni sütun, ikisi silinen onay
  yazılı kural eşitlikte ne yapılacağını söylemiyordu; ölçüt sonuç görüldükten sonra seçildi
  (boş uyarının türün kendi kayıtlarındaki payı) ve silinen onay türü çıkarıldı
  tür çıkarılınca aynı ölçümden kalan yanlış uyarı 2/20; yeni ölçüm değildir
Bilinen boş uyarı: adında «eposta», «konum» gibi bir söz geçen ayar sütunu.
`;

class KullanimHatasi extends Error {}

function secenekler(argumanlar) {
  const s = { dizin: null, diff: null, json: false, bulgudaDur: false, yardim: false };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--json") s.json = true;
    else if (a === "--bulguda-dur") s.bulgudaDur = true;
    else if (a === "--yardim" || a === "--help") s.yardim = true;
    else if (a === "--dizin" || a === "--diff") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new KullanimHatasi(`${a} için değer gerekli.`);
      s[a.slice(2)] = deger;
    } else throw new KullanimHatasi(`bilinmeyen seçenek: ${a}`);
  }
  return s;
}

/** Farkın metni. PowerShell 5.1'in `>` ile yazdığı dosya UTF-16'dır; bayt sırası imiyle tanınır. */
async function farkMetni(dosya) {
  let ham;
  if (dosya !== null) {
    try {
      ham = readFileSync(dosya);
    } catch {
      throw new KullanimHatasi(`${dosya} okunamadı.`);
    }
  } else {
    if (process.stdin.isTTY) throw new KullanimHatasi("fark verilmedi.");
    const parcalar = [];
    for await (const p of process.stdin) parcalar.push(p);
    ham = Buffer.concat(parcalar);
  }
  return new TextDecoder(ham[0] === 0xff && ham[1] === 0xfe ? "utf-16le" : "utf-8").decode(ham);
}

async function main(argumanlar) {
  const s = secenekler(argumanlar);
  if (s.yardim) {
    process.stdout.write(KULLANIM);
    return 0;
  }
  const metin = await farkMetni(s.diff);
  const diff = diffOku(metin);
  if (diff.dosyalar.length === 0 && metin.trim() !== "") throw new KullanimHatasi("girdi bir git farkı değil.");

  const bos = metin.trim() === "";
  const bosCumlesi = "Fark boş: `git diff`e verdiğiniz taban adını denetleyin.";
  const isaretler = isaretleriBul(diff, katalogSiniflandirmasi(kurallar));
  const dizin = s.dizin ?? (existsSync(VARSAYILAN_DIZIN) ? VARSAYILAN_DIZIN : null);
  const { kayitlar, okunamayan } = dizin === null ? { kayitlar: [], okunamayan: [] } : dizinOku(dizin);
  const etkilenen = etkilenenKayitlar(etkilenenAlanlar(isaretler), kayitlar);

  if (s.json) {
    const sonuc = {
      okunan: isaretler.okunan,
      okunamayan: isaretler.okunamayan,
      sutunlar: isaretler.sutunlar.map(({ dosya, satir, tablo, sutun, siniflar }) => ({ dosya, satir, tablo, sutun, siniflar })),
      paketler: isaretler.paketler.map(({ dosya, satir, paket }) => ({ dosya, satir, paket })),
      taninmayan_paketler: isaretler.taninmayanPaketler,
      adresler: isaretler.adresler,
      silinen_onaylar: [],
      etkilenen_kayitlar: etkilenen,
      taranmayan_siniflar: TARANMAYAN_SINIFLAR,
    };
    process.stdout.write(`${jsonMetni(sonuc)}\n`);
    // JSON biçiminde yeri olmayan bilgiler standart hataya yazılır
    const notlar = [...(bos ? [bosCumlesi] : eksikNotlari(isaretler)), ...okunamayan.map((k) => `Karar kaydı okunamadı: ${gorunur(k.dosya)} (${gorunur(k.neden)}).`)];
    process.stderr.write(notlar.map((n) => `uyum-tara: ${n}\n`).join(""));
  } else {
    if (bos) process.stdout.write(`${bosCumlesi}\n`);
    process.stdout.write(raporMetni(isaretler, etkilenen, { okunamayanKayitlar: okunamayan }));
  }
  if (s.bulgudaDur && bos) return 2; // taban dal bulunamayınca `git diff`in çıktısı boştur: denetim yapılmamıştır
  const bulguVar = [isaretler.sutunlar, isaretler.paketler, isaretler.adresler].some((l) => l.length > 0);
  return s.bulgudaDur && bulguVar ? 3 : 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (hata) {
  if (!(hata instanceof KullanimHatasi)) throw hata;
  process.stderr.write(`uyum-tara: ${gorunur(hata.message)}\n\n${KULLANIM}`);
  process.exitCode = 2;
}
