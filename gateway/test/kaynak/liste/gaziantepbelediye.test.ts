// Gaziantep Büyükşehir Belediyesi yönetmelikleri: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Kutunun yapısı (uzantı, ad, «Görüntüle» ve «İndir»; belgeler başka ana makinede) 25 Aralık 2026'da kaydedilen
// sayfanınkidir; içerik uydurmadır.

import { expect, test } from "vitest";

import { adaptorBul } from "../../../src/kaynak/kayit";
import { pdfKur } from "../pdf-kur";
import { docxYap } from "../../yardimci/docx-yap";
import { bayt, istemciYap } from "../yardimci";
import { arac, BELEDIYE_NOTU, kimlikler, listele, metniAc, metniKapali, notlar, sayac, sayacOgeyeEsit } from "./duzen";

const KURUM = "gaziantepbelediye";
metniKapali(KURUM);
const LISTE = "https://www.gaziantep.bel.tr/tr/mevzuatlar";
const DOSYA = "https://dosya.gaziantep.bel.tr/uploads/";

const belge = (ad: string, href: string, { uzanti = "PDF", ikinci = href } = {}): string => `<li class="flex flex-col gap-3">
    <div class="flex min-w-0 flex-1"><span class="grid size-10" aria-hidden="true"> ${uzanti} </span> <span class="min-w-0 leading-snug font-medium"> ${ad} </span></div>
    <div class="flex shrink-0 gap-2"><a href="${href}" target="_blank" rel="noopener"><i class="ti ti-eye"></i> Görüntüle </a> <a href="${ikinci}" download><i class="ti ti-download"></i> İndir </a></div></li>`;
const kutu = (tur: string, baslik: string, ...belgeler: string[]): string =>
  `<dialog class="modal"><header><div class="min-w-0 flex-1"><p>${tur}</p><h3 class="mt-0.5 leading-snug"> ${baslik} </h3></div><form method="dialog"><button aria-label="Kapat"></button></form></header><ul>${belgeler.join("")}</ul></dialog>`;
const sayfa = (...kutular: string[]): string =>
  `<!DOCTYPE html><html><body><nav><a href="/tr/mevzuatlar">Yönetmelikler</a></nav><h1>Mevzuat</h1>${kutular.join("")}<footer><a href="${DOSYA}2024/01/ornek-aydinlatma-metni.pdf">Aydınlatma Metni</a><p>&copy; 2026 Örnek</p></footer></body></html>`;
const TEFTIS = belge("Örnek Teftiş Kurulu Başkanlığı Yönetmeliği", `${DOSYA}new/2026/6/a2077356_original.PDF`);
const IMAR = belge("Örnek Belediyesi İmar Yönetmeliği", `${DOSYA}2023/11/imar31102023-1.pdf`);
const MALI = belge("MALİ HİZMETLER YÖNETMELİK", `${DOSYA}2020/08/mali-hizmetler.pdf`);
const UC = [kutu("YÖNETMELİKLER", "Teftiş", TEFTIS), kutu("YÖNETMELİKLER", "İmar", IMAR), kutu("YÖNETMELİKLER", "Mali", MALI)];
const KANUN = kutu("KANUNLAR", "5393 nolu Belediye Kanunu", belge("5393 nolu Belediye Kanunu", `${DOSYA}2020/06/5393-belediye-kanunu.pdf`), belge("5393 nolu Belediye Kanunu", `${DOSYA}2020/06/5393-belediye-kanunu.doc`, { uzanti: "DOC" }));
const pdf = (...satirlar: string[]) => (): Response => bayt(pdfKur([{ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) }]));

test("ad_satirdan_okunur: bağlantı «Görüntüle» derken başlık yönetmeliğin adıdır; belge öbür ana makinededir", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...UC), 3);
  expect(s.ogeler.map((o) => o.baslik)).toEqual(["Örnek Teftiş Kurulu Başkanlığı Yönetmeliği", "Örnek Belediyesi İmar Yönetmeliği", "MALİ HİZMETLER YÖNETMELİK"]);
  expect(s.ogeler[1]).toMatchObject({ tip: "kurum_belgesi", kurum: "Gaziantep Büyükşehir Belediyesi", tur: "GAZIANTEP_BELEDIYE_YONETMELIGI", sayi: null, tarih: null, metin_durumu: "verilmiyor", resmi_link: `${DOSYA}2023/11/imar31102023-1.pdf` });
  expect(s.ogeler[1]!.kimlik).toMatch(/^gaziantepbelediye:bimar31102023-1-[a-z0-9]{8}$/);
});

test("goruntule_ve_indir_tek_belge: aynı belgeye iki bağlantı tek ögedir, uyarı düşmez", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...UC), 3);
  expect(new Set(s.ogeler.map((o) => o.resmi_link)).size).toBe(3);
  expect(new Set(s.ogeler.map((o) => o.kimlik)).size).toBe(3);
});

test("buyuk_harfli_uzanti: `.PDF` belge sayılır, kimliğiyle ve adresiyle geri bulunur", async () => {
  const d = arac(KURUM, sayfa(...UC));
  const { ogeler } = await listele(KURUM, sayfa(...UC));
  expect(ogeler[0]!.resmi_link).toBe(`${DOSYA}new/2026/6/a2077356_original.PDF`);
  for (const o of ogeler) for (const kimlik of [o.kimlik, o.tr_uri!]) for (const z of [await d.getir(kimlik), await d.ara({ sorgu: kimlik })]) expect([z.durum, kimlikler(z)], kimlik).toEqual(["sonuc_var", [o.kimlik]]);
});

test("kanun_kopyasi_listelenmez: kanun ve aydınlatma metni öge de okunamayan satır da değildir; not kanun için yol gösterir", async () => {
  for (const kutular of [[KANUN, ...UC], [UC[0]!, KANUN, UC[1]!, UC[2]!], [...UC, KANUN]]) {
    const s = await sayacOgeyeEsit(KURUM, sayfa(...kutular), 3);
    expect(JSON.stringify(s.ogeler)).not.toMatch(/kanun|aydinlatma/i);
  }
  const d = arac(KURUM, sayfa(...UC, KANUN));
  const z = await d.ara({ sorgu: "5393 sayılı Belediye Kanunu" });
  expect(JSON.stringify(z.sonuclar)).not.toMatch(/kanun/i);
  expect(notlar(z)).toContain("Sayfadaki kanun kopyaları alınmadı; güncel metin mevzuat_ara'da");
});

test("dusen_satir_soylenir: bağlantıları bozulan yönetmelik sayılır, adı komşusuna geçmez", async () => {
  for (const href of ["#", "/ornek-sayfa", "https://baska.example/uploads/x.pdf"]) {
    for (const yer of [0, 1, 2]) {
      const kutular = [...UC];
      kutular.splice(yer, 1, kutu("YÖNETMELİKLER", "Bozuk", belge("Bozuk Kutunun Yönetmeliği", href)));
      expect(sayac(KURUM, sayfa(...kutular))).toBe(3);
      const s = await listele(KURUM, sayfa(...kutular));
      expect(s, `${href} ${yer}`).toMatchObject({ toplam: 2, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
      expect(JSON.stringify(s.ogeler)).not.toContain("Bozuk");
    }
  }
  // Tek bağlantısı bozulan satır ötekinden okunur.
  const mali = `${DOSYA}2020/08/mali-hizmetler.pdf`;
  for (const [href, ikinci] of [[mali, "#"], ["#", mali]] as const) {
    const { ogeler } = await sayacOgeyeEsit(KURUM, sayfa(UC[0]!, UC[1]!, kutu("YÖNETMELİKLER", "Mali", belge("Örnek Mali Yönetmelik", href, { ikinci }))), 3);
    expect(ogeler[2]).toMatchObject({ baslik: "Örnek Mali Yönetmelik", resmi_link: mali });
  }
  // Düğmenin sözü ya da uzantının yazımı değişirse de satır sessiz düşmez.
  for (const [eski, yeni] of [[" Görüntüle ", " Aç "], [" PDF ", " ODT "]] as const) expect(await listele(KURUM, sayfa(UC[0]!, UC[1]!, UC[2]!.replace(eski, yeni))), yeni).toMatchObject({ toplam: 2, okunamayan_satir: 1 });
  const d = arac(KURUM, sayfa(UC[0]!, UC[1]!, kutu("YÖNETMELİKLER", "Mali", belge("Örnek Mali Yönetmelik", "#"))));
  expect(notlar(await d.ara())).toContain(`listede 3 satır var, 1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
  expect(await d.ara({ sorgu: "mali" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
});

test("belediyenin adı ve belgenin türü başlıkta aranmaz; kısa listede eşleşmeyen sorgu bunu söyler", async () => {
  const d = arac(KURUM, sayfa(...UC));
  const imar = (await listele(KURUM, sayfa(...UC))).ogeler[1]!.kimlik;
  for (const sorgu of ["imar yönetmeliği", "Gaziantep imar yönetmeliği", "GAZİANTEP BÜYÜKŞEHİR BELEDİYESİ İMAR YÖNETMELİĞİ", "Antep Belediyesinin imar yönetmelikleri"]) expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual([imar]);
  expect(notlar(await d.ara({ sorgu: "zabıta" }))).toContain("eşleşme sayılmaz");
});

test("yururluk_belediyeden: söz her yanıttadır; belgelerin ana makinesine istek gitmez", async () => {
  const d = arac(KURUM, sayfa(...UC));
  const { ogeler } = await listele(KURUM, sayfa(...UC));
  for (const z of [await d.ara(), await d.ara({ sorgu: "imar" }), await d.ara({ sorgu: "olmayan konu" }), await d.getir(ogeler[1]!.kimlik), await d.getir("gaziantepbelediye:bimar-00000000"), await arac(KURUM, "<html></html>").ara()]) expect(notlar(z)).toContain(BELEDIYE_NOTU);
  expect(new Set(d.istekler())).toEqual(new Set([LISTE]));
  const { istemci, ag } = istemciYap(KURUM, () => new Response("yok", { status: 404 }));
  await expect(adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres: ogeler[1]!.resmi_link })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
  expect(ag.cagri).toBe(0);
});

test("metin açıkken: belge kendi ana makinesinden okunur; «Hizmete Özel» yazanın metni verilmez", async () => {
  metniAc(KURUM);
  const { ogeler } = await listele(KURUM, sayfa(...UC));
  const d = arac(KURUM, sayfa(...UC), pdf("ÖRNEK İMAR YÖNETMELİĞİ", "MADDE 1- Örnek hüküm, ornek@ornek.test"));
  const z = await d.getir(ogeler[1]!.kimlik);
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik: ogeler[1]!.kimlik, metin_durumu: "acilabilir" } }] });
  expect(z.belgeler[0]!.metin).toContain("MADDE 1- Örnek hüküm, [EPOSTA]");
  expect(notlar(z)).toContain(BELEDIYE_NOTU);
  expect(d.istekler()).toEqual([LISTE, `${DOSYA}2023/11/imar31102023-1.pdf`]);

  const damgali = await arac(KURUM, sayfa(...UC), pdf("ÖRNEK YÖNETMELİK", "Hizmete Özel", "MADDE 1- Örnek hüküm")).getir(ogeler[1]!.kimlik);
  expect(damgali).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ metin_durumu: "okunamadi" }] });
  expect(JSON.stringify(damgali)).not.toContain("Örnek hüküm");

  // Word belgesinin üst bilgisi okunmaz, oradaki damga görülemez: metni verilmez.
  const word = await arac(KURUM, sayfa(...UC), () => bayt(docxYap(["MADDE 1- Örnek hüküm"]))).getir(ogeler[1]!.kimlik);
  expect(word).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ metin_durumu: "okunamadi" }] });
  expect(JSON.stringify(word)).not.toContain("Örnek hüküm");
  expect(notlar(word)).toContain("gizlilik damgası denetlenemedi, metni verilmedi");
});

test("metnin_guncelligi: son değişiklik günü yalnız belgenin kendi notundan okunur; not yoksa bilinmediği söylenir", async () => {
  metniAc(KURUM);
  const { kimlik } = (await listele(KURUM, sayfa(...UC))).ogeler[1]!;
  const YOK = `${kimlik}: metnin güncelliği listede yazmıyor`;
  const guncel = (gun: string): string => `${kimlik}: metinde yazan son değişiklik notu ${gun} tarihli; sonraki değişiklik işlenmemiş olabilir`;
  for (const [satirlar, beklenen] of [
    [["(Değişik ibare:RG-12/8/2023-32277) Örnek hüküm.", "(25/07/2019 tarihinde; Bakanlık tarafından eklenmiştir.)"], guncel("12.08.2023")],
    [["(Ek:RG-3/2/2021-31384) Örnek hüküm.", "(31/12/2022 ve 12/05/2023 tarihinde Bakanlık", "tarafından değişiklik yapılmıştır.)"], guncel("12.05.2023")],
    // Değişiklik notu olmayan gün: dayanak, geçiş hükmü, kabul kararı.
    [["3/5/1985 tarihli ve 3194 sayılı İmar Kanunu", "1/7/2024 tarihine kadar uygulanır.", "Meclisin 13.12.2024 tarihli ve 665 sayılı kararı"], YOK],
    // Takvimde olmayan ve gelecekteki gün yazım hatasıdır.
    [["(Değişik:RG-32/8/2023-32277) (Değişik:RG-12/8/2203-32277)"], YOK],
    [["MADDE 1- Örnek hüküm"], YOK],
  ] as const) {
    const d = arac(KURUM, sayfa(...UC), pdf("ÖRNEK İMAR YÖNETMELİĞİ", ...satirlar));
    for (const z of [await d.getir(kimlik), await d.kararGetir(kimlik)]) {
      expect(z.belgeler, satirlar[0]).toHaveLength(1);
      expect(z.sorgu_yorumu.notlar.filter((n) => /güncelliği|son değişiklik/.test(n)), satirlar[0]).toEqual([beklenen]);
    }
  }
  // Damga denetiminin sınırı yalnız metinle birlikte söylenir.
  const CEKINCE = "gizlilik damgası gözden kaçmış olabilir (resim damga, sıkışık üst bilgi); şüphede resmî belgeyi açın";
  const acik = arac(KURUM, sayfa(...UC), pdf("ÖRNEK", "MADDE 1- Örnek hüküm"));
  expect(notlar(await acik.getir(kimlik))).toContain(CEKINCE);
  expect(notlar(await acik.ara({}))).not.toContain(CEKINCE);
  expect(notlar(await arac(KURUM, sayfa(...UC), pdf("ÖRNEK", "Hizmete Özel")).getir(kimlik))).not.toContain(CEKINCE);
  // Metni gelmeyen belgede metnin günü de söylenmez.
  expect(notlar(await arac(KURUM, sayfa(...UC), pdf("ÖRNEK", "Hizmete Özel")).getir(kimlik))).not.toMatch(/güncelliği|son değişiklik/);
});

// Listedeki bir belge taranmıştır ve 12 MB'tan büyüktür.
const MIB = 1024 * 1024;
test("buyuk_taranmis_belge: 13 MB'lık belge istenir, metni resimde olduğundan künye ve resmî bağlantı gelir", async () => {
  metniAc(KURUM);
  const { kimlik, resmi_link } = (await listele(KURUM, sayfa(...UC))).ogeler[0]!;
  const taranmis = pdfKur([{ resimler: [["Tarama", 0, 0, 595, 842]] }], { Tarama: { en: 2480, boy: 3508 } }, { Dolgu: " ".repeat(13 * MIB) });
  expect(taranmis.length).toBeGreaterThan(12 * MIB);
  const d = arac(KURUM, sayfa(...UC), () => bayt(taranmis));
  const z = await d.getir(kimlik);
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik, metin_durumu: "okunamadi", resmi_link }] });
  expect(notlar(z)).toContain("metni okunamadı: yazısı resimde kalmış olabilir; resmî bağlantıdan açın");
  expect(notlar(z)).toContain("Taranmış belgede yalnız künye ve bağlantı gelir");
  expect(d.istekler()).toEqual([LISTE, resmi_link]);
});

test("siniri_asan_belge: kapının okuyabildiğinden büyük belgeye «yok» denmez; nedeni, künyesi ve resmî bağlantısı gelir", async () => {
  metniAc(KURUM);
  const { kimlik, tr_uri, resmi_link } = (await listele(KURUM, sayfa(...UC))).ogeler[0]!;
  const d = arac(KURUM, sayfa(...UC), () => bayt(new Uint8Array(20 * MIB + 1).fill(0x20)));
  for (const z of [await d.getir(kimlik), await d.getir(tr_uri!), await d.kararGetir(kimlik)]) {
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik, metin_durumu: "okunamadi", resmi_link }] });
    expect(notlar(z)).toContain("belge 20 MB'tan büyük, metni okunmadı; resmî bağlantıdan açın");
    expect(notlar(z)).not.toMatch(/listede yok|bulunamadı|govde_cok_buyuk/);
  }
  // Başka hata künyeyle örtülmez: belge yerine sayfa geldi.
  expect(await arac(KURUM, sayfa(...UC), () => bayt(new TextEncoder().encode("<!DOCTYPE html><html><body>Bakım</body></html>"))).getir(kimlik)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma", sonuclar: [] });
});
