// Sunucunun verdiği yetenekler: bir hukuk işini hangi araçla, hangi sırayla yapacağını ajana anlatan metinler (`gateway/yetenekler/<ad>/SKILL.md`).
//
// İki yoldan gider: Skills uzantısını bilen istemciye `skills/list` (`yeni-protokol.ts`), öbürlerine `yetenek_getir` aracı. Pakette ayrı modüldür (`src/yetenekler-ayri.mjs`, wrangler.jsonc `alias`): betiği büyütmesin; tek içe aktaranı `araclar/yetenek.ts`tir.
// Metinde hukuki bilgi (süre, ceza, madde içeriği) YOKTUR, araçtan okunur; bunu, ön bilgiyi ve anılan her araç ile alanı `test/yetenekler.test.ts` denetler.

import atifDenetimi from "../yetenekler/atif-denetimi/SKILL.md?raw";
import dusturKullanimi from "../yetenekler/dustur-kullanimi/SKILL.md?raw";
import emsalKarar from "../yetenekler/emsal-karar/SKILL.md?raw";
import hukukArastirma from "../yetenekler/hukuk-arastirma/SKILL.md?raw";
import hukukcuGibiDusun from "../yetenekler/hukukcu-gibi-dusun/SKILL.md?raw";
import idariCezaItiraz from "../yetenekler/idari-ceza-itiraz/SKILL.md?raw";
import karsiGorus from "../yetenekler/karsi-gorus/SKILL.md?raw";
import kvkkIncelemesi from "../yetenekler/kvkk-incelemesi/SKILL.md?raw";
import mevzuatDegisikligi from "../yetenekler/mevzuat-degisikligi/SKILL.md?raw";
import projeAboneligi from "../yetenekler/proje-aboneligi/SKILL.md?raw";
import sonKontrol from "../yetenekler/son-kontrol/SKILL.md?raw";
import sozlesmeInceleme from "../yetenekler/sozlesme-inceleme/SKILL.md?raw";
import sureHesabi from "../yetenekler/sure-hesabi/SKILL.md?raw";
import yazilimUyumu from "../yetenekler/yazilim-uyumu/SKILL.md?raw";

/** `metin`: dosyanın tamamı (ön bilgi dâhil). `govde`: ön bilgisiz. */
export type Yetenek = { ad: string; aciklama: string; metin: string; govde: string };

/** Ön bilgi iki düz satırdır (`name`, `description`). Başka biçim yayımlanan kaydı dosyadan ayırırdı: istemci o yeteneği yüklemez. */
function oku(metin: string): Yetenek {
  const [bas, ad, aciklama] = /^---\nname: (.+)\ndescription: (.+)\n---\n+/.exec(metin)!;
  return { ad: ad!, aciklama: aciklama!, metin, govde: metin.slice(bas.length) };
}

/** Sıra listelerde görünür: başta yöntem (işi öbürlerine yönlendirir) ve kullanım (hangi işte hangi plan ve araç), sonda teslim denetimi. */
export const YETENEKLER: readonly Yetenek[] = [
  hukukcuGibiDusun,
  dusturKullanimi,
  hukukArastirma,
  emsalKarar,
  atifDenetimi,
  karsiGorus,
  sureHesabi,
  yazilimUyumu,
  kvkkIncelemesi,
  sozlesmeInceleme,
  mevzuatDegisikligi,
  projeAboneligi,
  idariCezaItiraz,
  sonKontrol,
].map(oku);
