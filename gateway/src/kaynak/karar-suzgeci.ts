// Uyuşmazlık Mahkemesi ve TBB Disiplin Kurulu kararlarının kapalı sözlüğü (Tur 21): süzgecin kuralları `kapali-sozluk.ts`te, bölmeyi kurumun kendi modülü yapar. Saf modül: ağ, saat, günlük yok.
//
// Sözlük Reklam'ınkine ektir (`karar-sozluk.json`, üreten `scripts/karar-sozluk.mjs`). Belirsiz üstündür: Reklam metninde ad olmayan sözcük kararda bir soyadı olabilir. Tırnak içi gizlenmez, sözcük sözcük süzülür:
// kararda tırnak kanun maddesini taşır, reklam sözünü değil.

import { gomuluJson } from "../gomulu-json";
import { suzgecKur, type HamSozluk } from "./kapali-sozluk";
import { sayilariSuz } from "./karar-sayilari";
import kararSozlugu from "./karar-sozluk.json?raw";
import reklamSozlugu from "./reklam-sozluk.json?raw";

/** Yanındaki belirsiz sözcüğü ad yapan sözler. */
const KISI_SOZLERI = "davacı davalı davacılar davalılar sanık müşteki mağdur katılan başvuran vekil hakim üye başkan raportör savcı katip muris müteveffa maktul mirasçı sürücü işçi memur polis astsubay subay komiser muhtar şikayetli şikayetçi tanık bilirkişi müvekkil ailesi".split(" ");

/** Bu boya kadar olan olağan sözcük, `muaf` dışında belirsizdir: kısa yalın sözcüklerin hangisinin soyadı olduğu saymakla bitmez (`gün`, `kart`). Ölçülen bedeli görünen sözcüklerin yüzde üçüdür. */
const KISA = 5;

/** Reklam'ın bu iki öbeği alınmaz: kararda «üye A Tabip tarafından» da yazılır, öbek soyadını açar. */
const REKLAM_OBEGI_DEGIL = /^(?:tabip|şahıs) tarafından$/u;

const ham = gomuluJson<HamSozluk>(reklamSozlugu);
const suzgec = gomuluJson(kararSozlugu, (k: HamSozluk & { tekler: string; muaf: string }) => {
  const r = ham();
  const muaf = new Set(k.muaf.split(" "));
  const olagan = `${r.olagan} ${k.olagan}`.split(" ");
  const belirsiz = new Set([...`${r.belirsiz} ${k.belirsiz}`.split(" "), ...olagan.filter((w) => w.length <= KISA)].filter((w) => !muaf.has(w)));
  return suzgecKur(
    { olagan: olagan.filter((w) => !belirsiz.has(w)).join(" "), belirsiz: [...belirsiz].join(" "), obekler: [...r.obekler.filter((o) => !REKLAM_OBEGI_DEGIL.test(o)), ...k.obekler, ...k.tekler.split(" ")] },
    { alintiyiGizle: false, kisiSozleri: KISI_SOZLERI },
  );
});

/** Karar metni → yalnız kapalı sözlükteki sözcükler ve tanınan türden sayılar (`karar-sayilari.ts`). */
export const karariSuz = (metin: string): string => sayilariSuz(suzgec()(metin));

/** Bölümler → verilecek metin: başlıklar kapınındır, gövdeler süzülür. Harf kalmayan bölüm yazılmaz. */
export const bolumleriYaz = (bolumler: readonly (readonly [baslik: string, govde: string])[]): string =>
  bolumler.flatMap(([baslik, govde]) => {
    const suzulen = karariSuz(govde).trim();
    return /\p{L}/u.test(suzulen) ? [`## ${baslik}\n${suzulen}`] : [];
  }).join("\n\n");
