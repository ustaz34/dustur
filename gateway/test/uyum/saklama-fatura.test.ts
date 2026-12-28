// Fatura ve defter satırları (uyum ikinci tur, Görev 7). Düz Node, ağ yok.
//
// Üç saklama kuralı kilitli taslakken derleyici onlara bağlanan satırı reddeder; satırlar `kurallar/saklama/kayitlar.yaml` içinde kapalı («#+ ») durur. Burada satırlar açılmış, kurallar terfi etmiş
// sayılır ve yanıt gerçek araçla kurulur. Terfi commit'i satırları açınca bu testler değişmeden gerçek sözlükle koşar; açmayı unutan commit ilk testte düşer.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

import { gomuluUyumKaynagi, SAKLAMA_YANIT_BAYT_HEDEFI, uyumKontrolZarfi, YANIT_BAYT_HEDEFI, type UyumKaynagi } from "../../src/araclar/uyum";
import type { FederasyonBaglami } from "../../src/federasyon";
import type { SaklamaKaydi, UyumSaklama, UyumSonucu } from "../../src/tipler";
import { uyumDegerlendir } from "../../src/uyum/motor";
import { SaklamaSozlugu } from "../../src/uyum/saklama";
import { PROFIL_ALANLARI, ProjeProfili, type Kural } from "../../src/uyum/tipler";
import { DEPO_KOKU, incelemeNotuUzun } from "./yardimci";

const VERGI = "e_ticaret.kayit.vergi_defter_belge_saklama";
const TICARI = "e_ticaret.kayit.ticari_defter_belge_saklama";
const DIJITAL = "e_ticaret.kayit.ticari_belge_elektronik_saklama";
const ETICARET = "e_ticaret.kayit.bilgi_belge_saklama";
const UCU: readonly string[] = [VERGI, TICARI, DIJITAL];

const GOMULU = gomuluUyumKaynagi();
const YAML = readFileSync(join(DEPO_KOKU, "kurallar", "saklama", "kayitlar.yaml"), "utf-8").replace(/\r\n/g, "\n");
const KAPALI_SATIR = /^( *)#\+ /gm;
const SILINECEK_SATIR = /^.*# terfide silinir\n/gm;
const SOZLUK = SaklamaSozlugu.parse(parse(YAML.replace(SILINECEK_SATIR, "").replace(KAPALI_SATIR, "$1")));

/** Terfi etmiş hâli: `kural-dogrula`nın yazacağı alanlar da doludur, yanıtın boyu gerçeğe uyar. */
const terfiEtmis = (k: Kural): Kural => {
  const { terfi_kilidi: _kilit, ...kural } = k;
  const dogrulanmis = { metin_sha256: "a".repeat(64), dogrulama_tarihi: "2026-12-15", dogrulama_kaynagi: "arsiv_tohum" } as const;
  return {
    ...kural,
    durum: "ajan_incelemeli",
    celiski_taramasi: "kismi",
    dayanaklar: k.dayanaklar.map((d) => ({ ...d, ...dogrulanmis })),
    ...(k.istisnalar === undefined ? {} : { istisnalar: k.istisnalar.map((i) => ({ ...i, dayanak: { ...i.dayanak, ...dogrulanmis } })) }),
  };
};
const TERFILI: UyumKaynagi = { ...GOMULU, katalog: { ...GOMULU.katalog, kurallar: GOMULU.katalog.kurallar.map((k) => (UCU.includes(k.kimlik) ? terfiEtmis(k) : k)) }, saklama: SOZLUK };
const ONCEKI: UyumKaynagi = { ...GOMULU, katalog: { ...GOMULU.katalog, kurallar: GOMULU.katalog.kurallar.filter((k) => !UCU.includes(k.kimlik)) } };

type Profil = Record<string, unknown>;
const PROFILLER: [string, Profil][] = (JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "uyum-profilleri.json"), "utf-8")) as { profiller: { kimlik: string; profil: Profil }[] }).profiller.map((p) => [
  p.kimlik.slice(0, 3),
  p.profil,
]);
const BILINMEYEN: Profil = Object.fromEntries(PROFIL_ALANLARI.map((a) => [a, "bilinmiyor"]));
const profil = (no: string, isletme_turu?: string): Profil => ({ ...PROFILLER.find(([ad]) => ad === no)![1], ...(isletme_turu === undefined ? {} : { isletme_turu }) });
const eticaretMi = (p: Profil): boolean => p.elektronik_ticaret === true || p.aracilik_hizmeti === true;
/** Yirmi örnek profil, işletme türü yazılmamış ve dört değeriyle. */
const TURLER = [undefined, "sirket", "tacir_sahis", "esnaf_serbest_meslek", "yok"] as const;
const HALLER: [string, Profil][] = TURLER.flatMap((t) => PROFILLER.map(([no]): [string, Profil] => [`${no}${t === undefined ? "" : ` ${t}`}`, profil(no, t)]));

const SIMDI = Date.UTC(2026, 11, 24, 9);
const CTX = { env: {}, manifestler: {}, saat: { simdi: () => SIMDI, bekle: async () => undefined } } as unknown as FederasyonBaglami;
const bayt = (x: unknown): number => Buffer.byteLength(JSON.stringify(x), "utf-8");
const sor = async (p: Profil, sorular: string[], kaynak = TERFILI) => {
  const zarf = await uyumKontrolZarfi(CTX, { profil: p, ...(sorular.length === 0 ? {} : { sorular }) }, kaynak);
  return { zarf, s: zarf.sonuclar[0] as UyumSonucu };
};
const SAKLAMA = "ne_kadar_saklanir";
const VERI_YERI = "veri_nerede_durabilir";
const saklama = async (p: Profil): Promise<UyumSaklama> => (await sor(p, [SAKLAMA])).s.saklama!;
const kayit = (s: UyumSaklama, ad: string): SaklamaKaydi | undefined => s.kayitlar.find((k) => k.kayit === ad);
const sureler = (k: SaklamaKaydi | undefined): string[] => k!.sureler.map((s) => `${s.kimlik.split(".").at(-1)} ${s.rol} ${s.deger} ${s.birim} ${s.baslangic} ${s.dayanak_tr_uri.map((u) => u.replace("tr://kanun/", "")).join(" ")}${s.bekliyor ? " ?" : ""}`);

const DEFTER_TUTAN = "vergi_defter_belge_saklama en_az 5 yil ilgili_olunan_yili_izleyen_takvim_yilinin_basi 213/m253";
const DEFTER_TUTMAYAN = "vergi_defter_belge_saklama en_az 5 yil duzenlenme_tarihini_izleyen_takvim_yilinin_basi 213/m254";
const TACIR = "ticari_defter_belge_saklama en_az 10 yil son_kayit_hazirlama_yazisma_veya_belge_takvim_yilinin_bitisi 6102/m82/f5 6102/m82/f6";
const ETICARET_SURESI = "bilgi_belge_saklama en_az 10 yil is_veya_islemin_gerceklestigi_tarih 6563/m11/f3";
/** Sipariş satırında ticari süre her kayda işlemez (6102 m.82/1): yalnız tacirin yazışmasına ve defter kaydının dayandığı belgeye. */
const TICARI_KAPSAM = "ticari_defter_belge_saklama yalnız tacirin defter kaydının dayandığı belge ve ticari yazışması içindir.";

/** Fatura ve defter satırında 6563 süresi yalnız e-ticaret işine, faturada 6102 süresi yalnız tacirin defter kaydının dayandığı belgeye işler: satır her kaydı kapsar, bağ kapsamaz. */
const FATURA_KAPSAMLARI = ["ticari_defter_belge_saklama yalnız tacirin defter kaydının dayandığı belge (fatura gibi) içindir.", "bilgi_belge_saklama yalnız elektronik ticaret işine ilişkin fatura ve belge içindir."];
const DEFTER_KAPSAMI = "bilgi_belge_saklama yalnız elektronik ticaret işine ilişkin defter kaydı, yazışma ve belge içindir.";

/** Yanıtta adı geçen kurallar: tam kayıt, özet ve grup listesi. */
const gruplar = (s: UyumSonucu) => [...s.yukumlulukler_gruplari, ...s.kosullu_gruplari];
const kayitli = (s: UyumSonucu): string[] => [...s.yukumlulukler, ...s.kosullu, ...s.yukumlulukler_ozeti, ...s.kosullu_ozeti].map((r) => r.kimlik);
const adlar = (s: UyumSonucu): Set<string> => new Set([...kayitli(s), ...gruplar(s).flatMap((g) => g.kimlikler)]);
const donen = (p: Profil, kaynak: UyumKaynagi): string[] => {
  const d = uyumDegerlendir(kaynak.katalog, ProjeProfili.parse(p), { simdi: new Date(SIMDI) });
  return [...d.yukumlulukler, ...d.kosullu].map((r) => r.kimlik);
};

describe("kapalı satırlar", () => {
  test("satirlar_kurallarla_birlikte_acilir: kural taslakken satır kapalıdır, terfi edince kapalı satır ve «terfide silinir» satırı kalmaz", () => {
    const taslak = GOMULU.katalog.kurallar.filter((k) => UCU.includes(k.kimlik)).map((k) => k.durum === "taslak");
    expect(new Set(taslak).size, "üçü birlikte terfi eder").toBe(1);
    expect([KAPALI_SATIR.test(YAML), SILINECEK_SATIR.test(YAML)]).toEqual([taslak[0], taslak[0]]);
  });

  test("acilan_satirlar_gecerlidir: parametre ve dayanak kuralındadır, adda rakam yoktur; kuralsız listede fatura ve defterin yalnız elektronik usulü kalır", () => {
    const yeni = SOZLUK.kayitlar.filter((k) => ["eticaret_islem_kaydi", "fatura_ve_vergi_belgesi", "ticari_defter"].includes(k.kayit));
    expect(yeni.map((k) => k.kurallar.map((b) => b.kimlik))).toEqual([[ETICARET, TICARI], [VERGI, TICARI, ETICARET], [VERGI, TICARI, ETICARET]]);
    for (const { ad, kurallar } of yeni) {
      expect(ad).not.toMatch(/\p{N}/u);
      for (const bag of kurallar) {
        const kural = TERFILI.katalog.kurallar.find((k) => k.kimlik === bag.kimlik)!;
        for (const p of bag.parametreler) {
          expect(kural.parametreler.map((x) => x.ad), `${bag.kimlik} ${p.ad}`).toContain(p.ad);
          expect(kural.dayanaklar.map((d) => d.tr_uri), `${bag.kimlik} ${p.ad}`).toEqual(expect.arrayContaining(p.dayanaklar));
        }
      }
    }
    expect(SOZLUK.kuralsiz.filter((k) => /fatura|defter/i.test(k.ad)).map((k) => k.adres)).toEqual(["tr://kanun/213/mukerrer-m242"]);
  });
});

describe("fatura ve defter yanıtı", () => {
  test("fatura_dort_sure_verir_tek_sayi_vermez: pazaryeri şirketinde üç kuraldan; işletme türü yazılmamışsa kesin olan yalnız e-ticaret süresidir", async () => {
    const f = kayit(await saklama(profil("p03", "sirket")), "fatura_ve_vergi_belgesi")!;
    expect([f.durum, f.en_az, f.en_cok]).toEqual(["birden_cok_baslangic", null, null]);
    expect(sureler(f)).toEqual([DEFTER_TUTAN, DEFTER_TUTMAYAN, TACIR, ETICARET_SURESI]);
    expect(f.aciklama).toContain("En az sürelerin hepsi dolmadan silmeyin.");

    const k = kayit(await saklama(profil("p03")), "fatura_ve_vergi_belgesi")!;
    expect([k.durum, k.en_az, k.netlestiren_alanlar]).toEqual(["kosullu", null, ["isletme_turu"]]);
    expect(sureler(k)).toEqual([`${DEFTER_TUTAN} ?`, `${DEFTER_TUTMAYAN} ?`, `${TACIR} ?`, ETICARET_SURESI]);
    expect(k.aciklama).toContain(`Kesin olan süre: ${ETICARET}.`);
  });

  test("ticari_defter_sureleri: tacirde vergi ve ticari süre; esnafta yalnız vergi süresi, dönmeyen kurallar adıyla yazar", async () => {
    for (const t of ["sirket", "tacir_sahis"]) {
      const d = kayit(await saklama(profil("p06", t)), "ticari_defter")!;
      expect([d.durum, d.en_az], t).toEqual(["birden_cok_baslangic", null]);
      expect(sureler(d), t).toEqual([DEFTER_TUTAN, TACIR]);
    }
    const e = kayit(await saklama(profil("p06", "esnaf_serbest_meslek")), "ticari_defter")!;
    expect([e.durum, e.en_az, sureler(e)]).toEqual(["tek_sure", { deger: 5, birim: "yil" }, [DEFTER_TUTAN]]);
    expect(e.aciklama).toContain(`Bu profilde dönmeyen kural: ${TICARI}, ${ETICARET}; bu, saklama gerekmediği anlamına gelmez.`);
  });

  test("internetten_satanin_defteri_bes_yilda_silinmez: 6563 m.11/3 defteri de sayar; esnafa tek süre verilmez, e-ticaret süresi işletme türü yazmasa da kesindir", async () => {
    const e = kayit(await saklama(profil("p03", "esnaf_serbest_meslek")), "ticari_defter")!;
    expect([e.durum, e.en_az, sureler(e)]).toEqual(["birden_cok_baslangic", null, [DEFTER_TUTAN, ETICARET_SURESI]]);
    expect(e.aciklama).toContain("En az sürelerin hepsi dolmadan silmeyin.");
    expect(sureler(kayit(await saklama(profil("p03", "sirket")), "ticari_defter"))).toEqual([DEFTER_TUTAN, TACIR, ETICARET_SURESI]);
    const k = kayit(await saklama(profil("p03")), "ticari_defter")!;
    expect([k.durum, sureler(k)]).toEqual(["kosullu", [`${DEFTER_TUTAN} ?`, `${TACIR} ?`, ETICARET_SURESI]]);
    expect(k.aciklama).toContain(`Kesin olan süre: ${ETICARET}.`);
  });

  test("siparis_kaydi_tacirde_iki_baslangic: on yıl takvim yılının bitişinden de işler, neye işlediği yazar; esnafta tek süre kalır", async () => {
    for (const t of ["sirket", "tacir_sahis"]) {
      const s = kayit(await saklama(profil("p03", t)), "eticaret_islem_kaydi")!;
      expect([s.durum, s.en_az, sureler(s)], t).toEqual(["birden_cok_baslangic", null, [ETICARET_SURESI, TACIR]]);
      expect(s.aciklama, t).toContain(`En az sürelerin hepsi dolmadan silmeyin. ${TICARI_KAPSAM}`);
    }
    const k = kayit(await saklama(profil("p03")), "eticaret_islem_kaydi")!;
    expect([k.durum, k.en_az, k.netlestiren_alanlar, sureler(k)]).toEqual(["kosullu", null, ["isletme_turu"], [ETICARET_SURESI, `${TACIR} ?`]]);
    expect(k.aciklama).toContain(TICARI_KAPSAM);
    const e = kayit(await saklama(profil("p03", "esnaf_serbest_meslek")), "eticaret_islem_kaydi")!;
    expect([e.durum, e.en_az, sureler(e)]).toEqual(["tek_sure", { deger: 10, birim: "yil" }, [ETICARET_SURESI]]);
    expect(e.aciklama).not.toMatch(/ yalnız .* içindir\./);
    expect(e.aciklama).toContain(`Bu profilde dönmeyen kural: ${TICARI}; bu, saklama gerekmediği anlamına gelmez.`);
  });

  test("satis_yoksa_siparis_kaydi_ticari_sureyle_doner: internetten satmayan tacirin sözleşmesi ve yazışması da defter dayanağıdır", async () => {
    const s = kayit(await saklama(profil("p06", "sirket")), "eticaret_islem_kaydi")!;
    expect([s.durum, sureler(s)]).toEqual(["tek_sure", [TACIR]]);
    expect(s.aciklama).toContain(TICARI_KAPSAM);
  });

  test("sure_neye_isler_yazar: fatura ve defterde 6563, faturada 6102 süresinin neye işlediği yazar; dönmeyen kuralın kapsamı yazmaz", async () => {
    for (const t of [undefined, "sirket"]) {
      const s = await saklama(profil("p03", t));
      for (const cumle of FATURA_KAPSAMLARI) expect(kayit(s, "fatura_ve_vergi_belgesi")!.aciklama, String(t)).toContain(cumle);
      expect(kayit(s, "ticari_defter")!.aciklama, String(t)).toContain(DEFTER_KAPSAMI);
    }
    const esnaf = await saklama(profil("p03", "esnaf_serbest_meslek"));
    expect(kayit(esnaf, "fatura_ve_vergi_belgesi")!.aciklama).toContain(FATURA_KAPSAMLARI[1]);
    expect(kayit(esnaf, "fatura_ve_vergi_belgesi")!.aciklama).not.toContain(FATURA_KAPSAMLARI[0]);
    expect(kayit(await saklama(profil("p06", "sirket")), "ticari_defter")!.aciklama).not.toMatch(/ yalnız .* içindir\./); // internetten satış yok: 6563 dönmez
  });

  test("aciklama_rakam_tasimaz: süre ve madde numarası yalnız yapılı alandadır", async () => {
    for (const [ad, p] of HALLER) for (const k of (await saklama(p)).kayitlar) expect(`${k.ad} ${k.aciklama}`, `${ad} ${k.kayit}`).not.toMatch(/\p{N}/u);
  });

  test("isletme_turu_yoksa_yirmi_profilde_kosullu: iki satır da eksik alanı adıyla söyler, sayı vermez", async () => {
    for (const [no, p] of PROFILLER) {
      const s = await saklama(p);
      for (const ad of ["fatura_ve_vergi_belgesi", "ticari_defter"]) {
        const k = kayit(s, ad)!;
        expect([k.durum, k.en_az, k.netlestiren_alanlar.includes("isletme_turu")], `${no} ${ad}`).toEqual(["kosullu", null, true]);
        expect(k.aciklama, `${no} ${ad}`).toContain("Belli olmadan silmeyin.");
      }
    }
  });

  test("isletme_yoksa_adi_yine_yazar: dönmeyen kural donmeyen listesinde ya da satırın açıklamasında adıyla durur", async () => {
    let donmeyen = 0;
    for (const [no, p] of PROFILLER) {
      const s = await saklama({ ...p, isletme_turu: "yok" });
      for (const ad of ["fatura_ve_vergi_belgesi", "ticari_defter"]) {
        const k = kayit(s, ad);
        expect(k !== undefined, `${no} ${ad}`).toBe(eticaretMi(p)); // 6563 kuralı işletme türüne bakmaz
        if (k === undefined) {
          donmeyen++;
          expect(s.donmeyen.find((d) => d.kayit === ad)?.kurallar, `${no} ${ad}`).toEqual([VERGI, TICARI, ETICARET]);
        } else expect(k.aciklama, `${no} ${ad}`).toContain(`Bu profilde dönmeyen kural: ${VERGI}, ${TICARI}; bu, saklama gerekmediği anlamına gelmez.`);
      }
    }
    expect(donmeyen).toBeGreaterThan(0);
  });
});

describe("yanıtın boyu ve eski kurallar", { timeout: 120_000 }, () => {
  /** Kurallar inceleme beklerken not uzundur (`incelemeNotuUzun`): yalnız o sürede geçerli beklentiler. */
  const BEKLERKEN = incelemeNotuUzun(TERFILI.katalog.kurallar);
  test("saklama_sorulan_yanit_28672yi_asmaz: bölüm 8.192 (bilinmeyen profilde 10.240) baytta; hiçbir kuralın adı düşmez, satırın dayandığı kural gruba inmez", async () => {
    for (const [ad, p] of [...HALLER, ["bilinmeyen", BILINMEYEN] as [string, Profil]]) {
      for (const sorular of [[SAKLAMA], [VERI_YERI, SAKLAMA]]) {
        const { zarf, s } = await sor(p, sorular);
        const yer = `${ad} ${sorular.length} soru`;
        expect(bayt(zarf), yer).toBeLessThanOrEqual(SAKLAMA_YANIT_BAYT_HEDEFI);
        expect(zarf.uyari, yer).not.toContain("yanit_hedefi_asildi");
        expect(bayt(s.saklama), yer).toBeLessThanOrEqual(p === BILINMEYEN ? 10_240 : 8192);
        expect([...adlar(s)].sort(), yer).toEqual(donen(p, TERFILI).sort());
        const yazili = new Set(kayitli(s));
        const inen = BEKLERKEN && yer === "bilinmeyen 2 soru" ? ["internet.yer_saglayici.trafik_bilgisi_saklama", "odeme.masak.muhafaza_ve_bilgi"] : []; // adları grupta yazar
        expect([...new Set(s.saklama!.kayitlar.flatMap((k) => k.kurallar))].filter((k) => !yazili.has(k)), yer).toEqual(inen);
      }
    }
  });

  test("satirin_kurallari_kimliklerle_birlikte_tam_gelir: saklama notunun söylediği yol; sığmayan hâl adıyla yazar", async () => {
    const sigmayan: string[] = [];
    let denenen = 0;
    for (const [ad, p] of [...HALLER, ["bilinmeyen", BILINMEYEN] as [string, Profil]]) {
      const satirlar = new Map((await saklama(p)).kayitlar.filter((k) => k.kurallar.some((x) => UCU.includes(x))).map((k) => [[...k.kurallar].sort().join(), k.kurallar]));
      if (satirlar.size > 0) denenen++; // işletme türü «yok» olan ve e-ticaret yapmayan profilde bu satırlar dönmez
      for (const kimlikler of satirlar.values()) {
        const zarf = await uyumKontrolZarfi(CTX, { profil: p, kimlikler }, TERFILI);
        const s = zarf.sonuclar[0] as UyumSonucu;
        const tam = [...s.yukumlulukler, ...s.kosullu].map((r) => r.kimlik);
        expect(bayt(zarf), ad).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
        sigmayan.push(...kimlikler.filter((k) => !tam.includes(k)).map((k) => `${ad}: ${k}`));
      }
    }
    expect(denenen).toBeGreaterThan(80); // yirmi profil, işletme türünün dört hâli ve bilinmeyen profil
    expect(sigmayan).toEqual([]);
  });

  test("kart_yanitta_gorunmez: kuralın yayımlanması iş kartını yayımlamaz; ne kart alanı ne de kartın sözü hiçbir yanıtta yazar", async () => {
    const kartli = TERFILI.katalog.kurallar.filter((k) => k.kart !== undefined);
    expect(kartli.map((k) => k.kimlik)).toEqual(expect.arrayContaining([...UCU]));
    const sozler = kartli.flatMap((k) => [k.kart!.adim, k.kart!.sinama, k.kart!.acik]).flatMap((x) => (typeof x === "string" ? [JSON.stringify(x).slice(1, -1)] : []));
    expect(sozler.length).toBeGreaterThan(kartli.length);
    for (const [ad, p] of [...HALLER, ["bilinmeyen", BILINMEYEN] as [string, Profil]]) {
      for (const ek of [{}, { sorular: [VERI_YERI, SAKLAMA] }, { kimlikler: UCU }]) {
        const yanit = JSON.stringify(await uyumKontrolZarfi(CTX, { profil: p, ...ek }, TERFILI));
        expect(yanit, ad).not.toMatch(/"kart/);
        expect(sozler.filter((s) => yanit.includes(s)), ad).toEqual([]);
      }
    }
  });

  test("tam_kayit_yoksa_secildi_denmez: tam kayıtların nasıl seçildiğini anlatan cümle yalnız tam kayıt varken yazılır", async () => {
    const tamSayilari = new Set<boolean>();
    for (const [ad, p] of [...HALLER, ["bilinmeyen", BILINMEYEN] as [string, Profil]]) {
      const { zarf, s } = await sor(p, [VERI_YERI, SAKLAMA]);
      if (!zarf.uyari.includes("yanit_kirpildi")) continue;
      const tamVar = s.yukumlulukler.length + s.kosullu.length > 0;
      tamSayilari.add(tamVar);
      expect(zarf.sorgu_yorumu.notlar.join("\n").includes("kurallara öncelik verilerek seçildi"), ad).toBe(tamVar);
    }
    expect(tamSayilari.size, "iki hâl de örneklenir").toBe(2);
  });

  /**
   * Soru sorulmayan yanıtta grup, alan başına en çok 12 ad ve atlanan öncelikli kuralları yazar, kalanını `sayi` söyler (`GRUP_KIMLIK_AZAMI`). Üç uzun kural yer kaplayınca tam kaydı gruba inen,
   * önceliği düşük bir kural listenin dışında kalabilir: yanıttan düşmez ama adı yazmaz. Bugün yalnız bu hâllerde olur; liste uzarsa test düşer.
   * 28. tur: sekiz yeni kural p10'un soru sorulmayan iki hâlini ekledi.
   */
  const ADI_YAZMAYAN = [
    "p10 esnaf_serbest_meslek -", "p10 sirket -", "p10 tacir_sahis -", `p10 esnaf_serbest_meslek ${VERI_YERI}`, `p10 sirket ${VERI_YERI}`, `p10 tacir_sahis ${VERI_YERI}`,
  ];

  test("eski_kurallarin_hicbiri_yanittan_dusmez: yirmi profil, işletme türü yazılmamış ve dört değeriyle; soru sorulsun ya da sorulmasın", async () => {
    const adsizlasan: string[] = [];
    for (const [ad, p] of HALLER) {
      const eski = donen(p, ONCEKI);
      const yeni = donen(p, TERFILI);
      expect(yeni.filter((k) => !UCU.includes(k)), ad).toEqual(eski); // yeni kurallar eskilerin hükmünü değiştirmez
      for (const sorular of [[], [VERI_YERI], [SAKLAMA], [VERI_YERI, SAKLAMA]]) {
        const yer = `${ad} ${sorular.join("+") || "-"}`;
        const once = await sor(p, sorular, ONCEKI);
        const { zarf, s } = await sor(p, sorular);
        expect(kayitli(s).length + gruplar(s).reduce((t, g) => t + g.sayi, 0), yer).toBe(yeni.length); // sayılmayan kural yok
        const kaybolan = [...adlar(once.s)].filter((k) => !adlar(s).has(k));
        if (kaybolan.length > 0) {
          adsizlasan.push(yer);
          // hepsinin tam kaydı `kimlikler` ile gelir; bir yanıta sığmayan kalan için yeniden sorulur
          for (let kalan = kaybolan; kalan.length > 0; ) {
            const kimlikle = (await uyumKontrolZarfi(CTX, { profil: p, kimlikler: kalan }, TERFILI)).sonuclar[0] as UyumSonucu;
            const gelen = new Set([...kimlikle.yukumlulukler, ...kimlikle.kosullu].map((r) => r.kimlik));
            const sonraki = kalan.filter((k) => !gelen.has(k));
            expect(sonraki.length, `${yer}: ${kalan.join()}`).toBeLessThan(kalan.length);
            kalan = sonraki;
          }
          expect(zarf.sorgu_yorumu.notlar.join("\n"), yer).toContain("grup başına en çok 12 kimlik listelenir, kalanı sayi içindedir");
        }
        if (!sorular.includes(SAKLAMA)) expect(bayt(zarf), yer).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      }
    }
    expect(adsizlasan.sort()).toEqual([...ADI_YAZMAYAN].sort());
  });

  test("soru_sorulmayan_yanit_satirlardan_etkilenmez: açılan satırlar yalnız saklama sorusunun yanıtını değiştirir", async () => {
    const kapali: UyumKaynagi = { ...TERFILI, saklama: GOMULU.saklama };
    for (const [ad, p] of HALLER) for (const sorular of [[], [VERI_YERI]]) expect(JSON.stringify((await sor(p, sorular)).zarf), ad).toBe(JSON.stringify((await sor(p, sorular, kapali)).zarf));
  });
});
