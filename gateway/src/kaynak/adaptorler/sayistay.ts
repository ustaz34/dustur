// Sayıştay daire kararları (`sources/sayistay.yaml`). Liste, sitenin kendi «Ara» düğmesinin isteğidir: önce form sayfası (jeton ve çerez), sonra DataTables ucuna POST (JSON). Jeton ve çerez yalnız o
// çağrıda bellekte durur; günlüğe, hataya, yanıta yazılmaz. Satırdaki karar parçası (`WEBKARARMETNI`) sorumlu ve görevli adı taşıyabilir: OKUNMAZ. Karar sayfası bu turda açılmaz (`metin: yok`).
// `getir` ortak yoldan (`liste-belge.ts`) `metin_verilmiyor` döner.

import { kurumKimligiCoz, listeAyari, sayistayIlamNosu, type ListeBelgeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { Kunye } from "../../tipler";
import { kurulUri } from "../../tr-uri";
import { AdaptorHatasi } from "../hata";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { listeBelgeAdaptoru, trTarihOku } from "./liste-belge";

const UC = "/DataTablesList";
const JETON = /name="__RequestVerificationToken"[^>]*?\svalue="([^"]+)"/;
/** Sayfanın betiğinin gönderdiği sütunlar ve `orderable` değerleri. */
const SUTUNLAR = [["YARGILAMADAIRESI", false], ["KARARTRH", true], ["KARARNO", true], ["YARGILAMADAIRESI", true], ["WEBKARARMETNI", false], ["", false]] as const;

function formKur(govde: Record<string, unknown>, satir: number, sayfa: number, jeton: string): string {
  const metin = (alan: string): string => (typeof govde[alan] === "string" ? (govde[alan] as string) : "");
  const ilam = sayistayIlamNosu(metin("metin"));
  const sutunlar = SUTUNLAR.flatMap(([ad, sirali], i) => [
    [`columns[${i}][data]`, ad],
    [`columns[${i}][name]`, ""],
    [`columns[${i}][searchable]`, "true"],
    [`columns[${i}][orderable]`, String(sirali)],
    [`columns[${i}][search][value]`, ""],
    [`columns[${i}][search][regex]`, "false"],
  ] as [string, string][]);
  return new URLSearchParams([
    ["draw", "1"],
    ...sutunlar,
    ["order[0][column]", "1"],
    ["order[0][dir]", "desc"],
    ["start", String((sayfa - 1) * satir)],
    ["length", String(satir)],
    ["search[value]", ""],
    ["search[regex]", "false"],
    ["KararlarDaireAra.YARGILAMADAIRESI", "Tüm Daireler"],
    // Site yalnız yılla süzer; gün aralığı dönen satırlarda denetlenir (`kurum-liste.ts`).
    ["KararlarDaireAra.KARARTRHBaslangic", metin("tarih_bas").slice(0, 4)],
    ["KararlarDaireAra.KARARTRHBitis", metin("tarih_bit").slice(0, 4)],
    ["KararlarDaireAra.ILAMNO", ilam ?? ""],
    ["KararlarDaireAra.KAMUIDARESITURU", ""],
    ["KararlarDaireAra.HESAPYILI", ""],
    ["KararlarDaireAra.WEBKARARKONUSU", ""],
    ["KararlarDaireAra.WEBKARARMETNI", ilam === null ? metin("metin") : ""],
    ["__RequestVerificationToken", jeton],
  ]).toString();
}

const yazi = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, 100) : "");
const rakam = (v: unknown): string => (/^[0-9]{1,9}$/.test(yazi(v)) ? yazi(v) : "");

/** Satır → künye. Kimlik sitenin satır kimliğidir: aynı karar numarası her madde için ayrı satırdır. Kimliği ya da numarası okunamayan satır `null`. */
function kunye(o: Record<string, unknown>, ayar: ListeBelgeAyari): Kunye | null {
  const id = rakam(o["Id"]);
  const no = kurumKimligiCoz("sayistay", rakam(o["KARARNO"]))?.sayi;
  if (id === "" || no == null) return null;
  const [daire, ilam, madde, yil] = [o["YARGILAMADAIRESI"], o["ILAMNO"], o["MADDENO"], o["HESAPYILI"]].map(rakam);
  const [konu, idare] = [yazi(o["WEBKARARKONUSU"]), yazi(o["KAMUIDARESITURU"])];
  const kunyesi = [
    daire && `${daire}. Daire`,
    konu,
    [ilam && `ilam no ${ilam}`, madde && `madde ${madde}`].filter(Boolean).join(", "),
    yil && `hesap yılı ${yil}`,
    idare && `idare türü: ${idare}`,
  ].filter(Boolean);
  return Kunye.parse({
    tip: "karar",
    kaynak: "sayistay",
    kimlik: `sayistay:k${id}`,
    tur: ayar.belge_turu,
    mahkeme: ayar.kurum,
    daire: kunyesi.join("; ") || null,
    esas_no: "",
    karar_no: no,
    karar_tarihi: trTarihOku(yazi(o["KARARTRH"])),
    resmi_link: `${ayar.adres}/Detay/${id}`,
    tr_uri: kurulUri("sayistay", `k${id}`),
  });
}

async function ara(ayar: ListeBelgeAyari, istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (["yil", "kimlik", "baslik", "sayi"].some((alan) => govde[alan] !== undefined)) throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak");
  const sayfa = typeof govde["sayfa"] === "number" ? govde["sayfa"] : 1;
  const satir = ayar.sayfa_satiri!;
  let veri: unknown;
  try {
    const bas = await istemci.metinAl("GET", ayar.adres, { islem: "ara", basliklar: { accept: "text/html" }, yonlendirmeAzami: 0 });
    const jeton = JETON.exec(bas.metin)?.[1];
    if (jeton === undefined) throw new AdaptorHatasi("ayristirma_kaymasi", "jeton_bulunamadi");
    const yanit = await istemci.jsonAl("POST", ayar.adres + UC, {
      islem: "ara",
      govde: formKur(govde, satir, sayfa, jeton),
      basliklar: { accept: "application/json", "content-type": "application/x-www-form-urlencoded", "x-requested-with": "XMLHttpRequest" },
      yonlendirmeAzami: 0,
    });
    veri = yanit.json;
  } finally {
    await istemci.kapat(); // çerez çağrıdan sonraya kalmaz
  }

  const { data, recordsFiltered } = (veri ?? {}) as { data?: unknown; recordsFiltered?: unknown };
  if (!Array.isArray(data) || !Number.isSafeInteger(recordsFiltered)) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_okunamadi");
  const yazan = recordsFiltered as number;
  const ogeler = data.flatMap((o) => kunye((o ?? {}) as Record<string, unknown>, ayar) ?? []);
  const arandi = ["metin", "tarih_bas", "tarih_bit"].some((alan) => govde[alan] !== undefined);
  if (ogeler.length === 0) {
    if (data.length > 0) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_ogeleri_okunamadi");
    if (sayfa > 1 && yazan > 0) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
    if (!arandi || yazan > 0) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_bos");
    return AramaSonucu.parse({ ogeler, toplam: 0, uyarilar: [] });
  }
  const okunamayan = data.length - ogeler.length;
  return AramaSonucu.parse({
    ogeler,
    toplam: Math.max(yazan, ogeler.length),
    uyarilar: okunamayan > 0 ? ["ayristirma_kaymasi_olasi"] : [],
    ...(okunamayan > 0 ? { okunamayan_satir: okunamayan } : {}),
  });
}

const AYAR = listeAyari("sayistay", manifestler)!;
const ortak = listeBelgeAdaptoru("sayistay", AYAR);
export const sayistayAdaptoru: Adaptor = { ...ortak, islemler: { ...ortak.islemler, ara: (istemci, govde) => ara(AYAR, istemci, govde) } };
