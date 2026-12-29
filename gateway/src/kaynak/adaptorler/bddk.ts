// BDDK mevzuat listeleri (`sources/bddk.yaml`). Belge ortak yoldan açılır (`liste-belge.ts`); LİSTE burada okunur: liste numarası adrestedir, tür ve «taslak/mülga» durumu listeden gelir.
//
// Satır = `a.mevzuatBaslik`: metni `(GG.AA.YYYY - numara) başlık`, adresi `/Mevzuat/DokumanGetir/<no>` (belge), `/Mevzuat/Detay/<no>` (sayfa), mevzuat.gov.tr ya da Resmî Gazete. Belge olmayan satır künyesiyle verilir, istenmez:
// dışarıya bağlanan `verilmiyor`, sitenin kendi sayfası `okunamadi`dır. 29 Aralık 2026'da dokuz listenin hepsi bu okuyucuyla ağsız okundu; okunamayan satır yoktu.

import { BDDK_LISTELERI, bddkListeAdresi, type BddkBolumu } from "../../bddk";
import { dosyaKimligi, listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { KurumBelgesi } from "../../tipler";
import { damgasizMetin } from "../gizlilik";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { listeBelgeAdaptoru, trTarihOku } from "./liste-belge";

const ayar = listeAyari("bddk", manifestler)!;
const temel = listeBelgeAdaptoru("bddk", ayar, { isle: damgasizMetin, resimHerSayfada: true, yonlendirmesiz: true });

const YORUM = /<!--[\s\S]*?(?:-->|$)|<(script|style)[\s>][\s\S]*?(?:<\/\1\s*>|$)/gi;
/** Bağlantının açılış etiketi; sınıfı ayrıca bakılır. Etiket ve tırnak içi `<` taşımaz: her karakter bir kez okunur, süre boyla doğru orantılıdır. */
const BAGLANTI = /<a\s(?:[^<>"']|"[^"<]*"|'[^'<]*')*>/g;
const SATIR_SINIFI = /\sclass="mevzuatBaslik[\s"]/;
/** `(17.11.2026 - 11601)`; tire türü, boşluk ve ayraç yazımı değişir. */
const BAS = /^\(\s?([0-9]{2})[./]([0-9]{2})[./]([0-9]{4})\s?[-–—]\s?([0-9]{1,5})\s?\)\s*/;
const BELGE = /^\/Mevzuat\/(DokumanGetir|Detay)\/([0-9]{1,7})$/;
const TURLER: readonly (readonly [RegExp, string])[] = [
  [/genelge/iu, "GENELGE"],
  [/rehber/iu, "REHBER"],
  [/kurul karar|karar[ıi]$/iu, "KURUL_KARARI"],
  [/tebli[ğg]/iu, "TEBLIG"],
  [/yönetmel[iİ]/iu, "YONETMELIK"],
];
const DURUM: Readonly<Partial<Record<BddkBolumu, readonly [harf: string, tur: string, ek: string]>>> = {
  taslak: ["t", "TASLAK", " (taslak; yürürlükte değildir)"],
  mulga: ["m", "MULGA", " (mülga; yürürlükten kalkmıştır)"],
};

export function bddkSatirlari(html: string, bolum: BddkBolumu): { ogeler: KurumBelgesi[]; okunamayan: number } {
  const gorunen = html.replace(YORUM, " ");
  const ogeler = new Map<string, KurumBelgesi>();
  let okunamayan = 0;
  for (const e of gorunen.matchAll(BAGLANTI)) {
    if (!SATIR_SINIFI.test(e[0])) continue;
    const bas = e.index + e[0].length;
    const ic = gorunen.slice(bas, bas + 2_004);
    const son = ic.indexOf("</a>");
    const href = /\shref="([^"<>]*)"/.exec(e[0])?.[1]?.replaceAll("&amp;", "&").trim() ?? "";
    const yazi = son < 0 ? "" : htmlMetne(ic.slice(0, son)).replace(/\s+/g, " ").trim();
    const url = href !== "" && URL.canParse(href, bddkListeAdresi(bolum)) ? new URL(href, bddkListeAdresi(bolum)) : null;
    if (url === null || yazi === "" || (url.protocol !== "https:" && url.protocol !== "http:")) {
      okunamayan += 1;
      continue;
    }
    url.protocol = "https:";
    const belge = url.hostname === "www.bddk.org.tr" ? BELGE.exec(url.pathname) : null;
    const e2 = BAS.exec(yazi);
    const ad = (e2 === null ? yazi : yazi.slice(e2[0].length)).trim();
    const durum = DURUM[bolum];
    const harf = durum?.[0] ?? "d";
    // `Detay` numarası belge numarası değildir: kimliğinden `DokumanGetir` istenmesin.
    const dokuman = belge?.[1] === "DokumanGetir" ? belge[2] : undefined;
    const parca = dokuman === undefined ? dosyaKimligi(url.href) : null;
    const no = dokuman !== undefined ? `${harf}${dokuman}` : parca === null ? null : `b${parca}`;
    if (no === null || ad === "") {
      okunamayan += 1;
      continue;
    }
    // Karar listesinin günlü ve numaralı satırı Kurul kararıdır: adındaki «Rehber», «Tebliğ» şirketin adı ya da kararın konusu olabilir.
    const kararListesi = bolum === "karar" || bolum === "karar_rg_disi";
    const tur = durum?.[1] ?? (kararListesi && e2 !== null ? "KURUL_KARARI" : (TURLER.find(([kalip]) => kalip.test(ad))?.[1] ?? (kararListesi ? "KURUL_KARARI" : "BELGE")));
    const kimlik = `bddk:${no}`;
    if (ogeler.has(kimlik)) continue;
    ogeler.set(
      kimlik,
      KurumBelgesi.parse({
        tip: "kurum_belgesi",
        kaynak: "bddk",
        kimlik,
        kurum: ayar.kurum,
        tur: `BDDK_${tur}`,
        sayi: e2?.[4] ?? null,
        tarih: e2 === null ? null : trTarihOku(`${e2[1]}.${e2[2]}.${e2[3]}`),
        baslik: `${ad}${durum?.[2] ?? ""}`,
        metin_durumu: url.hostname !== "www.bddk.org.tr" ? "verilmiyor" : dokuman !== undefined ? "acilabilir" : "okunamadi",
        resmi_link: url.href,
        tr_uri: `tr://kurul/bddk/${no}`,
      }),
    );
  }
  return { ogeler: [...ogeler.values()], okunamayan };
}

export const bddkAdaptoru: Adaptor = {
  ...temel,
  islemler: {
    ...temel.islemler,
    ara: async (istemci, govde) => {
      const bolum = (govde["bolum"] ?? "karar") as BddkBolumu;
      if (!Object.hasOwn(BDDK_LISTELERI, bolum) || Object.keys(govde).some((alan) => alan !== "bolum")) throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak"); // adres yalnız bilinen listeden kurulur
      const yanit = await istemci.metinAl("GET", bddkListeAdresi(bolum), { islem: "ara", basliklar: { accept: "text/html,application/xhtml+xml;q=0.9" }, yonlendirmeAzami: 0 });
      const { ogeler, okunamayan } = bddkSatirlari(yanit.metin, bolum);
      if (ogeler.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", okunamayan === 0 ? "liste_bos" : "liste_ogeleri_okunamadi");
      return AramaSonucu.parse({ ogeler, toplam: ogeler.length, uyarilar: okunamayan === 0 ? [] : ["ayristirma_kaymasi_olasi"], ...(okunamayan === 0 ? {} : { okunamayan_satir: okunamayan }) });
    },
  },
};
