// Listesini sayfada değil veri ucunda (JSON) veren kurum: `KurumEki.uc` (`src/kaynak/adaptorler/liste-belge.ts`). Ağ yoktur; ayar RTÜK'ünkidir, uç ve satırlar uydurmadır.

import { expect, test } from "vitest";

import { kararKunyesi, listeBelgeAdaptoru, type KurumEki, type ListeSatiri } from "../../../src/kaynak/adaptorler/liste-belge";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { listeAyari } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import type { AramaSonucu, Belge, Kunye } from "../../../src/tipler";
import { html, istemciYap, yonlendir } from "../yardimci";

const UC = "https://www.rtuk.gov.tr/veri/kararlar?dil=0";
const DETAY = "https://www.rtuk.gov.tr/UstKurulKarar/Detay";
type Oge = { no: string; ad: string; adres?: string };

const EK: KurumEki = {
  kunye: kararKunyesi,
  uc: {
    adres: UC,
    form: (arama, sayfa) => ({ bas: String((sayfa - 1) * 2), KararMetin: "", ...arama }),
    satirlar: (yanit) => {
      let veri: { toplam: number | null; ogeler: Oge[] };
      try {
        veri = JSON.parse(yanit) as typeof veri;
      } catch {
        throw new AdaptorHatasi("ayristirma_kaymasi", "liste_json_degil");
      }
      const satirlar = veri.ogeler.map((o, i): ListeSatiri => ({ sayi: o.no, esas: null, tarih: null, konu: o.ad, adres: o.adres ?? `${DETAY}/${i + 1}`, metin: "" }));
      return { satirlar, toplam: veri.toplam };
    },
  },
};
const yanit = (toplam: number | null, ...ogeler: Oge[]): Response => html(JSON.stringify({ toplam, ogeler }));
function cagir(islem: "ara" | "getir", y: Response, govde: Record<string, unknown> = {}) {
  const { istemci, ag } = istemciYap("rtuk", y);
  return { sonuc: listeBelgeAdaptoru("rtuk", listeAyari("rtuk", manifestler)!, EK).islemler[islem]!(istemci, govde), ag };
}
const ara = (y: Response, govde?: Record<string, unknown>) => {
  const { sonuc, ag } = cagir("ara", y, govde);
  return { sonuc: sonuc as Promise<AramaSonucu>, ag };
};
const hata = (s: Promise<AramaSonucu | Belge>): Promise<unknown> => s.then(() => "hata yok", (e: AdaptorHatasi) => [e.sebep, e.ayrinti]);
const IKI: Oge[] = [
  { no: "2026/45-5", ad: "Örnek konu" },
  { no: "2026/45-4", ad: "Başka konu" },
];

test("json_yanittan_iki_satir: toplam ucun yazdığıdır", async () => {
  const { sonuc, ag } = ara(yanit(37, ...IKI));
  const s = await sonuc;
  expect((s.ogeler as Kunye[]).map((k) => [k.kimlik, k.daire, k.resmi_link])).toEqual([
    ["rtuk:2026-45-5", "Örnek konu", `${DETAY}/1`],
    ["rtuk:2026-45-4", "Başka konu", `${DETAY}/2`],
  ]);
  expect([s.toplam, s.uyarilar]).toEqual([37, []]);
  // Arama yazılmasa da form gider; listenin okura gösterilen sayfası istenmez.
  expect(ag.istekler.map((i) => [i.yontem, i.url, new TextDecoder().decode(i.govde!)])).toEqual([["POST", UC, "bas=0&KararMetin="]]);
  expect([ag.istekler[0]!.basliklar.get("content-type"), ag.istekler[0]!.basliklar.get("x-requested-with")]).toEqual(["application/x-www-form-urlencoded", "XMLHttpRequest"]);
});

test("aramanın alanları ve sayfa numarası forma gider", async () => {
  const { sonuc, ag } = ara(yanit(5, ...IKI), { metin: "örnek & söz", sayfa: 3 });
  await sonuc;
  expect(Object.fromEntries(new URLSearchParams(new TextDecoder().decode(ag.istekler[0]!.govde!)))).toMatchObject({ bas: "4", KararMetin: "örnek & söz" });
  expect(ag.istekler[0]!.url).toBe(UC);
});

test("bozuk_json_kaymadir; yönlendirme izlenmez", async () => {
  expect(await hata(ara(html("<html>bakım</html>")).sonuc)).toEqual(["ayristirma_kaymasi", "liste_json_degil"]);
  const { sonuc, ag } = ara(yonlendir(302, "https://www.rtuk.gov.tr/"));
  expect(await hata(sonuc)).toEqual(["ayristirma", "cok_fazla_yonlendirme"]);
  expect(ag.cagri).toBe(1);
});

test("adresi belge kalıbına uymayan satır verilmez, uyarı düşer", async () => {
  for (const adres of ["https://baska.example.com/UstKurulKarar/Detay/9", `${DETAY}/`, "javascript:void(0)", ""]) {
    const s = await ara(yanit(2, { ...IKI[0]!, adres }, IKI[1]!)).sonuc;
    expect([(s.ogeler as Kunye[]).map((k) => k.kimlik), s.uyarilar], adres).toEqual([["rtuk:2026-45-4"], ["ayristirma_kaymasi_olasi"]]);
    expect(await hata(ara(yanit(1, { ...IKI[0]!, adres })).sonuc), adres).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
  }
});

test("boş yanıt: listede kayma, aramada kuşkulu 0, sonraki sayfada listenin sonu", async () => {
  expect(await hata(ara(yanit(0)).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
  expect(await hata(ara(yanit(37)).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
  expect(await hata(ara(yanit(37), { metin: "örnek" }).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]); // uç sonuç olduğunu yazıyor
  expect(await ara(yanit(null), { metin: "örnek" }).sonuc).toMatchObject({ ogeler: [], toplam: 0, uyarilar: ["ayristirma_kaymasi_olasi"] });
  expect(await hata(ara(yanit(37), { sayfa: 20 }).sonuc)).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
});
